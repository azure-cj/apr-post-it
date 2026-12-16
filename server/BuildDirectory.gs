/**
 * APG — build the listing directory sheet.
 *
 * Walks the Drive library and writes one row per property into the directory
 * spreadsheet: category, listing type, name, photo download links, and the
 * posting text from the document with the owner's section stripped off.
 *
 * Paste this into a NEW standalone Apps Script project (script.google.com) and
 * run START. It needs no advanced services and no manifest editing.
 *
 *   START      begin, or carry on with a build that was paused
 *   STATUS     how far along it is, and how many listings the Directory tab has
 *   CONTINUE   resume after a STOP (a live run does this by itself)
 *   STOP       pause
 *   RESTART    throw away all progress and build again from zero
 *   VERIFY     compare the finished sheet with Drive
 *   FIND_ROOT  find the library folder when START cannot open it
 *
 * The app's Settings page can rebuild it too: Code.gs's rebuildDirectory sets
 * a one-off trigger for RESTART_FROM_APP, which runs RESTART. When a build
 * finishes, CONTINUE records when in the script property builtAt.
 *
 * There can be thousands of folders, and Apps Script stops a function after six
 * minutes, so CONTINUE does about four minutes of work, saves its place, and
 * schedules itself again a minute later. Leave it alone and it finishes.
 *
 * A build is written to a tab of its own (CFG.BUILD_TAB) and copied onto the
 * Directory tab once it is whole, so the app keeps the last list until then.
 *
 * One build writes at a time (see "One build at a time" below): a CONTINUE
 * left running from an older build, or a second one started by hand, can no
 * longer write rows or move the place another one has saved.
 */

var CFG = {
  ROOT_FOLDER_ID: '1GXeGULYswb7jXcMGCCRm2RQ_h0EKsDll',   // the "APR LISTING" folder
  SHEET_ID: '1jelzICcu6rmR-mQqK7tGD19VieN6B4Y2L6fNaMMkjTs',

  TAB: 'Directory',
  BUILD_TAB: '_Build',     // where a build is written until it is whole
  QUEUE_TAB: '_Queue',

  // The library's folders that hold listings. Every other one is left alone.
  // To add a category, add its folder's name here (capitals and spaces do not
  // matter). Renamed a folder? Rename it here too: a rebuild that finds no
  // listings for one of these replaces nothing.
  CATEGORIES: [
    'COMMERCIAL SPACE',
    'CONDO / HOUSE AND LOT',
    'OFFICE SPACE',
    'WAREHOUSE',
  ],

  // How deep to keep descending before treating a folder as a property.
  MAX_DEPTH: 4,

  // Sub-folders that are never listings. "Pics (DO NOT POST) - for clients
  // only" sits inside a property folder and must not become a row of its own.
  NOT_A_LISTING: /\b(do not post|for clients only|private|internal|draft|backup|old)\b/i,

  // A sub-folder whose name looks like this is a listing type, not a property.
  LISTING_TYPE: /^\s*for\s+(sale|lease|rent)\b/i,

  BATCH_SECONDS: 240,
  TZ: 'Asia/Manila',
};

var HEADERS = [
  'Category', 'Listing type', 'Sub-category', 'Property', 'Folder',
  'Photos', 'Photo links', 'Posting text', 'Cut at', 'Owner section', 'Issues',
  // The app reads these two. FolderId is each property's stable id — folders
  // can be renamed, ids cannot. DocId lets it re-read the document live when
  // somebody opens a property, so a typo fixed minutes ago is already gone.
  'FolderId', 'DocId',
];

// ---------------------------------------------------------------- commands

function START() {
  var props = PropertiesService.getScriptProperties();
  var run = props.getProperty(RUN) || '';
  if (run.indexOf(SCANNING) === 0) {
    Logger.log(scanning_(run)
      ? 'A rebuild is scanning the library. Leave it be: it starts writing on its own.'
      : 'A rebuild stopped before it began writing. Run RESTART.');
    return;
  }
  var done = Number(props.getProperty('cursor') || 0);
  var total = Number(props.getProperty('total') || 0);

  if (total && (done < total || finishing_(props))) {
    Logger.log('A run is already going: %s of %s properties done.', done, total);
    if (leased_(props)) {
      // After a STOP the batch at work has none to follow it.
      schedule_(60 * 1000);
      Logger.log('It is writing now and continues on its own — leave it be, or run STATUS to check.');
    } else {
      // Between two batches, or paused by STOP. The lease keeps a batch more from doing harm.
      schedule_(30 * 1000);
      Logger.log('It carries on from there in half a minute.');
    }
    Logger.log('To throw it away and begin again from zero, run RESTART.');
    return;
  }
  RESTART();
}

