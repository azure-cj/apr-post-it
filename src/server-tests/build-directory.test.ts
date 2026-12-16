/**
 * BuildDirectory.gs writes every property in the library once, one build at a
 * time, and the app keeps the last list until the new one is whole.
 *
 * A rebuild in December queued 1,045 listings, and the first 200 never reached
 * the Directory tab, most likely because a CONTINUE still running from one
 * build carried its place into the next. These race two executions the way the harness can, by
 * starting the second at one of the first's sheet reads.
 */

import { describe, expect, it } from 'vitest';
import { loadProject, type Project, type ProjectOptions } from './harness';

const ROOT = 'library';
const SHEET = 'directory-book';
const LIBRARY = { 'COMMERCIAL SPACE': 30, 'OFFICE SPACE': 30, WAREHOUSE: 30 } as const;
const TOTAL = 90;

const idOf = (text: string) => text.replace(/\W+/g, '-');

/** Each category > For lease > its listings, each holding a document and a photo. Returns the listing names in queue order. */
function library(project: Project, counts: Readonly<Record<string, number>>): string[] {
  const names: string[] = [];
  const categories: string[] = [];
  for (const [category, n] of Object.entries(counts)) {
    const listings: string[] = [];
    for (let i = 1; i <= n; i++) {
      const id = idOf(`${category}-${i}`);
      const name = `${category.toLowerCase()} ${String(i).padStart(3, '0')}`;
      project.drive.addDocText(`${id}-doc`, `${name}\nFor lease.`);
      project.drive.addFile(`${id}-photo`, { name: 'photo.jpg', mimeType: 'image/jpeg' });
      project.drive.addFolder(id, name, { files: [`${id}-doc`, `${id}-photo`] });
      listings.push(id);
      names.push(name);
    }
    project.drive.addFolder(idOf(`${category}-lease`), 'For lease', { folders: listings });
    project.drive.addFolder(idOf(category), category, { folders: [idOf(`${category}-lease`)] });
    categories.push(idOf(category));
  }
  project.drive.addFolder(ROOT, 'APR LISTING', { folders: categories });
  return names;
}

/** The first COMMERCIAL SPACE listing leaves the library. */
function removeOne(project: Project): void {
  project.drive.addFolder('COMMERCIAL-SPACE-lease', 'For lease', {
    folders: Array.from({ length: LIBRARY['COMMERCIAL SPACE'] - 1 }, (_, i) => `COMMERCIAL-SPACE-${i + 2}`),
  });
}

function setup(counts: Readonly<Record<string, number>> = LIBRARY, options: ProjectOptions = {}) {
  const project = loadProject(options);
  project.sheets.create(SHEET);
  const names = library(project, counts);
  project.configure({ DIRECTORY_SHEET_ID: SHEET });
  project.evaluate(`(CFG.ROOT_FOLDER_ID = '${ROOT}', CFG.SHEET_ID = '${SHEET}', 0)`);
  project.evaluate(`(CFG.CATEGORIES = ${JSON.stringify(Object.keys(counts))}, 0)`);
  return { project, names };
}

/** A tab's rows below its headers, or none when there is no such tab. */
function rows(project: Project, tab: string): string[][] {
  const book = project.sheets.book(SHEET);
  return book.has(tab) ? book.sheet(tab).show().slice(1) : [];
}
/** The Property column of the list the app reads. */
const listed = (project: Project) => rows(project, 'Directory').map((row) => row[3]!);
/** The same of the build under way. */
const building = (project: Project) => rows(project, '_Build').map((row) => row[3]!);

/** Fires each trigger as it falls due, until none is left. */
function runOut(project: Project): void {
  for (let round = 0; round < 60 && project.triggers.list().length; round++) {
    const next = Math.min(...project.triggers.list().map((t) => t.at));
    project.clock.advance(Math.max(0, next - project.clock.now()));
    project.fireTriggers();
  }
  expect(project.triggers.list()).toEqual([]);
}

const isQueueRead = (what: string) => /^before _Queue!\S+ getValues$/.test(what);
/** A write of rows to the build's tab, which a CONTINUE makes holding the script lock. */
const isRowsWrite = (what: string) => /^before _Build!A\d+:M\d+ setValues$/.test(what) && !what.includes('!A1:');
/** The nth time `test` holds. */
const nth = (n: number, test: (what: string) => boolean) => {
  let seen = 0;
  return (what: string) => test(what) && ++seen === n;
};

/**
 * Each queue read takes `seconds` of the clock, so a CONTINUE runs out of time
 * after about 240 / seconds properties. When `when` first holds in the
 * outermost execution, `then` starts another in the middle of it.
 */
function race(project: Project, { seconds = 0, when, then }: { seconds?: number; when?: (what: string) => boolean; then?: () => void }): void {
  let done = false;
  project.interleave((what, depth) => {
    if (seconds && isQueueRead(what)) project.clock.advance(seconds * 1000);
    if (done || depth !== 1 || !when?.(what)) return;
    done = true;
    then?.();
  });
}

/** A sheet read right after RESTART's scan, so a test can do something in the middle of one. */
const readAfterScan = (file: string, source: string): string => {
  if (file !== 'BuildDirectory.gs') return source;
  const scan = 'queue = scanFolders_();';
  expect(source).toContain(scan);
  return source.replace(scan, `${scan} (book.getSheetByName(CFG.QUEUE_TAB) || book.insertSheet(CFG.QUEUE_TAB)).getRange(1, 1).getValues();`);
};

/** Makes a function of the script throw the first `times` it is called, after doing its work when `late`. */
function failing(project: Project, name: string, { times = 1, late = false } = {}): void {
  project.evaluate(`(function (real) {
    var left = ${times};
    ${name} = function () {
      var error = new Error('Service Spreadsheets timed out.');
      if (left > 0 && !${late}) { left--; throw error; }
      var result = real.apply(this, arguments);
      if (left > 0) { left--; throw error; }
      return result;
    };
    return 0;
  })(${name})`);
}

/** Apps Script fails once when asked to delete a trigger, from the nth time on. */
function stubbornTriggers(project: Project, from = 1): void {
  project.evaluate(`(function (real) {
    var asked = 0;
    ScriptApp = Object.assign({}, real, { deleteTrigger: function (t) {
      if (++asked === ${from}) throw new Error("We're sorry, a server error occurred.");
      return real.deleteTrigger(t);
    } });
    return 0;
  })(ScriptApp)`);
}

const BUSY = 'The script lock was busy. Trying again in a minute.';
const WAITING = 'Another batch is still writing. Trying again in a minute.';
const SUPERSEDED = 'A newer build has started, so this one stops. Nothing more was written.';
const SCANNING = 'A rebuild is scanning the library. It starts writing on its own.';
const CUT_OFF = 'A rebuild stopped before it began writing. Run RESTART.';
const GAVE_WAY = 'STOP was run, or another rebuild began, while this one was scanning. It changed nothing.';
const warnings = (project: Project) => project.logs.filter((l) => l.startsWith('WARNING'));
/** What the app's Settings page is told. */
const status = (project: Project) => project.evaluate('directoryStatus_()') as { running: boolean; done: number; total: number; builtAt: string };

/**
 * A finished build, then, with one listing gone from the library, a rebuild
 * that has run out of time part way. Later batches run out of time too.
 * `old` is the list the app has, `names` the one it should get.
 */
function partWay(options: ProjectOptions = {}) {
  const { project, names: old } = setup(LIBRARY, options);
  project.run('START');
  runOut(project);
  removeOne(project);
  const names = old.slice(1);
  project.run('RESTART');
  race(project, { seconds: 20 });
  project.clock.advance(30_000);
  project.fireTriggers();
  const part = building(project).length;
  expect(part).toBeGreaterThan(0);
  expect(part).toBeLessThan(names.length);
  expect(listed(project)).toEqual(old);
  return { project, old, names, part };
}