/** Discard any progress and build the directory from scratch. */
function RESTART() {
  var book = SpreadsheetApp.openById(CFG.SHEET_ID);
  var props = PropertiesService.getScriptProperties();

  // A new id before the scan's minutes: a CONTINUE still writing for an older
  // build stops at its next write, and none starts until this one has queued.
  // The build that was there is put aside, for giveBack. One part way gives up
  // its place too: were this cut off, Settings would show it going for ever.
  var scan = SCANNING + Date.now() + ':' + Utilities.getUuid();
  locked_(function () {
    var was = props.getProperty(RUN) || '';
    var cursor = Number(props.getProperty('cursor') || 0);
    var total = Number(props.getProperty('total') || 0);
    var mark = { run: scan };
    if (was.indexOf(SCANNING) !== 0) mark.held = JSON.stringify({ run: was, cursor: cursor, total: total });
    if (cursor < total) mark.cursor = mark.total = '0';
    props.setProperties(mark);
  });
  clearTriggers_();
  clearRebuilds_();
  // Nothing was replaced yet: the build that was there carries on where it was.
  var giveBack = function () {
    try {
      var resume = locked_(function () { return props.getProperty(RUN) === scan && takeBack_(props); });
      if (!resume) return;
      schedule_(60 * 1000);
      Logger.log('The build that was going carries on in a minute.');
    } catch (e) {
      Logger.log('The build that was going could not be taken up again (%s).', e);
    }
  };

  var queue;
  try {
    queue = scanFolders_();
  } catch (e) {
    giveBack();
    var root = null;
    try { root = DriveApp.getFolderById(CFG.ROOT_FOLDER_ID).getName(); } catch (ignored) { /* said below */ }
    if (root !== null) {
      Logger.log('Drive failed during the scan (%s). Nothing was replaced. Run RESTART again.', e);
      return;
    }
    // A root folder this account cannot see. Say so in plain words and run the
    // diagnosis straight away rather than making you find it.
    Logger.log('Could not open the library folder %s.', CFG.ROOT_FOLDER_ID);
    Logger.log('Looking for the right one...\n');
    FIND_ROOT();
    Logger.log('\nPut the id above into CFG.ROOT_FOLDER_ID at the top, then run START again.');
    return;
  }
  if (!queue.length) {
    giveBack();
    Logger.log('Found none of the category folders. Is %s the folder that holds them?', CFG.ROOT_FOLDER_ID);
    return;
  }
  // One renamed folder would take its whole category out of the app.
  var empty = emptyCategories_(queue);
  if (empty.length) {
    giveBack();
    Logger.log('Found no listings in %s, so nothing was replaced. If the folder was renamed or removed, ' +
               'change CFG.CATEGORIES at the top, then run RESTART again.', empty.join(', '));
    return;
  }

  // Two rebuilds at once (the app's button and Run in the editor): the later
  // one carries on. Checked under the lock, with the queue's own writing, so
  // the earlier one never empties the queue the later one has written.
  var queued, failed;
  try {
    queued = locked_(function () {
      if (props.getProperty(RUN) !== scan) return false;
      // The old build's place goes before its queue does. Were this cut off
      // part way, nothing could take that place up again in the new queue.
      props.deleteProperty(HELD);
      try {
        queueUp_(book, queue);
        // In the sheet before the lock is let go, as the cursor's new place is.
        SpreadsheetApp.flush();
        // Hand the writing to a trigger rather than calling CONTINUE here. Apps
        // Script kills a function at six minutes, and the scan can use most of
        // that. On its own trigger the writing gets a fresh six minutes.
        schedule_(30 * 1000);
        props.setProperties({ run: Utilities.getUuid(), cursor: '0', total: String(queue.length) });
      } catch (e) {
        failed = e;
        props.setProperty(RUN, SCANNING + '0');   // cut off, not scanning still
        return false;
      }
      return true;
    }, 60 * 1000);
  } catch (e) {
    giveBack();
    Logger.log('The script lock stayed busy, so nothing was replaced. Run RESTART again.');
    return;
  }
  if (failed) {
    Logger.log('Could not write the queue (%s). The app keeps its list. Run RESTART again.', failed);
    return;
  }
  if (!queued) {
    Logger.log('STOP was run, or another rebuild began, while this one was scanning. It changed nothing.');
    return;
  }
  Logger.log('Queued %s properties:', queue.length);
  countCategories_(queue).forEach(function (c) { Logger.log('  %s: %s', c.name, c.count); });
  Logger.log('Writing starts in half a minute and continues on its own.');
}

function CONTINUE() {
  var props = PropertiesService.getScriptProperties();
  var me = Utilities.getUuid();
  var start;
  try {
    start = takeLease_(props, me);
  } catch (e) {
    // The script lock stayed busy (the app saving, say): try again shortly
    // rather than end the build, whose next trigger this run would have set.
    schedule_(60 * 1000);
    Logger.log('The script lock was busy. Trying again in a minute.');
    return;
  }

  if (start.scan) {
    Logger.log(scanning_(start.scan)
      ? 'A rebuild is scanning the library. It starts writing on its own.'
      : 'A rebuild stopped before it began writing. Run RESTART.');
    return;
  }
  if (start.wait) {
    // Another batch is still writing: Apps Script ran this one before the last
    // had finished, or CONTINUE was pressed during a run. Leave it be.
    schedule_(60 * 1000);
    Logger.log('Another batch is still writing. Trying again in a minute.');
    return;
  }
  try {
    writeQueued_(props, me, start);
  } finally {
    giveLease_(props, me);
  }
}