describe('BuildDirectory.gs, a whole build', () => {
  it('writes every property once, in the order it queued them, over several batches', () => {
    const { project, names } = setup();
    project.run('START');
    race(project, { seconds: 20 });
    runOut(project);

    expect(listed(project)).toEqual(names);
    expect(status(project)).toMatchObject({ running: false, done: TOTAL, total: TOTAL });
    expect(status(project).builtAt).toBeTruthy();
    expect(project.properties.has('lease')).toBe(false);
    expect(project.logs).toContain(`Finished: ${TOTAL} properties written to "Directory".`);
    expect(warnings(project)).toEqual([]);
    for (const tab of ['_Queue', '_Build']) expect(project.sheets.book(SHEET).sheet(tab).hidden).toBe(true);
  });

  it('gives the app the last list until the new one is whole, then the new one with nothing left over', () => {
    const { project, names } = setup();
    project.run('START');
    runOut(project);
    const seen = () => {
      project.cache.clear();
      return project.evaluate('directoryRows_().map(function (r) { return r.name; })');
    };
    expect(seen()).toEqual(names);

    removeOne(project);
    project.run('RESTART');
    race(project, { seconds: 20 });
    let batches = 0;
    while (status(project).running) {
      expect(seen()).toEqual(names);
      batches++;
      project.clock.advance(5 * 60_000);
      project.fireTriggers();
    }
    expect(batches).toBeGreaterThan(3);
    expect(seen()).toEqual(names.slice(1));
    expect(listed(project)).toEqual(names.slice(1));
  });

  it('shows as running until the list is copied, though every row is written', () => {
    const { project } = setup();
    project.run('START');
    const seen: unknown[] = [];
    race(project, { when: (what) => what.endsWith(' copyTo Directory'), then: () => seen.push(status(project)) });
    runOut(project);
    expect(seen).toEqual([{ ok: true, running: true, done: TOTAL, total: TOTAL, builtAt: '' }]);
    expect(status(project).running).toBe(false);
  });

  it('makes room for a library larger than the 1,000 rows a new tab has, all of it plain text', () => {
    const { project, names } = setup({ 'COMMERCIAL SPACE': 400, 'OFFICE SPACE': 699 });
    project.drive.addDocText('phone-doc', '+63 917 000 0000');
    project.drive.addFolder('phone', '0917', { files: ['phone-doc'] });
    project.drive.addFolder('WAREHOUSE', 'WAREHOUSE', { folders: ['phone'] });
    project.evaluate("(CFG.CATEGORIES.push('WAREHOUSE'), 0)");
    project.drive.addFolder(ROOT, 'APR LISTING', { folders: ['COMMERCIAL-SPACE', 'OFFICE-SPACE', 'WAREHOUSE'] });
    project.run('START');
    runOut(project);
    expect(listed(project)).toEqual([...names, '0917']);
    expect(rows(project, 'Directory').at(-1)![7]).toBe('+63 917 000 0000');
    expect(warnings(project)).toEqual([]);
  });

  it('cuts a posting or photo links no cell can hold, so the listings after it are still written', () => {
    const { project, names } = setup();
    project.drive.addDocText('COMMERCIAL-SPACE-3-doc', `${'x'.repeat(99)}\n`.repeat(600));
    const photos = Array.from({ length: 700 }, (_, i) => `photo-of-a-large-listing-${String(i).padStart(6, '0')}`);
    for (const id of photos) project.drive.addFile(id, { name: 'photo.jpg', mimeType: 'image/jpeg' });
    project.drive.addFolder('COMMERCIAL-SPACE-4', names[3]!, { files: ['COMMERCIAL-SPACE-4-doc', ...photos] });
    project.run('START');
    runOut(project);

    expect(listed(project)).toEqual(names);
    const [long, many] = rows(project, 'Directory').slice(2, 4);
    expect(long![7]!.length).toBeGreaterThan(49_000);
    expect(long![7]!.endsWith('x'.repeat(99))).toBe(true); // at the end of a line
    expect(long![10]).toContain('Posting text too long for the sheet: cut short');
    expect(many![6]!.split('\n').every((link) => /^https:\S+-\d{6}$/.test(link))).toBe(true);
    expect(many![10]).toContain('Photo links too long for the sheet: cut short');
    expect(rows(project, 'Directory')[4]![10]).not.toContain('too long');
  });

  it('leaves the list as it was, and warns, when a build lacks a property the scan found', () => {
    const { project, old, names, part } = partWay();
    const { builtAt } = status(project);
    // The place moved on by something else, as the December rebuild's was.
    project.properties.set('cursor', String(part + 20));
    runOut(project);

    expect(warnings(project)).toEqual([
      `WARNING: the scan found ${names.length} properties, but the build has ${names.length - 20}. The "Directory" tab was left as it was. Run RESTART to build again.`,
    ]);
    expect(listed(project)).toEqual(old);
    expect(status(project)).toMatchObject({ running: false, builtAt });
    project.run('STATUS');
    expect(project.logs.slice(-2)).toEqual([`${names.length} of ${names.length} properties written.`, `The "Directory" tab has ${TOTAL} listings.`]);
  });

  it('does nothing when CONTINUE is run on a build that has finished', () => {
    const { project } = setup();
    project.run('START');
    runOut(project);
    const before = status(project);
    project.clock.advance(5 * 24 * 60 * 60_000);
    project.run('CONTINUE');
    expect(project.logs.at(-1)).toBe('The last build has finished. Nothing is left to write.');
    expect(status(project)).toEqual(before);
    expect(project.triggers.list()).toEqual([]);
    // Nor does a CONTINUE still waiting make it look unfinished.
    project.evaluate('schedule_(60000)');
    expect(status(project)).toEqual(before);
  });
});

describe('BuildDirectory.gs, which folders are listings', () => {
  /** One category, WAREHOUSE, holding `folders` as the tests below add them. Returns the listings found, each with its place. */
  function found(add: (drive: Project['drive']) => void, folders: string[]): string[] {
    const { project } = setup({ WAREHOUSE: 1 });
    project.drive.addDocText('stray', 'Saved here by mistake.');
    project.drive.addDocText('doc', 'For lease.');
    project.drive.addFile('photo', { name: 'photo.jpg', mimeType: 'image/jpeg' });
    add(project.drive);
    project.drive.addFolder('WAREHOUSE', 'WAREHOUSE', { folders });
    project.drive.addFolder(ROOT, 'APR LISTING', { folders: ['WAREHOUSE'] });
    return (project.evaluate('scanFolders_()') as string[][]).map((row) => row.slice(1, 4).join(' > '));
  }

  it.each(['For lease', 'FOR SALE', 'FOR LEASE/ FOR RENT', 'FOR LEASE / RENT'])('looks inside a "%s" folder that holds a file', (name) => {
    expect(
      found((drive) => {
        drive.addFolder('a', 'Cavite plant', { files: ['doc', 'photo'] });
        drive.addFolder('type', name, { folders: ['a'], files: ['stray'] });
      }, ['type']),
    ).toEqual([`${name} >  > Cavite plant`]);
  });

  it('looks inside a folder of listings that holds a file', () => {
    expect(
      found((drive) => {
        drive.addFolder('a', '*Quezon City, 79 Eastwood', { files: ['doc'] });
        drive.addFolder('b', 'Makati, 120 Ayala', { files: ['doc'] });
        drive.addFolder('group', 'Condo/House', { folders: ['a', 'b'], files: ['stray'] });
        drive.addFolder('type', 'FOR SALE', { folders: ['group'] });
      }, ['type']),
    ).toEqual(['FOR SALE > Condo/House > *Quezon City, 79 Eastwood', 'FOR SALE > Condo/House > Makati, 120 Ayala']);
  });

  it.each([
    ['Pics', 'Floor plan'],
    ['Pics, videos', 'Plans, permits'],
    ['Photos 2025', 'Photos 2026'],
    ['Makati, 120 photos', 'Pics'],
    ['Makati, 120 photos (do not post)', 'Makati, 120 old photos', 'Makati, 120 photos'],
  ])('keeps a listing whole that has %s beside its document', (...subs) => {
    expect(
      found((drive) => {
        subs.forEach((name, i) => drive.addFolder(`sub${i}`, name, { files: ['photo'] }));
        drive.addFolder('a', 'Makati, 120 Ayala', { folders: subs.map((_, i) => `sub${i}`), files: ['doc'] });
      }, ['a']),
    ).toEqual([' >  > Makati, 120 Ayala']);
  });

  it('keeps a listing whole whose name begins as a "For lease" folder does', () => {
    expect(
      found((drive) => {
        drive.addFolder('pics', 'Pics', { files: ['photo'] });
        drive.addFolder('a', 'For lease Makati, 120 Ayala', { folders: ['pics'], files: ['doc'] });
      }, ['a']),
    ).toEqual([' >  > For lease Makati, 120 Ayala']);
  });

  it('reads the four category folders', () => {
    expect(loadProject().evaluate('CFG.CATEGORIES')).toEqual(['COMMERCIAL SPACE', 'CONDO / HOUSE AND LOT', 'OFFICE SPACE', 'WAREHOUSE']);
  });

  it('leaves every other folder of the library alone', () => {
    const { project, names } = setup();
    const others = ['ALSGRO - AIDC', 'LOT', 'SOLD', 'Sir Mark Marketing', 'VO', 'WAREHOUSE (old)'];
    project.drive.addFolder('other-listing', 'Makati, 120 Ayala', { files: ['WAREHOUSE-1-doc'] });
    others.forEach((name) => project.drive.addFolder(idOf(`other ${name}`), name, { folders: ['other-listing'] }));
    project.drive.addFolder(ROOT, 'APR LISTING', {
      folders: [...others.map((name) => idOf(`other ${name}`)), 'COMMERCIAL-SPACE', 'OFFICE-SPACE', 'WAREHOUSE'],
    });
    project.run('RESTART');
    runOut(project);
    expect(listed(project)).toEqual(names);

    project.run('VERIFY');
    expect(project.logs).toContain('Other folders skipped:     6');
    expect(project.logs.at(-1)).toBe('Everything in Drive is in the sheet, and nothing in the sheet is gone from Drive.');
  });

  it('knows a category whatever its capitals and spaces', () => {
    const { project, names } = setup();
    project.drive.addFolder('COMMERCIAL-SPACE', ' Commercial  space ', { folders: ['COMMERCIAL-SPACE-lease'] });
    project.run('RESTART');
    runOut(project);
    expect([...listed(project)].sort()).toEqual([...names].sort());
  });

  it.each([
    ['renamed', (project: Project) => project.drive.addFolder('OFFICE-SPACE', 'OFFICES', { folders: ['OFFICE-SPACE-lease'] })],
    ['empty', (project: Project) => project.drive.addFolder('OFFICE-SPACE', 'OFFICE SPACE', {})],
  ])('replaces nothing when a category is %s, and the build that was going carries on', (_, change) => {
    const { project, names, old } = partWay();
    change(project);
    project.run('RESTART');
    expect(project.logs.at(-1)).toBe(
      'Found no listings in OFFICE SPACE, so nothing was replaced. If the folder was renamed or removed, ' +
        'change CFG.CATEGORIES at the top, then run RESTART again.',
    );
    expect(listed(project)).toEqual(old);
    runOut(project);
    expect(listed(project)).toEqual(names);
  });

  it('asks about the library folder when none of the categories is in it', () => {
    const { project } = setup();
    project.drive.addFolder(ROOT, 'APR LISTING', {});
    project.run('RESTART');
    expect(project.logs.at(-1)).toBe(`Found none of the category folders. Is ${ROOT} the folder that holds them?`);
    expect(project.triggers.list()).toEqual([]);
  });

  it('says how many listings each category has', () => {
    const { project } = setup();
    project.run('RESTART');
    expect(project.logs.slice(-5)).toEqual([
      'Queued 90 properties:',
      '  COMMERCIAL SPACE: 30',
      '  OFFICE SPACE: 30',
      '  WAREHOUSE: 30',
      'Writing starts in half a minute and continues on its own.',
    ]);
  });
});