/** CONTINUE's work, while it holds the lease: describe the queued properties and write them. */
function writeQueued_(props, me, start) {
  var cursor = start.cursor;
  var total = start.total;
  if (!total) { Logger.log('Nothing queued. Run START first.'); return; }
  if (cursor >= total && (props.getProperty(BUILT_RUN) || '') === start.run) {
    Logger.log('The last build has finished. Nothing is left to write.');
    return;
  }

  // Schedule the next batch before anything that can fail. If this one
  // overruns its slice and is killed, or Sheets is out for a moment, the run
  // still carries on instead of stalling silently.
  schedule_(5 * 60 * 1000);

  var book = SpreadsheetApp.openById(CFG.SHEET_ID);
  var queue = book.getSheetByName(CFG.QUEUE_TAB);
  var built = book.getSheetByName(CFG.BUILD_TAB);
  if (!queue || !built) {
    // Begun by a script from before CFG.BUILD_TAB, or a tab was deleted.
    locked_(function () {
      if ((props.getProperty(RUN) || '') !== start.run) return;
      props.setProperties({ run: SCANNING + '0', cursor: '0', total: '0' });
      clearTriggers_();
    });
    Logger.log('This build cannot carry on: its tabs are missing. Run RESTART.');
    return;
  }

  var started = Date.now();
  var rows = [];
  var superseded = function () {
    Logger.log('A newer build has started, so this one stops. Nothing more was written.');
  };

  while (cursor < total && (Date.now() - started) / 1000 < CFG.BATCH_SECONDS) {
    var item = queue.getRange(cursor + 2, 1, 1, 5).getValues()[0];
    rows.push(describe_(item[0], item[1], item[2], item[3], item[4]));
    cursor++;

    if (rows.length >= 25) {
      if (!writeBatch_(props, start.run, me, built, rows, cursor)) return superseded();
      rows = [];
    }
  }
  if (rows.length && !writeBatch_(props, start.run, me, built, rows, cursor)) return superseded();

  if (cursor < total) {
    Logger.log('%s of %s done. Continuing shortly.', cursor, total);
    return;
  }

  // The finish. The triggers go last, so one that fails part way is tried again.
  var written;
  var finished = locked_(function () {
    if ((props.getProperty(RUN) || '') !== start.run) return false;
    written = rowsWritten_(built);
    if (written === total) {
      publish_(book, built, total);
      // When, for the app's Settings page (Code.gs's directoryStatus_).
      props.setProperties({
        builtAt: Utilities.formatDate(new Date(), CFG.TZ, "yyyy-MM-dd'T'HH:mm:ssXXX"),
        builtRun: start.run,
      });
      [queue, built].forEach(function (tab) {
        try { tab.hideSheet(); } catch (e) { /* only tidiness */ }
      });
    }
    clearTriggers_();
    return true;
  });
  if (!finished) return superseded();

  // One row per property queued, or something went wrong: the app is better off with the last list.
  if (written !== total) {
    Logger.log('WARNING: the scan found %s properties, but the build has %s. The "%s" tab was left ' +
               'as it was. Run RESTART to build again.', total, written, CFG.TAB);
    return;
  }
  Logger.log('Finished: %s properties written to "%s".', written, CFG.TAB);
}

/**
 * RESTART, run by the one-off trigger Code.gs's rebuildDirectory sets. Not
 * for the editor: run RESTART there. Its name has no underscore because a
 * trigger can only call a function the editor could run too.
 *
 * While RESTART scans the library, which takes minutes and sets cursor and
 * total only at the end, the script property rebuildStarted says a build is
 * under way, so the app neither shows it idle nor starts a second one.
 */
function RESTART_FROM_APP() {
  clearRebuilds_();
  var props = PropertiesService.getScriptProperties();
  props.setProperty(REBUILD_STARTED, String(Date.now()));
  try {
    RESTART();
  } finally {
    props.deleteProperty(REBUILD_STARTED);
  }
}

// RESTART_FROM_APP's mark. Apps Script stops a function at six minutes, and
// then the finally above never runs: a mark older than this is ignored.
var REBUILD_STARTED = 'rebuildStarted';
var REBUILD_STARTED_MS = 10 * 60 * 1000;

/**
 * True while a build is under way that cursor and total don't show (Code.gs's
 * directoryStatus_ asks): a RESTART scanning the library, or a build with
 * every row written that has yet to reach the Directory tab.
 */
function rebuildStarting_(props) {
  var since = Number(props.getProperty(REBUILD_STARTED) || 0);
  if (since > 0 && Date.now() - since < REBUILD_STARTED_MS) return true;
  // RESTART run from the editor, or one that won over the app's: scanning too.
  return scanning_(props.getProperty(RUN) || '') || finishing_(props);
}