describe('BuildDirectory.gs, one build at a time', () => {
  it("stops a CONTINUE left from an older build at its next write, so the new build doesn't lose its start", () => {
    const { project, names } = setup();
    project.run('START');
    project.clock.advance(30_000);
    // Part way through the first build's batch, a rebuild begins (the app's button).
    race(project, { when: nth(40, isQueueRead), then: () => project.run('RESTART') });
    project.fireTriggers();
    project.interleave(null);
    expect(project.logs).toContain(SUPERSEDED);

    runOut(project);
    expect(listed(project)).toEqual(names);
    expect(listed(project).filter((n) => n.startsWith('commercial'))).toHaveLength(30);
  });

  it("leaves the finish to the newer build when one starts just after an older build's last row", () => {
    const { project } = setup();
    project.run('START');
    project.evaluate(`(function (write) {
      flush_ = function (sheet, rows, at) {
        write(sheet, rows, at);
        if (at + rows.length - 2 === ${TOTAL}) PropertiesService.getScriptProperties().setProperty('run', 'newer');
      };
      return 0;
    })(flush_)`);
    project.clock.advance(30_000);
    project.fireTriggers();
    expect(project.logs.at(-1)).toBe(SUPERSEDED);
    expect(status(project).builtAt).toBe('');
    expect(listed(project)).toEqual([]);
  });

  it('lets one CONTINUE write at a time: a second, late in the batch, tries again a minute later', () => {
    const { project, names } = setup();
    project.run('START');
    project.clock.advance(30_000);
    race(project, { seconds: 20, when: nth(11, isQueueRead), then: () => project.run('CONTINUE') });
    project.fireTriggers();
    expect(project.logs).toContain(WAITING);
    expect(building(project).length).toBeLessThan(TOTAL);
    // The second took the first's trigger away, so the build goes on from its own.
    expect(project.triggers.list()).toHaveLength(1);

    runOut(project);
    expect(listed(project)).toEqual(names);
  });

  it('stops a CONTINUE whose lease another has taken', () => {
    const { project, names } = setup();
    project.run('START');
    project.clock.advance(30_000);
    race(project, {
      when: nth(10, isQueueRead),
      then: () => {
        project.clock.advance(8 * 60_000);
        project.run('CONTINUE');
      },
    });
    project.fireTriggers();
    project.interleave(null);
    expect(project.logs.at(-1)).toBe(SUPERSEDED);
    runOut(project);
    expect(listed(project)).toEqual(names);
  });

  it('lets the later of two rebuilds carry on, with its own scan of the library', () => {
    const { project, names } = setup(LIBRARY, { patch: readAfterScan });
    project.run('START');
    race(project, {
      when: isQueueRead,
      then: () => {
        removeOne(project); // between the two scans
        project.run('RESTART');
      },
    });
    project.run('RESTART');
    project.interleave(null);
    expect(project.logs.at(-1)).toBe(GAVE_WAY);

    runOut(project);
    expect(listed(project)).toEqual(names.slice(1));
    expect(status(project).total).toBe(TOTAL - 1);
    expect(warnings(project)).toEqual([]);
  });

  it('shows a rebuild that scans as running, wherever it was started, and nothing else starts meanwhile', () => {
    const { project, names } = setup(LIBRARY, { patch: readAfterScan });
    project.run('START');
    runOut(project);
    const said: string[] = [];
    race(project, {
      when: isQueueRead,
      then: () => {
        expect(status(project).running).toBe(true);
        expect(project.evaluate('rebuildDirectory_().error')).toBe('busy');
        for (const name of ['CONTINUE', 'START', 'STATUS']) {
          const from = project.logs.length;
          project.run(name);
          said.push(...project.logs.slice(from));
        }
      },
    });
    project.run('RESTART');
    project.interleave(null);
    expect(said).toEqual([
      SCANNING,
      'A rebuild is scanning the library. Leave it be: it starts writing on its own.',
      `${TOTAL} of ${TOTAL} properties written.`,
      'A rebuild is scanning the library.',
      `The "Directory" tab has ${TOTAL} listings.`,
    ]);
    runOut(project);
    expect(listed(project)).toEqual(names);
  });
});