function STOP() {
  var props = PropertiesService.getScriptProperties();
  var cleared;
  // Under the lock, so a RESTART writing its queue has set its trigger first.
  // One still scanning has replaced nothing: it sees its id is gone when the
  // scan ends, and stops there.
  var scan = locked_(function () {
    cleared = clearTriggers_() && clearRebuilds_();
    if (!scanning_(props.getProperty(RUN) || '')) return false;
    takeBack_(props);
    return true;
  });
  if (!cleared) {
    Logger.log('Apps Script would not take the triggers away, so the build may carry on. Run STOP again.');
    return;
  }
  if (scan) Logger.log('The rebuild that was scanning will stop without replacing anything.');
  Logger.log('Stopped. STATUS shows where it got to; CONTINUE resumes.');
}

function STATUS() {
  var props = PropertiesService.getScriptProperties();
  Logger.log('%s of %s properties written.',
             props.getProperty('cursor') || 0, props.getProperty('total') || 0);
  var run = props.getProperty(RUN) || '';
  if (run.indexOf(SCANNING) === 0) {
    Logger.log(scanning_(run) ? 'A rebuild is scanning the library.' : 'A rebuild stopped before it began writing. Run RESTART.');
  }
  // The list the app reads: the last build that finished.
  var sheet = SpreadsheetApp.openById(CFG.SHEET_ID).getSheetByName(CFG.TAB);
  Logger.log('The "%s" tab has %s listings.', CFG.TAB, sheet ? rowsWritten_(sheet) : 0);
}

// ---------------------------------------------------------------- one build at a time
//
// A rebuild in December queued 1,045 listings, and the first 200 never reached
// the Directory tab. The most likely cause: a CONTINUE still running from one
// build carried its place over into the next.
// So now:
//
// * Each build has an id, the script property run. RESTART changes it before
//   it scans, and a CONTINUE writes rows and moves the cursor only while the
//   id it started with is still the current one. A CONTINUE left from an
//   older build stops at its next write.
// * While RESTART scans, run says so ("scan:" and when it began), and no
//   CONTINUE starts: the queue and the cursor are about to be replaced. The
//   build that was there is held meanwhile, and taken back if the scan fails
//   or STOP is run. A RESTART that Apps Script stops part way leaves the mark,
//   and CONTINUE, START and STATUS then say to run RESTART again.
// * One CONTINUE writes at a time. It holds a lease (lease, leaseUntil) while
//   it works; another that finds it taken tries again a minute later.
// * The app's list is replaced at the very end, in one copy, and only by a
//   build with every property the scan found.
//
// The script lock is held only for these checks, one 25-row write, and the few
// seconds it takes to write the queue or copy the finished build: Code.gs
// takes the same lock to save, and waits at most 20 seconds for it. Waiting
// for it holds nothing, so the build may wait longer than that.

var RUN = 'run';
var SCANNING = 'scan:';
var HELD = 'held';             // the build a RESTART is about to replace: { run, cursor, total }
var BUILT_RUN = 'builtRun';    // the id of the last build that finished
var LEASE = 'lease';
var LEASE_UNTIL = 'leaseUntil';
// Longer than Apps Script lets one execution run (six minutes), so a CONTINUE
// stopped part way never keeps the lease for long.
var LEASE_MS = 7 * 60 * 1000;
var LOCK_MS = 30 * 1000;

/** fn's result, with the script lock held while it runs. Throws when it waits longer than `waitMs`. */
function locked_(fn, waitMs) {
  var lock = LockService.getScriptLock();
  lock.waitLock(waitMs || LOCK_MS);
  try {
    return fn();
  } finally {
    lock.releaseLock();
  }
}

/** True for a RESTART's scan begun less than ten minutes ago: it can't run longer than six. */
function scanning_(run) {
  if (run.indexOf(SCANNING) !== 0) return false;
  return Date.now() - Number(run.slice(SCANNING.length).split(':')[0]) < REBUILD_STARTED_MS;
}

/** True while a CONTINUE is at work. */
function leased_(props) {
  return !!props.getProperty(LEASE) && Date.now() < Number(props.getProperty(LEASE_UNTIL) || 0);
}

/**
 * True for a build with every row written that is being copied to the
 * Directory tab, or whose copy failed and will be tried again. One that came up short, or that STOP paused, has no trigger.
 */
function finishing_(props) {
  var total = Number(props.getProperty('total') || 0);
  if (!total || Number(props.getProperty('cursor') || 0) < total) return false;
  if ((props.getProperty(RUN) || '') === (props.getProperty(BUILT_RUN) || '')) return false;
  return ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === 'CONTINUE'; });
}

/**
 * Puts back the build a RESTART held, and says whether it was part way. Call
 * it holding the lock. With none held, its queue is gone: only RESTART helps.
 */
function takeBack_(props) {
  var held = JSON.parse(props.getProperty(HELD) || 'null');
  if (!held) { props.setProperty(RUN, SCANNING + '0'); return false; }
  props.setProperties({ run: held.run, cursor: String(held.cursor), total: String(held.total) });
  props.deleteProperty(HELD);
  return held.cursor < held.total;
}

/**
 * Where a CONTINUE stands as it starts: { scan } while a RESTART has not
 * queued yet, { wait } while another CONTINUE holds the lease, or else the
 * lease is this one's and { run, cursor, total } is the build it writes.
 */
function takeLease_(props, me) {
  return locked_(function () {
    var run = props.getProperty(RUN) || '';
    if (run.indexOf(SCANNING) === 0) return { scan: run };
    if (leased_(props)) return { wait: true };
    props.setProperties({ lease: me, leaseUntil: String(Date.now() + LEASE_MS) });
    return {
      run: run,
      cursor: Number(props.getProperty('cursor') || 0),
      total: Number(props.getProperty('total') || 0),
    };
  });
}

/** Lets the next CONTINUE start. A lease never given back runs out by itself. */
function giveLease_(props, me) {
  try {
    locked_(function () {
      if (props.getProperty(LEASE) !== me) return;
      props.deleteProperty(LEASE);
      props.deleteProperty(LEASE_UNTIL);
    });
  } catch (e) {
    // The lock was busy: the lease runs out on its own.
  }
}

/**
 * Writes the rows and saves the place after them, if `run` is still the
 * current build and this CONTINUE still holds the lease. False, and nothing
 * written, once another build has begun.
 */
function writeBatch_(props, run, me, built, rows, cursor) {
  return locked_(function () {
    if ((props.getProperty(RUN) || '') !== run || props.getProperty(LEASE) !== me) return false;
    // The nth property queued goes in the nth row below the headers, so a batch
    // written again, after a write that failed or was cut off, replaces itself.
    flush_(built, rows, cursor - rows.length + 2);
    // The rows are in the sheet before the cursor passes them: a write that
    // fails throws here, with the place still before them.
    SpreadsheetApp.flush();
    props.setProperty('cursor', String(cursor));
    return true;
  });
}

// ---------------------------------------------------------------- scanning

/**
 * Walk the library.
 *
 * The depth is not fixed. COMMERCIAL SPACE goes Category > For lease >
 * Property, while CONDO / HOUSE AND LOT goes Category > FOR SALE > Lot >
 * Property. So rather than counting levels, a folder is taken to be a property
 * when it has no sub-folders or holds files, and otherwise to be another layer
 * of organisation. isLayer_ has the exception: a layer someone left a file in.
 */
function scanFolders_() {
  var root = DriveApp.getFolderById(CFG.ROOT_FOLDER_ID);
  var queue = [];

  forEachFolder_(root, function (category) {
    if (!isCategory_(category.getName())) return;
    descend_(category, category.getName(), '', '', 1, queue);
  });

  queue.sort(function (a, b) {
    return (a[0] + '|' + a[1] + '|' + a[2] + '|' + a[3])
      .localeCompare(b[0] + '|' + b[1] + '|' + b[2] + '|' + b[3]);
  });
  return queue;
}

/** A folder's name with its capitals and spaces evened out, for comparing. */
function plainName_(name) {
  return String(name).replace(/\s+/g, ' ').trim().toUpperCase();
}

function isCategory_(name) {
  return CFG.CATEGORIES.map(plainName_).indexOf(plainName_(name)) !== -1;
}

/** The categories the scan found nothing for: a folder renamed, moved, or hidden from this account. */
function emptyCategories_(queue) {
  var found = {};
  queue.forEach(function (r) { found[plainName_(r[0])] = true; });
  return CFG.CATEGORIES.filter(function (c) { return !found[plainName_(c)]; });
}

function descend_(folder, category, listingType, subCategory, depth, queue) {
  forEachFolder_(folder, function (child) {
    var name = child.getName();

    // Never a listing in its own right, whatever it contains.
    if (CFG.NOT_A_LISTING.test(name)) return;

    // A folder with no sub-folders is a property, and so is one that holds
    // files of its own — a listing may keep a "Pics" folder beside its
    // document, and descending past it loses the listing and promotes the
    // sub-folder in its place. The files listing costs a second Drive call,
    // so it is only made for the few folders that have sub-folders at all.
    var hasSubFolders = child.getFolders().hasNext();
    if (depth >= CFG.MAX_DEPTH || !hasSubFolders ||
        (child.getFiles().hasNext() && !isLayer_(child, name))) {
      queue.push([category, listingType, subCategory, name, child.getId()]);
      return;
    }

    // Another layer: a For sale / For lease folder, or a sub-category like "Lot".
    var isListingType = CFG.LISTING_TYPE.test(name);
    descend_(child,
             category,
             isListingType ? name : listingType,
             isListingType ? subCategory : name,
             depth + 1,
             queue);
  });
}