describe('BuildDirectory.gs, when something fails', () => {
  it('carries on once the lease runs out when Apps Script killed the CONTINUE that held it', () => {
    const { project, names } = partWay();
    project.properties.set('lease', 'killed');
    project.properties.set('leaseUntil', String(project.clock.now() + 150_000));
    project.run('CONTINUE');
    expect(project.logs.at(-1)).toBe(WAITING);

    runOut(project);
    expect(listed(project)).toEqual(names);
    expect(project.properties.has('lease')).toBe(false);
  });

  it('carries on at the next trigger when the spreadsheet will not open', () => {
    const { project, names } = partWay();
    project.evaluate(`(function (real) {
      var failed = false;
      SpreadsheetApp = Object.assign({}, real, { openById: function (id) {
        if (!failed) { failed = true; throw new Error('Service Spreadsheets timed out.'); }
        return real.openById(id);
      } });
      return 0;
    })(SpreadsheetApp)`);
    project.clock.advance(5 * 60_000);
    project.fireTriggers();
    expect(project.logs.at(-1)).toMatch(/timed out/);
    expect(project.triggers.list()).toHaveLength(1);
    runOut(project);
    expect(listed(project)).toEqual(names);
  });

  it('tries again a minute later when the script lock stays busy, rather than ending the build', () => {
    const { project, names } = setup();
    project.run('START');
    project.clock.advance(30_000);
    // A batch's write holds the lock, as the app's saves do.
    race(project, { seconds: 20, when: isRowsWrite, then: () => project.run('CONTINUE') });
    project.fireTriggers();
    expect(project.logs).toContain(BUSY);
    expect(building(project).length).toBeLessThan(TOTAL);
    expect(project.triggers.list()).toHaveLength(1);

    runOut(project);
    expect(listed(project)).toEqual(names);
  });

  it('writes a batch again in the same rows when a write fails after its rows were in', () => {
    const { project, names } = setup();
    project.run('START');
    failing(project, 'flush_', { late: true });
    runOut(project);
    expect(listed(project)).toEqual(names);
    expect(warnings(project)).toEqual([]);
  });

  it.each(['before', 'after'])('finishes at the next trigger when the copy to the Directory tab fails %s it was made', (when) => {
    const { project, names } = setup();
    project.run('START');
    failing(project, 'publish_', { late: when === 'after' });
    project.clock.advance(30_000);
    project.fireTriggers();
    expect(status(project)).toMatchObject({ running: true, builtAt: '' });
    expect(project.triggers.list()).toHaveLength(1);
    // START leaves the build that only needs copying, rather than beginning again.
    const run = project.properties.get('run');
    project.run('START');
    expect(project.properties.get('run')).toBe(run);
    runOut(project);
    expect(listed(project)).toEqual(names);
    expect(status(project)).toMatchObject({ running: false });
    expect(status(project).builtAt).toBeTruthy();
  });

  it('asks again when Apps Script will not make a trigger, and keeps the one it had', () => {
    const { project, names } = partWay();
    const refuse = (times: number) =>
      project.evaluate(`(function (real) {
        var left = ${times};
        ScriptApp = Object.assign({}, real, { newTrigger: function (name) {
          if (left-- > 0) throw new Error("We're sorry, a server error occurred.");
          return real.newTrigger(name);
        } });
        return 0;
      })(ScriptApp)`);
    refuse(2);
    project.run('CONTINUE');
    expect(project.triggers.list()).toHaveLength(1);
    const kept = project.triggers.list();

    refuse(3);
    expect(() => project.run('CONTINUE')).toThrow(/server error/);
    expect(project.triggers.list()).toEqual(kept);
    runOut(project);
    expect(listed(project)).toEqual(names);
  });

  it('leaves the build going as it was when a rebuild cannot take the script lock', () => {
    const { project, names } = setup();
    project.run('START');
    project.clock.advance(30_000);
    race(project, {
      seconds: 20,
      when: isRowsWrite,
      then: () => expect(() => project.run('RESTART')).toThrow(/Lock timeout/),
    });
    project.fireTriggers();
    expect(project.triggers.list()).toHaveLength(1);

    runOut(project);
    expect(listed(project)).toEqual(names);
  });

  it('carries on with the build that was going when the lock stays busy after a scan', () => {
    const { project, names, part } = partWay();
    project.evaluate(`(function (locked) {
      locked_ = function (fn, waitMs) {
        if (waitMs) throw new Error('Exception: Lock timeout: another process was holding the lock for too long.');
        return locked(fn);
      };
      return 0;
    })(locked_)`);
    project.run('RESTART');
    expect(project.logs.at(-1)).toBe('The script lock stayed busy, so nothing was replaced. Run RESTART again.');
    expect(building(project)).toHaveLength(part);

    runOut(project);
    expect(listed(project)).toEqual(names);
  });

  it('carries on with the build that was going when a rebuild cannot open the library', () => {
    const { project, names, part } = partWay();
    project.evaluate("(CFG.ROOT_FOLDER_ID = 'gone', 0)");
    project.run('RESTART');
    expect(project.logs).toContain('Could not open the library folder gone.');
    expect(project.logs).toContain('The build that was going carries on in a minute.');
    expect(status(project)).toMatchObject({ running: true, done: part, total: names.length });

    runOut(project);
    expect(listed(project)).toEqual(names);
  });

  it('carries on with it too when two rebuilds began and the later one failed', () => {
    const { project, names } = partWay({ patch: readAfterScan });
    race(project, {
      seconds: 20,
      when: isQueueRead,
      then: () => {
        project.evaluate("(CFG.ROOT_FOLDER_ID = 'gone', 0)");
        project.run('RESTART');
      },
    });
    project.run('RESTART');
    expect(project.logs.at(-1)).toBe(GAVE_WAY);
    runOut(project);
    expect(listed(project)).toEqual(names);
  });

  it.each([1, 2, 3])('builds the whole list though Apps Script fails to delete a trigger (the %s. time)', (from) => {
    const { project, names } = partWay();
    stubbornTriggers(project, from);
    project.run('RESTART');
    runOut(project);
    expect(listed(project)).toEqual(names);
    expect(warnings(project)).toEqual([]);
  });

  it('says what went wrong when Drive fails during a scan, and the build that was going carries on', () => {
    const { project, names } = partWay();
    failing(project, 'descend_');
    project.run('RESTART');
    expect(project.logs.at(-1)).toBe(
      'Drive failed during the scan (Error: Service Spreadsheets timed out.). Nothing was replaced. Run RESTART again.',
    );
    expect(project.logs.some((l) => l.includes('ROOT_FOLDER_ID'))).toBe(false);
    runOut(project);
    expect(listed(project)).toEqual(names);
  });

  it("leaves the later of two rebuilds to it when the earlier one's scan fails", () => {
    const { project, names } = partWay({ patch: readAfterScan });
    race(project, {
      seconds: 20,
      when: isQueueRead,
      then: () => {
        project.run('RESTART');
        throw new Error('Service error: Drive');
      },
    });
    project.run('RESTART');
    expect(status(project)).toMatchObject({ running: true, done: 0, total: names.length });
    runOut(project);
    expect(listed(project)).toEqual(names);
  });

  it('starts nothing after a failed rebuild when the build before it had finished', () => {
    const { project, names } = setup();
    project.run('START');
    runOut(project);
    const before = [project.properties.get('run'), status(project)];
    project.evaluate("(CFG.ROOT_FOLDER_ID = 'gone', 0)");
    project.run('RESTART');
    expect(project.triggers.list()).toEqual([]);
    expect([project.properties.get('run'), status(project)]).toEqual(before);
    expect(listed(project)).toEqual(names);
  });

  it("never takes the old build's place up in a new queue when writing the queue fails part way", () => {
    const { project, old, names } = partWay();
    failing(project, 'queueUp_', { late: true });
    project.run('RESTART');
    expect(project.logs.at(-1)).toBe(
      'Could not write the queue (Error: Service Spreadsheets timed out.). The app keeps its list. Run RESTART again.',
    );
    for (const name of ['CONTINUE', 'START']) {
      project.run(name);
      expect(project.logs.at(-1)).toBe(CUT_OFF);
    }
    project.run('STATUS');
    expect(project.logs).toContain(CUT_OFF);
    expect(project.triggers.list()).toEqual([]);
    expect(listed(project)).toEqual(old);
    // Settings shows no build under way, so its Rebuild button works.
    expect(project.evaluate('rebuildDirectory_().started')).toBe(true);
    runOut(project);
    expect(listed(project)).toEqual(names);
    expect(warnings(project)).toEqual([]);
  });

  it("drops the old build's place before its queue, in case Apps Script kills RESTART between the two", () => {
    const { project } = partWay();
    const held: boolean[] = [];
    race(project, {
      when: (what) => what === 'before _Queue clear',
      then: () => held.push(project.properties.has('held')),
    });
    project.run('RESTART');
    expect(held).toEqual([false]);
  });

  it('lets Settings rebuild after Apps Script kills a rebuild that was scanning over an unfinished build', () => {
    const { project, names } = partWay({ patch: readAfterScan });
    let killed = new Map<string, string>();
    race(project, { when: isQueueRead, then: () => { killed = new Map(project.properties); } });
    project.run('RESTART');
    // As it stood when the six minutes were up: nothing after the scan happened.
    project.interleave(null);
    project.evaluate('clearTriggers_()');
    project.properties.clear();
    for (const [key, value] of killed) project.properties.set(key, value);

    expect(status(project).running).toBe(true);
    project.clock.advance(11 * 60_000);
    expect(status(project).running).toBe(false);
    project.run('START');
    expect(project.logs.at(-1)).toBe(CUT_OFF);
    expect(project.evaluate('rebuildDirectory_().started')).toBe(true);
    runOut(project);
    expect(listed(project)).toEqual(names);
  });

  it('says to run RESTART, and lets Settings rebuild, when the build is from the script before this one', () => {
    const { project, names } = setup();
    project.properties.set('cursor', '40').set('total', String(TOTAL));
    project.run('CONTINUE');
    expect(project.logs.at(-1)).toBe('This build cannot carry on: its tabs are missing. Run RESTART.');
    expect(project.triggers.list()).toEqual([]);
    expect(status(project).running).toBe(false);
    project.run('RESTART');
    runOut(project);
    expect(listed(project)).toEqual(names);
  });
});