/**
 * True for a folder that holds files and sub-folders, and is a layer even so:
 * a "For lease" folder, or one with two or more sub-folders named as listings
 * are ("Makati, 120 Ayala"). Someone saved a file there by mistake. Taken for
 * a property, it hid every listing inside it: 128 under FOR SALE > Condo/House
 * in December.
 *
 * One such sub-folder is not enough. A property may keep "Makati, 120 photos"
 * beside its document.
 */
function isLayer_(folder, name) {
  if (CFG.LISTING_TYPE.test(name) && !/\d/.test(name)) return true;
  var listings = 0;
  forEachFolder_(folder, function (sub) {
    var called = sub.getName();
    if (/\S\s*,\s*\S/.test(called) && /\d/.test(called) && !CFG.NOT_A_LISTING.test(called)) listings++;
  });
  return listings > 1;
}

function forEachFolder_(parent, fn) {
  var it = parent.getFolders();
  while (it.hasNext()) fn(it.next());
}

// ---------------------------------------------------------------- one property

function describe_(category, listingType, subCategory, name, folderId) {
  var issues = [];
  var photos = [], doc = null;

  try {
    var files = DriveApp.getFolderById(folderId).getFiles();
    while (files.hasNext()) {
      var f = files.next();
      var mime = f.getMimeType();
      if (mime.indexOf('image/') === 0) photos.push(f);
      else if (!doc && isDoc_(f, mime)) doc = f;
    }
  } catch (e) {
    issues.push('Could not open folder: ' + e.message);
  }

  var posting = '', hasOwner = 'No', cutAt = '';
  if (!doc) {
    issues.push('No document');
  } else {
    try {
      var split = splitAtSeparator_(readDoc_(doc));
      posting = split.posting;
      hasOwner = split.found ? 'Yes' : 'No';
      cutAt = split.cutAt;
      if (!split.found) issues.push('No separator line — the whole document is treated as postable. Check it.');
      if (!posting.trim()) issues.push('Document is empty above the separator');
    } catch (e) {
      issues.push('Could not read document: ' + e.message);
    }
  }
  if (!photos.length) issues.push('No photos');
  posting = fit_(posting, 'Posting text', issues);
  var links = fit_(photos.map(function (p) {
    return 'https://drive.google.com/uc?export=download&id=' + p.getId();
  }).join('\n'), 'Photo links', issues);

  return [
    category,
    listingType,
    subCategory,
    name,
    'https://drive.google.com/drive/folders/' + folderId,
    photos.length,
    links,
    posting,
    cutAt,
    hasOwner,
    issues.join(' · '),
    folderId,
    doc ? doc.getId() : '',
  ];
}

// Sheets refuses a cell longer than this, and the 24 other rows written with it:
// one such listing would hold up every listing after it.
var CELL_MAX = 50000;

/** The text, cut at the end of a line when a cell cannot hold it all. */
function fit_(text, what, issues) {
  if (text.length <= CELL_MAX) return text;
  issues.push(what + ' too long for the sheet: cut short');
  var line = text.lastIndexOf('\n', CELL_MAX);
  return text.slice(0, line > 0 ? line : CELL_MAX);
}

function isDoc_(file, mime) {
  return mime === MimeType.GOOGLE_DOCS
      || mime === MimeType.MICROSOFT_WORD
      || mime === 'text/plain'
      || /\.(docx?|txt|md)$/i.test(file.getName());
}

// splitAtSeparator_ and markerKind_ live in Separators.gs, which this project
// must also contain. They are shared with Code.gs and the desktop app (D13).

/** Google Docs natively; .docx by converting a temporary copy; .txt as bytes. */
function readDoc_(file) {
  var mime = file.getMimeType();
  if (mime === MimeType.GOOGLE_DOCS) return docToText_(DocumentApp.openById(file.getId()));
  if (mime === 'text/plain' || /\.(txt|md)$/i.test(file.getName())) {
    return file.getBlob().getDataAsString('UTF-8');
  }
  // A .docx has to be converted first, and that needs the advanced Drive
  // service (Services + > Drive). Everything else here works without it.
  if (typeof Drive === 'undefined') {
    throw new Error('Word file — enable the Drive advanced service, or save it as a Google Doc');
  }
  var copy = Drive.Files.copy({ title: 'tmp-postit' }, file.getId(), { convert: true });
  try {
    return docToText_(DocumentApp.openById(copy.id));
  } finally {
    try { DriveApp.getFileById(copy.id).setTrashed(true); } catch (e) {}
  }
}

/**
 * getBody().getText() drops bullet glyphs and runs table cells together, which
 * ruins a feature list, so walk the body instead.
 */
function docToText_(doc) {
  var body = doc.getBody(), counters = {}, out = [];
  for (var i = 0; i < body.getNumChildren(); i++) out.push(element_(body.getChild(i), counters));
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

function element_(el, counters) {
  var T = DocumentApp.ElementType, type = el.getType();

  if (type === T.LIST_ITEM) {
    var level = el.getNestingLevel(), marker = '•';
    if (el.getGlyphType() === DocumentApp.GlyphType.NUMBER) {
      var key = el.getListId() + ':' + level;
      counters[key] = (counters[key] || 0) + 1;
      marker = counters[key] + '.';
    }
    return new Array(level + 1).join('   ') + marker + ' ' + el.getText();
  }
  if (type === T.TABLE) {
    var rows = [];
    for (var r = 0; r < el.getNumRows(); r++) {
      var row = el.getRow(r), cells = [];
      for (var c = 0; c < row.getNumCells(); c++) cells.push(row.getCell(c).getText().trim());
      cells = cells.filter(String);
      rows.push(cells.length === 2 ? cells[0].replace(/:$/, '') + ': ' + cells[1] : cells.join('  '));
    }
    return rows.join('\n');
  }
  if (type === T.HORIZONTAL_RULE || type === T.PAGE_BREAK) return '';
  return el.getText ? el.getText() : '';
}

// ---------------------------------------------------------------- sheet bits

/** Empties the queue and the build's own tab, and writes the scan's queue. The Directory tab stays as it is. */
function queueUp_(book, queue) {
  // Plain text in both tabs. Names and posting text are arbitrary and may open
  // with '=', '+' or '-', or look like a date, which Sheets would turn into one.
  var q = resetTab_(book, CFG.QUEUE_TAB, ['Category', 'Listing type', 'Sub-category', 'Property', 'FolderId']);
  roomFor_(q, queue.length + 1);
  q.getRange(1, 1, q.getMaxRows(), 5).setNumberFormat('@');
  q.getRange(2, 1, queue.length, 5).setValues(queue);

  var built = resetTab_(book, CFG.BUILD_TAB, HEADERS);
  roomFor_(built, queue.length + 1);
  built.getRange(1, 1, built.getMaxRows(), HEADERS.length).setNumberFormat('@');
}

/**
 * Copies the finished build onto the Directory tab, formats and all, and
 * clears what the last list had below it. The tab itself stays, so links to
 * it hold. Run twice, it does the same again.
 */
function publish_(book, built, total) {
  var out = book.getSheetByName(CFG.TAB) || book.insertSheet(CFG.TAB);
  roomFor_(out, total + 1);
  built.getRange(1, 1, total + 1, HEADERS.length).copyTo(out.getRange(1, 1));
  var below = out.getMaxRows() - total - 1;
  if (below > 0) out.getRange(total + 2, 1, below, HEADERS.length).clearContent();

  out.setFrozenRows(1);
  out.setColumnWidth(4, 260);
  out.setColumnWidth(7, 220);
  out.setColumnWidth(8, 520);
  out.hideColumns(12, 2);        // FolderId, DocId: for the app, not for reading
  SpreadsheetApp.flush();
}

/** Writes these rows from row `at` down. */
function flush_(sheet, rows, at) {
  roomFor_(sheet, at + rows.length - 1);
  sheet.getRange(at, 1, rows.length, HEADERS.length)
       .setValues(rows)
       .setVerticalAlignment('top')
       .setWrap(false);
}

/** Grows a tab to at least `last` rows: a new one has 1,000, and the library holds more. */
function roomFor_(sheet, last) {
  var rows = sheet.getMaxRows();
  if (last > rows) sheet.insertRowsAfter(rows, last - rows);
}

/** How many properties a tab holds: the rows with a FolderId. */
function rowsWritten_(sheet) {
  var last = sheet.getLastRow();
  if (last < 2) return 0;
  return sheet.getRange(2, HEADERS.indexOf('FolderId') + 1, last - 1, 1).getValues()
    .filter(function (r) { return String(r[0]) !== ''; }).length;
}

function resetTab_(book, name, headers) {
  var sh = book.getSheetByName(name);
  if (sh) { sh.showSheet(); sh.clear(); } else { sh = book.insertSheet(name); }
  sh.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold');
  return sh;
}

/**
 * Sets the next CONTINUE, and only that one. It is made before the others go,
 * so when Apps Script will not make one, the build keeps the one it had.
 */
function schedule_(ms) {
  var next = null;
  for (var tries = 1; !next; tries++) {
    try {
      next = ScriptApp.newTrigger('CONTINUE').timeBased().after(ms).create();
    } catch (e) {
      if (tries === 3) throw e;
      Utilities.sleep(tries * 2000);
    }
  }
  clearTriggers_(next.getUniqueId());
}

/** Takes away every CONTINUE trigger but the one with the id `keep`. False when Apps Script would not. */
function clearTriggers_(keep) { return dropTriggers_('CONTINUE', keep); }

/** Takes away the app's rebuild triggers: the one waiting, and any that fired and stayed listed. */
function clearRebuilds_() { return dropTriggers_('RESTART_FROM_APP'); }

/** A trigger left over does no harm (the id and the lease see to that), so an error here stops nothing. */
function dropTriggers_(handler, keep) {
  try {
    ScriptApp.getProjectTriggers().forEach(function (t) {
      if (t.getHandlerFunction() === handler && t.getUniqueId() !== keep) ScriptApp.deleteTrigger(t);
    });
    return true;
  } catch (e) {
    return false;
  }
}

/** How many properties each category has, in the queue's order: one far too low is a folder the scan did not look into. */
function countCategories_(queue) {
  var counts = [];
  queue.forEach(function (r) {
    var last = counts[counts.length - 1];
    if (last && last.name === r[0]) last.count++;
    else counts.push({ name: r[0], count: 1 });
  });
  return counts;
}

// ---------------------------------------------------------------- diagnosis

/**
 * Run this when START says it cannot find the root folder. It reports which
 * account is actually running, whether the configured id resolves, and — by
 * looking for the category folders by name — what the right id probably is.
 */
function FIND_ROOT() {
  Logger.log('Running as: %s', Session.getEffectiveUser().getEmail());

  try {
    var f = DriveApp.getFolderById(CFG.ROOT_FOLDER_ID);
    Logger.log('Configured id resolves to "%s" — so the problem is elsewhere.', f.getName());
  } catch (e) {
    Logger.log('Configured id %s: NOT VISIBLE to this account.', CFG.ROOT_FOLDER_ID);
  }

  ['COMMERCIAL SPACE', 'OFFICE SPACE', 'WAREHOUSE', 'LOT'].forEach(function (name) {
    var found = false;
    var it = DriveApp.getFoldersByName(name);
    while (it.hasNext()) {
      found = true;
      var folder = it.next();
      var parents = folder.getParents();
      if (!parents.hasNext()) Logger.log('"%s" sits at the top of a drive (no parent folder).', name);
      while (parents.hasNext()) {
        var p = parents.next();
        Logger.log('"%s" is inside "%s"  ->  ROOT_FOLDER_ID: %s', name, p.getName(), p.getId());
      }
    }
    if (!found) Logger.log('"%s": no folder of that name is visible to this account.', name);
  });
}

// ---------------------------------------------------------------- verification

/**
 * Answers "is everything in Drive in the sheet?" by walking the library again
 * and comparing, rather than trusting the scan.
 *
 * Reports anything in Drive that never reached the Directory tab, and anything
 * in the sheet that is no longer in Drive. Run it after a build finishes.
 */
function VERIFY() {
  var book = SpreadsheetApp.openById(CFG.SHEET_ID);
  var sheet = book.getSheetByName(CFG.TAB);
  if (!sheet || sheet.getLastRow() < 2) { Logger.log('Directory is empty.'); return; }

  var idColumn = HEADERS.indexOf('FolderId');
  var rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, HEADERS.length).getValues();
  var inSheet = {};
  rows.forEach(function (r) { if (r[idColumn]) inSheet[r[idColumn]] = r[3]; });

  // Every folder under the root, and which of them look like listings.
  var seen = {}, leaves = {}, deep = [], excluded = 0;
  function walk(folder, depth, trail) {
    var it = folder.getFolders(), any = false;
    while (it.hasNext()) {
      var child = it.next();
      any = true;
      seen[child.getId()] = true;
      var path = trail + ' / ' + child.getName();
      if (depth >= CFG.MAX_DEPTH) { deep.push(path); leaves[child.getId()] = path; continue; }
      if (!walk(child, depth + 1, path)) leaves[child.getId()] = path;   // no sub-folders: a listing
    }
    return any;
  }

  var root = DriveApp.getFolderById(CFG.ROOT_FOLDER_ID);
  var top = root.getFolders();
  while (top.hasNext()) {
    var category = top.next();
    if (!isCategory_(category.getName())) { excluded++; continue; }
    walk(category, 1, category.getName());
  }

  var missing = Object.keys(leaves).filter(function (id) { return !inSheet[id]; });
  var stale = Object.keys(inSheet).filter(function (id) { return !seen[id]; });

  Logger.log('Folders under the library: %s', Object.keys(seen).length);
  Logger.log('Of those, listing folders: %s', Object.keys(leaves).length);
  Logger.log('Rows in the sheet:         %s', Object.keys(inSheet).length);
  Logger.log('Other folders skipped:     %s', excluded);
  Logger.log('');

  if (!missing.length && !stale.length) {
    Logger.log('Everything in Drive is in the sheet, and nothing in the sheet is gone from Drive.');
  }
  if (missing.length) {
    Logger.log('MISSING from the sheet (%s):', missing.length);
    missing.slice(0, 40).forEach(function (id) { Logger.log('  %s', leaves[id]); });
    if (missing.length > 40) Logger.log('  ...and %s more', missing.length - 40);
  }
  if (stale.length) {
    Logger.log('In the sheet but no longer in Drive (%s):', stale.length);
    stale.slice(0, 20).forEach(function (id) { Logger.log('  %s', inSheet[id]); });
  }
  if (deep.length) {
    Logger.log('');
    Logger.log('Hit the depth limit (%s) — these may have listings nested below them:', deep.length);
    deep.slice(0, 20).forEach(function (p) { Logger.log('  %s', p); });
  }
}