describe('BuildDirectory.gs, STOP and START', () => {
  it('pauses a build, and START carries on with it', () => {
    const { project, names, part } = partWay();
    project.run('STOP');
    expect(project.triggers.list()).toEqual([]);
    project.run('START');
    expect(project.logs).toContain(`A run is already going: ${part} of ${names.length} properties done.`);
    expect(project.logs).toContain('It carries on from there in half a minute.');
    runOut(project);
    expect(listed(project)).toEqual(names);
  });

  it('leaves a batch that is writing to itself when START is run', () => {
    const { project } = setup();
    project.run('START');
    project.clock.advance(30_000);
    race(project, { seconds: 20, when: nth(5, isQueueRead), then: () => project.run('START') });
    project.fireTriggers();
    expect(project.logs).toContain('It is writing now and continues on its own — leave it be, or run STATUS to check.');
    expect(project.triggers.list().map((t) => t.at - project.clock.now() > 0)).toEqual([true]);
  });

  it('carries on when STOP and then START are run in the middle of a batch', () => {
    const { project, names } = setup();
    project.run('START');
    project.clock.advance(30_000);
    race(project, {
      seconds: 20,
      when: nth(5, isQueueRead),
      then: () => {
        project.run('STOP');
        project.run('START');
      },
    });
    project.fireTriggers();
    runOut(project);
    expect(listed(project)).toEqual(names);
  });

  it('stops a build whose queue was being written when STOP was run', () => {
    const { project } = setup();
    project.run('START');
    // STOP waits for the lock, and has it once RESTART has queued and set its trigger.
    project.evaluate(`(function (locked) {
      var first = true;
      locked_ = function (fn, waitMs) {
        if (first) { first = false; schedule_(30000); }
        return locked(fn, waitMs);
      };
      return 0;
    })(locked_)`);
    project.evaluate('clearTriggers_()');
    project.run('STOP');
    expect(project.triggers.list()).toEqual([]);
    expect(building(project)).toEqual([]);
  });

  it('says so when Apps Script will not take the triggers away', () => {
    const { project } = setup();
    project.run('START');
    stubbornTriggers(project);
    project.run('STOP');
    expect(project.logs.at(-1)).toBe('Apps Script would not take the triggers away, so the build may carry on. Run STOP again.');
    project.run('STOP');
    expect(project.logs.at(-1)).toBe('Stopped. STATUS shows where it got to; CONTINUE resumes.');
    expect(project.triggers.list()).toEqual([]);
  });

  it('stops a rebuild that is still scanning, and the build before it can be continued', () => {
    const { project, names, part } = partWay({ patch: readAfterScan });
    race(project, { seconds: 20, when: isQueueRead, then: () => project.run('STOP') });
    project.run('RESTART');
    expect(project.logs).toContain('The rebuild that was scanning will stop without replacing anything.');
    expect(project.logs.at(-1)).toBe(GAVE_WAY);
    expect(project.triggers.list()).toEqual([]);
    expect(building(project)).toHaveLength(part);

    project.run('CONTINUE');
    runOut(project);
    expect(listed(project)).toEqual(names);
  });

  it("takes back the app's rebuild while it waits to start", () => {
    const { project } = setup();
    expect(project.evaluate('rebuildDirectory_().started')).toBe(true);
    project.run('STOP');
    expect(project.triggers.list()).toEqual([]);
    expect(status(project).running).toBe(false);
  });
});
