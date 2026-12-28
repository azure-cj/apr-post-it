/**
 * APG Post-It — Google Drive + Sheets backend.
 *
 * A single Apps Script web app that the desktop app talks to over HTTPS.
 * The script runs as the owner, so interns never need Drive access. They may
 * read a posting doc's internal section, but the app never copies it (D1).
 *
 * It shares one Apps Script project with Separators.gs, which it requires, and
 * BuildDirectory.gs. Apps Script gives every file in a project one global
 * scope: a top-level name declared in two of them breaks the project or
 * silently replaces the other. src/server-tests loads them the same way.
 *
 * Deploy: see README.md next to this file.
 */

// ---------------------------------------------------------------- config

// This file's version. ping sends it, and the app compares it with its own
// EXPECTED_SERVER_VERSION (src/config.ts) to say when the deployment is behind.
// Change both together, whenever an action or a reply changes: yyyy-MM-dd.n.
const SERVER_VERSION = '2026-12-28.2';

const CONFIG = {
  // The directory spreadsheet built by BuildDirectory.gs. This script does not
  // walk Drive at all: searching reads one sheet instead of hundreds of folders.
  DIRECTORY_SHEET_ID: '1jelzICcu6rmR-mQqK7tGD19VieN6B4Y2L6fNaMMkjTs',
  DIRECTORY_TAB: 'Directory',

  // The company tracker. Leave blank only when this script is bound to it.
  TRACKER_SHEET_ID: '',

  // A SEPARATE, PRIVATE spreadsheet for the Team tab, which holds everyone's
  // key. It must not live in a sheet the team can open: anyone who can read an
  // admin's key can act as that admin. Leave blank only if the tracker
  // itself is private to you.
  ADMIN_SHEET_ID: '',

  // Tab names in that spreadsheet. POSTS_TAB must match the real one.
  POSTS_TAB: 'Posts',
  ASSIGNMENTS_TAB: 'Assignments',

  // Long random string. The client sends it on every call. Never commit the real one.
  SHARED_KEY: '',

  // The rules' defaults. The admin changes the live values from the app
  // (setRules), and they are kept on the Settings tab of the admin sheet;
  // these apply only to a rule that tab does not have.
  COOLDOWN_DAYS: 7,
  REPOST_DUE_DAYS: 14,
  PER_WEEK: 40,
  QUEUE_WEEKS: 2,   // v14: a new queue's default length, in weeks of working days (1 to 3)
  TZ: 'Asia/Manila',

  // The listing checker's published Index CSV (File > Share > Publish to web).
  // That script and its sheet belong to another team: this one only READS the
  // CSV, never writes anywhere near it. Its City, Size, Deal type and Status
  // are joined onto the directory by Folder ID. '' turns the join off.
  CHECKER_INDEX_CSV_URL: 'https://docs.google.com/spreadsheets/d/e/2PACX-1vT_xOq-DEX-QXpSMfkkH8eEiwVkd1ylTKh6jhOxY4TfjrvnpLg-OqemlwcL6GLWlNXvjiWyTlZEymJU/pub?gid=90841346&single=true&output=csv',

  // The owner's geocoding sheet (FolderId, Property, Query, Lat, Lng, GeoStatus,
  // Checked): where each listing is, for the map on the app's startup screen.
  // Only ever READ. GEO_SHEET_ID '' means the directory spreadsheet; GEO_TAB ''
  // means the first tab whose header row has FolderId, Lat and Lng.
  GEO_SHEET_ID: '',
  GEO_TAB: '',

  // The Firebase projects whose accounts may sign in (D49). List-It's accounts
  // moved into Keystone's project on Dec 24, 2026; the old project stays here
  // until every installed copy of Post-It signs in to Keystone. For each:
  //   apiKey         asks Google whose a sign-in is. It only names the project: not a secret.
  //   listPeopleUrl  List-It's listPeople there, asked with an admin's sign-in for who is on the team (v13).
  //   app, askFor    how messages name where its people are kept, and who gives a role.
  //   names, people  the Script Properties keeping its people, apart from the other project's.
  FIREBASE_PROJECTS: [
    {
      id: 'apr-listing-live',
      apiKey: 'AIzaSyCO7e6rg1geJWrjN1K_0-wX2ZiJek3kENQ',
      listPeopleUrl: 'https://asia-southeast1-apr-listing-live.cloudfunctions.net/listPeople',
      app: 'Alpha Listing Hub',
      askFor: 'Ask an admin to give it a role on the People screen.',
      managedOn: 'on Alpha Listing Hub\'s People screen',
      names: 'firebaseNames',
      people: 'firebasePeople',
    },
    {
      id: 'apg-keystone',
      apiKey: 'AIzaSyCZEfkAEwHei92MB5YcKlyzFrnUlgo_cgc',
      listPeopleUrl: 'https://asia-southeast1-apg-keystone.cloudfunctions.net/listPeople',
      app: 'Keystone',
      askFor: 'Ask the CEO to give it a role in Keystone\'s User Accounts.',
      managedOn: 'in Keystone\'s User Accounts',
      names: 'keystoneNames',
      people: 'keystonePeople',
    },
  ],

  // The "Virtual Office for posting" folder (v20, D35). Kept out of the
  // directory (D11); each folder inside it is offered in the app as a post to
  // make only when an admin asks (highlights it). Only ever READ. '' turns it off.
  VIRTUAL_OFFICE_FOLDER_ID: '1VvLX072fCFX2SQ9lxlUj6B2ljwm8pAVC',
};

// The sign-in token of the call being answered, when it came with one: then
// the team is Firebase's people, not the Team tab (v13).
var REQUEST_TOKEN_ = '';
// The Firebase project that sign-in is from, one of CONFIG.FIREBASE_PROJECTS (D49).
var REQUEST_PROJECT_ = null;

// Where the postable text ends is decided in Separators.gs, which this project
// must also contain. Do not add a marker list here (D13).

const FOLDER_MIME = 'application/vnd.google-apps.folder';
const DOC_MIME    = 'application/vnd.google-apps.document';
const PHOTO_MIME  = /^image\/(jpeg|png|webp|gif)$/;
const DOC_NAME    = /\.(docx?|txt|md)$/i;

// FB Accounts holds the person's FB broker name(s): the Facebook account name
// they post as (comma separated when more than one). FB Profile Link is the
// link to that profile. A Team tab made before it existed has no FB Profile
// Link column: it is read by header name, and added the first time a Team row
// is written (teamColumns_).
const TEAM_HEADERS   = ['Name', 'Email', 'Role', 'Key', 'FB Accounts', 'FB Profile Link', 'Active'];
const TEAM_OPTIONAL_HEADERS = ['FB Profile Link'];
const ROLES = ['Intern', 'Admin'];

// What each role may call. Admin may call anything.
// Two roles. The Admin assigns the postings and sees everything; an Intern posts.
// An admin may be given a queue too, and posts it as an intern does (D31).
// A Team row that still says "Manager" (the old middle role) counts as Admin.
const PERMISSIONS = {
  // team and updatePerson since 2026-12-02.1: an agent reads the team without emails, and
  // changes only their own FB accounts and profile links (updatePerson_ refuses anyone else's).
  Intern:  ['ping', 'properties', 'property', 'posts', 'assignments', 'logPost', 'addLink', 'setStatus', 'highlights', 'locationRing',
            'team', 'updatePerson'],
  Admin:   ['*'],
};


// ---------------------------------------------------------------- routing

function doGet(e)  { return route_(e.parameter || {}); }
function doPost(e) { return route_(parseBody_(e)); }

function parseBody_(e) {
  var body = {};
  try {
    if (e && e.postData && e.postData.contents) body = JSON.parse(e.postData.contents);
  } catch (err) { /* fall through to query parameters */ }
  return Object.assign({}, e && e.parameter, body);
}

function route_(req) {
  try {
    var me;
    REQUEST_TOKEN_ = req.idToken ? textOf_(req.idToken).trim() : '';
    REQUEST_PROJECT_ = null;
    if (req.idToken) {
      // Signed in with a Firebase account (v11): the account says who you are and your role.
      var account = accountOf_(req.idToken);
      if (!account) return json_({ ok: false, error: 'unauthorized', message: 'Your sign-in has ended. Sign in again.' });
      REQUEST_PROJECT_ = projectOf_(account);
      me = callerOfAccount_(account);
      if (!me) {
        return json_({ ok: false, error: 'unauthorized',
                       message: 'This account can\'t use Post-It yet. ' + REQUEST_PROJECT_.askFor });
      }
    } else {
      me = identify_(req.key);
      if (!me) return json_({ ok: false, error: 'unauthorized', message: 'This copy of Post-It is not registered. Ask your admin for a key.' });
    }
    if (!allowed_(me.role, req.action)) {
      return json_({ ok: false, error: 'forbidden', message: 'Your account cannot do that.' });
    }
    if (REQUEST_TOKEN_ && HUB_PEOPLE_ACTIONS.indexOf(req.action) !== -1) {
      return json_({ ok: false, error: 'hub-people',
                     message: 'People are added and turned off ' + REQUEST_PROJECT_.managedOn + '.' });
    }
    switch (req.action) {
      case 'ping':        return json_({ ok: true, name: me.name, role: me.role, fbAccounts: me.fbAccounts, time: now_(),
                                     version: SERVER_VERSION, rules: rules_() });
      case 'properties':  return json_({ ok: true, properties: listProperties_(me.canSeeInternal) });
      case 'indexCheck':  return json_(indexCheck_());
      case 'property':    return json_({ ok: true, property: getProperty_(req.id, me.canSeeInternal) });
      case 'posts':       return json_({ ok: true, posts: mine_(me, readRows_(CONFIG.POSTS_TAB, POST_FIELDS), 'postedBy') });
      case 'assignments': return json_({ ok: true, assignments: withWeeks_(mine_(me, readRows_(CONFIG.ASSIGNMENTS_TAB, ASSIGN_FIELDS), 'assignedTo')) });
      case 'team':        return json_({ ok: true, team: teamFor_(me) });
      case 'addPerson':   return json_(addPerson_(req, me));
      case 'setActive':   return json_(setActive_(req, me));
      case 'updatePerson': return json_(updatePerson_(req, me));
      case 'newKey':      return json_(newKey_(req, me));
      case 'logPost':     return json_(logPost_(req, me));
      case 'addLink':     return json_(addLink_(req, me));
      case 'saveQueue':   return json_(saveQueue_(req, me));
      case 'saveQueues':  return json_(saveQueues_(req, me));
      case 'setStatus':   return json_(setStatus_(req, me));
      case 'setRules':    return json_(setRules_(req));
      case 'rebuildDirectory': return json_(rebuildDirectory_());
      case 'directoryStatus':  return json_(directoryStatus_());
      case 'spotChecks':  return json_({ ok: true, checks: spotChecks_() });
      case 'saveSpotCheck': return json_(saveSpotCheck_(req, me));
      case 'refusedPosts':  return json_({ ok: true, refused: refusedPosts_() });
      case 'handleRefused': return json_(handleRefused_(req, me));
      case 'highlights':    return json_({ ok: true, highlights: highlights_() });
      case 'setHighlight':  return json_(setHighlight_(req, me));
      case 'locationRing':  return json_(locationRing_(req));
      default:            return json_({ ok: false, error: 'unknown action: ' + req.action });
    }
  } catch (err) {
    return json_({ ok: false, error: String((err && err.message) || err) });
  }
}

function json_(payload) {
  return ContentService
    .createTextOutput(JSON.stringify(payload))
    .setMimeType(ContentService.MimeType.JSON);
}

// ---------------------------------------------------------------- identity
//
// Every person gets their own key, listed on the Team tab. The key is how the
// script knows who is calling, so a role is enforced here rather than being a
// suggestion the client is trusted to honour. Revoking somebody is a matter of
// setting Active to FALSE.

function identify_(key) {
  if (!key) return null;
  var team = teamRows_();

  if (!team.length) {
    // Nothing set up yet: CONFIG.SHARED_KEY is a temporary admin key so you can
    // add the first people. It stops working once Team has a row.
    return (CONFIG.SHARED_KEY && key === CONFIG.SHARED_KEY)
      ? { name: 'Setup', email: '', role: 'Admin', fbAccounts: [], canSeeInternal: true }
      : null;
  }

  var row = team.filter(function (t) {
    return String(t.Key) === String(key) && String(t.Active).toUpperCase() !== 'FALSE';
  })[0];
  return row ? callerOf_(row) : null;
}

/**
 * The caller for a Firebase account (v11), or null when its role can't use
 * Post-It. The role is the account's (agent: Intern; admin or owner: Admin),
 * never the Team tab's. The name is the People screen's (v13: as listPeople
 * last gave it, else the account's own); the FB accounts are the ones the Team
 * tab keeps for the email, or any FB account when it keeps none.
 */
function callerOfAccount_(account) {
  var role = account.role === 'agent' ? 'Intern'
           : (account.role === 'admin' || account.role === 'owner') ? 'Admin' : null;
  if (!role) return null;
  var row = teamRowByEmail_(account.email);
  return {
    name: knownNameOf_(account.email, projectOf_(account)) || account.name || account.email,
    email: account.email,
    role: role,
    fbAccounts: row ? accountsOf_(row['FB Accounts']) : [],
    canSeeInternal: role !== 'Intern',
  };
}

/** The Team tab's row with this email (any case), active or not, or null. It holds only FB accounts now (v13). */
function teamRowByEmail_(email, rows) {
  return (rows || teamRows_()).filter(function (t) { return hasEmail_(t.Email, email); })[0] || null;
}

/**
 * True when a Team row's Email cell lists this email (any case). A cell may
 * list several, with a comma or a space between: a person's old sign-in and
 * their Keystone one share a row while both are in use (D49).
 */
function hasEmail_(cell, email) {
  var want = textOf_(email).trim().toLowerCase();
  return !!want && textOf_(cell).toLowerCase().split(/[\s,;]+/).indexOf(want) !== -1;
}

// ---------------------------------------------------------------- the team, from Firebase (v13)
//
// Signed in by account, the team is List-It's people, from the project the
// sign-in is for (D49). In Keystone's, the CEO makes the account and gives its
// role in User Accounts, and List-It turns that into one of its own; in the old
// one, the People screen did. Agent is Intern, admin or owner is Admin. A
// scanner or an account with no role is not on Post-It's team. The Team tab
// only keeps each person's FB accounts and profile links, by email. listPeople
// answers admins only, so the names it gives are kept in Script Properties (by
// email): an intern's own calls are then credited under the same name the
// admin's screens show.

const HUB_PEOPLE_ACTIONS = ['addPerson', 'setActive', 'newKey'];

/** The Firebase project an account is from. One cached before D49 names none: it is from the first. */
function projectOf_(account) {
  var id = account && account.project;
  return CONFIG.FIREBASE_PROJECTS.filter(function (p) { return p.id === id; })[0] || CONFIG.FIREBASE_PROJECTS[0];
}

/** Firebase's people as Post-It's team, [{ name, email, role, active }], or null without a sign-in token. Cached a minute. */
function firebasePeople_() {
  if (!REQUEST_TOKEN_) return null;
  var project = REQUEST_PROJECT_ || projectOf_(accountOf_(REQUEST_TOKEN_));
  var cache = CacheService.getScriptCache();
  var cacheKey = 'people:' + REQUEST_TOKEN_.slice(-200);
  var hit = cache.get(cacheKey);
  if (hit) {
    try { return JSON.parse(hit); } catch (e) { /* ask again */ }
  }
  var res = UrlFetchApp.fetch(project.listPeopleUrl, {
    method: 'post',
    contentType: 'application/json',
    headers: { Authorization: 'Bearer ' + REQUEST_TOKEN_ },
    payload: JSON.stringify({ data: {} }),
    muteHttpExceptions: true,
  });
  var list = null;
  if (res.getResponseCode() === 200) {
    try { list = (JSON.parse(res.getContentText()).result || {}).people; } catch (e) { list = null; }
  }
  if (!Array.isArray(list)) {
    // Hub lists its people for an admin; an agent gets them as an admin last read them (2026-12-02.2).
    var caller = callerOfAccount_(accountOf_(REQUEST_TOKEN_) || { email: '', name: '', role: '' });
    if (caller && caller.role !== 'Admin') return knownPeopleWith_(caller, project);
    throw new Error('Couldn\'t read the people from ' + project.app + '. Try again.');
  }
  var people = [];
  list.forEach(function (p) {
    if (!p || typeof p !== 'object') return;
    var role = p.role === 'agent' ? 'Intern' : (p.role === 'admin' || p.role === 'owner') ? 'Admin' : null;
    var email = textOf_(p.email).trim().toLowerCase();
    if (!role || !email) return;
    // `intern`, by Keystone's own role: an IT or HR intern is an admin here, and gets queues as an agent does (D50).
    people.push({ name: textOf_(p.name).trim() || email, email: email, role: role, active: p.active !== false, intern: /-intern$/.test(textOf_(p.keystoneRole)) || undefined });
  });
  try { cache.put(cacheKey, JSON.stringify(people), 60); } catch (e) { /* ignore */ }
  rememberNames_(people, project);
  return people;
}

/**
 * Keeps each person's Firebase name by email, for knownNameOf_, and the people
 * themselves, for an agent's Team tab (2026-12-02.2), when List-It won't list
 * them for an agent. Each project's are kept apart. Written only when something changed.
 */
function rememberNames_(people, project) {
  var props = PropertiesService.getScriptProperties();
  var names = {};
  people.forEach(function (p) { names[p.email] = p.name; });
  var text = JSON.stringify(names);
  if (props.getProperty(project.names) !== text) props.setProperty(project.names, text);
  var whole = JSON.stringify(people);
  if (props.getProperty(project.people) !== whole) props.setProperty(project.people, whole);
}

/** The people as an admin last read them, the caller among them: alone, when no admin has yet. */
function knownPeopleWith_(caller, project) {
  var people = [];
  var text = PropertiesService.getScriptProperties().getProperty(project.people);
  if (text) {
    try { people = JSON.parse(text) || []; } catch (e) { people = []; }
  }
  if (!Array.isArray(people)) people = [];
  var email = textOf_(caller.email).trim().toLowerCase();
  if (email && !people.some(function (p) { return p && p.email === email; })) {
    people = people.concat([{ name: caller.name, email: email, role: caller.role, active: true }]);
  }
  return people;
}

/** The person's name as that project's people last gave it, or ''. */
function knownNameOf_(email, project) {
  var text = PropertiesService.getScriptProperties().getProperty(project.names);
  if (!text) return '';
  try { return textOf_((JSON.parse(text) || {})[textOf_(email).trim().toLowerCase()]).trim(); } catch (e) { return ''; }
}

/** One of Firebase's people as the app's TeamMember, with the FB accounts the Team tab keeps for their email. */
function memberOfPerson_(p, rows) {
  var row = teamRowByEmail_(p.email, rows);
  var kept = row ? personOf_(row) : { fbAccounts: [], fbProfiles: [], fbProfileLink: '' };
  return {
    name: p.name,
    role: p.role,
    email: p.email,
    fbAccounts: kept.fbAccounts,
    fbProfiles: kept.fbProfiles,
    fbProfileLink: kept.fbProfileLink,
    active: p.active,
    intern: p.intern,
  };
}

/** The team as the app's TeamMembers: Firebase's people when signed in by account, else the Team tab. */
function teamMembers_() {
  var people = firebasePeople_();
  if (!people) {
    return teamRows_()
      .filter(function (t) { return textOf_(t.Name).trim(); })
      .map(personOf_);
  }
  var rows = teamRows_();
  return withoutOldRecords_(people).map(function (p) { return memberOfPerson_(p, rows); });
}

/**
 * The people, less anyone turned off whose name an active person has. Someone
 * given a Keystone account after List-It moved is in its list twice: new, and
 * as their old record, turned off (D49). Post-It goes by name, so only the one
 * in use may be found.
 */
function withoutOldRecords_(people) {
  function nameOf(p) { return textOf_(p.name).trim().toLowerCase(); }
  var inUse = people.filter(function (p) { return p.active; }).map(nameOf);
  return people.filter(function (p) { return p.active || inUse.indexOf(nameOf(p)) === -1; });
}

/**
 * The Firebase account a sign-in token is for, as { email, name, role,
 * project }, or null when Google says the token is not good (made up, expired,
 * or for a turned-off account). Google's accounts:lookup checks the token itself and
 * gives the account's name and its custom claims, where the role is. The
 * answer is kept for five minutes, under the token's signature, so a busy
 * screen isn't a call each time; a token lasts an hour. A token is only good in
 * the project it was made in, so each is asked until one knows it (D49).
 */
function accountOf_(idToken) {
  var token = textOf_(idToken).trim();
  if (!token) return null;
  var cache = CacheService.getScriptCache();
  var cacheKey = 'idtoken:' + token.slice(-200);
  var hit = cache.get(cacheKey);
  if (hit) {
    try { return JSON.parse(hit); } catch (e) { /* ask Google again */ }
  }
  var account = null;
  for (var i = 0; i < CONFIG.FIREBASE_PROJECTS.length && !account; i++) {
    account = accountIn_(CONFIG.FIREBASE_PROJECTS[i], token);
  }
  if (!account) return null;
  try { cache.put(cacheKey, JSON.stringify(account), 300); } catch (e) { /* ignore */ }
  return account;
}

/** The account a sign-in token is for in one Firebase project, or null when it isn't that project's. */
function accountIn_(project, token) {
  var res = UrlFetchApp.fetch('https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=' + project.apiKey, {
    method: 'post',
    contentType: 'application/json',
    payload: JSON.stringify({ idToken: token }),
    muteHttpExceptions: true,
  });
  if (res.getResponseCode() !== 200) return null;
  var user;
  try { user = (JSON.parse(res.getContentText()).users || [])[0]; } catch (e) { return null; }
  if (!user || user.disabled || !user.email) return null;
  var claims = {};
  try { claims = JSON.parse(user.customAttributes || '{}') || {}; } catch (e) { claims = {}; }
  return {
    email: String(user.email).toLowerCase(),
    name: textOf_(user.displayName).trim(),
    role: textOf_(claims.role).trim(),
    project: project.id,
  };
}

/** A Team row as the caller every action is given. */
function callerOf_(row) {
  var role = roleOf_(row.Role);
  return {
    // Text, as every tracker value is (readRows): Posted By is matched with ===.
    name: textOf_(row.Name),
    email: row.Email,
    role: role,
    fbAccounts: String(row['FB Accounts'] || '').split(',').map(function (x) { return x.trim(); }).filter(String),
    canSeeInternal: role !== 'Intern',
  };
}

/** "Admin" or "Manager" (old name) is Admin; anything else, blank included, is Intern. */
function roleOf_(value) {
  var v = String(value || '').trim().toLowerCase();
  return (v === 'admin' || v === 'manager') ? 'Admin' : 'Intern';
}

/** The Team tab, cached for a minute so a key check is not a sheet read. */
function teamRows_() {
  var cache = CacheService.getScriptCache();
  var hit = cache.get('team');
  if (hit) return JSON.parse(hit);
  var rows = readSheet_('Team', TEAM_HEADERS);
  try { cache.put('team', JSON.stringify(rows), 60); } catch (e) { /* ignore */ }
  return rows;
}

/**
 * The Team tab for the app's screens: Admin only (PERMISSIONS). Built field by
 * field so the Key column can never come along with a row. Revoked people are
 * included, with active: false.
 */
function teamList_() {
  return teamMembers_();
}

/** The team as the caller may see it: an admin, whole; an agent, without anyone's email (2026-12-02.1). */
function teamFor_(me) {
  var team = teamList_();
  if (me.role === 'Admin') return team;
  return team.map(function (m) { return Object.assign({}, m, { email: '' }); });
}

/**
 * One Team row as the app's TeamMember. Every reply that describes a person is
 * built here, field by field, so the Key column cannot come along with it.
 */
function personOf_(t) {
  var accounts = accountsOf_(t['FB Accounts']);
  var links = profileLinksOf_(t['FB Profile Link']);
  return {
    name: textOf_(t.Name),
    role: roleOf_(t.Role),
    email: textOf_(t.Email),
    fbAccounts: accounts,
    // Since v9, each FB account with its own profile link (one person may run
    // several accounts). fbProfileLink stays for an older app: the first link.
    fbProfiles: accounts.map(function (a, i) { return { account: a, link: links[i] || '' }; }),
    fbProfileLink: links.filter(String)[0] || '',
    active: String(t.Active).toUpperCase() !== 'FALSE',
  };
}

/** "APG Main, APG Rentals" -> ['APG Main', 'APG Rentals']. */
function accountsOf_(value) {
  return textOf_(value).split(',').map(function (x) { return x.trim(); }).filter(String);
}

/**
 * The FB Profile Link cell: one link per line, in FB Accounts' order, a blank
 * line where an account has none. A cell from before v9 holds one link, which
 * is the first account's.
 */
function profileLinksOf_(value) {
  return textOf_(value).split('\n').map(function (x) { return x.trim(); });
}

function allowed_(role, action) {
  var list = PERMISSIONS[role] || [];
  return list.indexOf('*') !== -1 || list.indexOf(action) !== -1;
}

/** Interns see their own tracker rows and nobody else's. */
function mine_(me, rows, column) {
  if (me.role !== 'Intern') return rows;
  return rows.filter(function (r) { return r[column] === me.name; });
}

/**
 * Editor helper (ADD_PERSON, the spreadsheet menu): add a person and hand back
 * their key. The same checks as the addPerson action; a refusal is thrown.
 */
function addTeamMember_(name, email, role, fbAccounts, fbProfileLink) {
  var result = addPersonNow_({ name: name, email: email, role: role, fbAccounts: fbAccounts, fbProfileLink: fbProfileLink });
  if (!result.ok) throw new Error(result.message);
  return result.key;
}

// ---------------------------------------------------------------- the team, from the app
//
// addPerson, setActive and newKey: Admin only (PERMISSIONS). Each writes the
// Team tab as text (D7), under the script lock, and clears the cached Team tab
// at once, so a new key works and a revoked or replaced one stops on the next
// call rather than a minute later. A key is in the reply of addPerson and
// newKey only, and in no other reply of any action.

/** A fresh key: 32 hex digits. */
function freshKey_() {
  return Utilities.getUuid().replace(/-/g, '');
}

function addPerson_(req, me) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return { ok: false, error: 'busy', message: 'Someone else is saving. Try again.' };
  try {
    return addPersonNow_(req);
  } finally {
    lock.releaseLock();
  }
}

/** The work of addPerson, for the action and the editor alike. */
function addPersonNow_(req) {
  var name = textOf_(req.name).trim();
  if (!name) return { ok: false, error: 'name-required', message: 'Type the person\'s name.' };

  var role = textOf_(req.role).trim();
  var canonical = ROLES.filter(function (r) { return r.toLowerCase() === role.toLowerCase(); })[0];
  if (!canonical) return { ok: false, error: 'bad-role', message: 'The role must be Admin or Intern.' };

  var accounts = accountsIn_(req.fbAccounts);
  if (accounts.problem) return accounts.problem;
  var link = profileLinkIn_(req.fbProfileLink);
  if (link.problem) return link.problem;
  if (req.fbProfiles !== undefined) {
    var profiles = profilesIn_(req.fbProfiles);
    if (profiles.problem) return profiles.problem;
    accounts = { list: profiles.accounts };
    link = { value: profiles.links };
  }

  // Read fresh, not from the cache: a name added a moment ago must count.
  var want = name.toLowerCase();
  var taken = readSheet_('Team', TEAM_HEADERS).some(function (t) { return textOf_(t.Name).trim().toLowerCase() === want; });
  if (taken) return { ok: false, error: 'duplicate', message: 'There is already someone called ' + name + ' on the team.' };

  var row = { Name: name, Email: textOf_(req.email).trim(), Role: canonical, Key: freshKey_(),
              'FB Accounts': accounts.list.join(', '), 'FB Profile Link': link.value, Active: 'TRUE' };
  var sh = plainTab_('Team', TEAM_HEADERS);
  var col = teamColumns_(sh);
  var out = new Array(Math.max(sh.getLastColumn(), TEAM_HEADERS.length)).fill('');
  TEAM_HEADERS.forEach(function (h) { out[col[h]] = textOf_(row[h]); });
  // As text, like every row this script writes (D7): a key of digits would
  // otherwise come back a number, and a name beginning "=" would be a formula.
  appendText_(sh, out, TEAM_HEADERS.map(function (h) { return col[h]; }));
  CacheService.getScriptCache().remove('team');
  return { ok: true, person: personOf_(row), key: row.Key };
}

function setActive_(req, me) {
  requireAll_(req, ['name']);
  var active = req.active;
  if (active === 'true') active = true;
  if (active === 'false') active = false;
  if (active !== true && active !== false) {
    return { ok: false, error: 'bad-active', message: 'Say whether the person is active: true or false.' };
  }
  if (!active && textOf_(req.name).trim().toLowerCase() === textOf_(me.name).trim().toLowerCase()) {
    return { ok: false, error: 'self', message: 'You cannot deactivate yourself. Ask another admin.' };
  }
  return editTeamRow_(req.name, function (sh, r, col, row) {
    row.Active = active ? 'TRUE' : 'FALSE';
    setText_(sh.getRange(r, col.Active + 1), row.Active);
    return { ok: true, person: personOf_(row) };
  });
}

/**
 * updatePerson { name, fbProfiles?, fbAccounts?, fbProfileLink? }: changes the
 * person's FB accounts and their profile links, only the fields sent, with
 * addPerson's checks. fbProfiles, when sent, replaces both. Name, role and key
 * never change here. Replies { person }.
 */
function updatePerson_(req, me) {
  requireAll_(req, ['name']);
  // An agent changes their own FB details, never anyone else's (2026-12-02.1).
  if (me.role !== 'Admin' && textOf_(req.name).trim().toLowerCase() !== textOf_(me.name).trim().toLowerCase()) {
    return { ok: false, error: 'forbidden', message: 'You can change only your own FB accounts.' };
  }
  var hasAccounts = req.fbAccounts !== undefined;
  var hasLink = req.fbProfileLink !== undefined;
  var accounts = hasAccounts ? accountsIn_(req.fbAccounts) : null;
  if (accounts && accounts.problem) return accounts.problem;
  var link = hasLink ? profileLinkIn_(req.fbProfileLink) : null;
  if (link && link.problem) return link.problem;
  if (req.fbProfiles !== undefined) {
    var profiles = profilesIn_(req.fbProfiles);
    if (profiles.problem) return profiles.problem;
    accounts = { list: profiles.accounts };
    link = { value: profiles.links };
  }
  if (REQUEST_TOKEN_) return updateMemberProfiles_(req.name, accounts, link);
  return editTeamRow_(req.name, function (sh, r, col, row) {
    if (accounts) {
      row['FB Accounts'] = accounts.list.join(', ');
      setText_(sh.getRange(r, col['FB Accounts'] + 1), row['FB Accounts']);
    }
    if (link) {
      row['FB Profile Link'] = link.value;
      setText_(sh.getRange(r, col['FB Profile Link'] + 1), row['FB Profile Link']);
    }
    return { ok: true, person: personOf_(row) };
  });
}

/** FB Accounts as sent (a list, or comma-separated text): { list } or { problem }. */
function accountsIn_(value) {
  var accounts = value;
  if (accounts === undefined || accounts === null || accounts === '') accounts = [];
  if (typeof accounts === 'string') accounts = accountsOf_(accounts);
  if (!Array.isArray(accounts) || accounts.some(function (a) { return typeof a !== 'string'; })) {
    return { problem: { ok: false, error: 'bad-accounts', message: 'The Facebook accounts must be a list of names.' } };
  }
  accounts = accounts.map(function (a) { return a.trim(); }).filter(String);
  if (accounts.some(function (a) { return a.indexOf(',') !== -1; })) {
    return { problem: { ok: false, error: 'bad-accounts', message: 'A Facebook account name cannot contain a comma.' } };
  }
  return { list: accounts };
}

/**
 * fbProfiles as sent: [{ account, link? }], one per FB account the person
 * posts as. Rows with neither are skipped. Replies { accounts, links } with
 * links as the FB Profile Link cell holds them, or { problem }.
 */
function profilesIn_(value) {
  if (!Array.isArray(value)) return { problem: badProfiles_('The Facebook accounts must be a list.') };
  var accounts = [];
  var links = [];
  for (var i = 0; i < value.length; i++) {
    var p = value[i];
    if (!p || typeof p !== 'object' || typeof p.account !== 'string' || (p.link !== undefined && typeof p.link !== 'string')) {
      return { problem: badProfiles_('The Facebook accounts must be a list.') };
    }
    var account = p.account.trim();
    var link = profileLinkIn_(p.link);
    if (link.problem) return link;
    if (!account && !link.value) continue;
    if (!account) return { problem: badProfiles_('Type the name of the account for ' + link.value + '.') };
    if (account.indexOf(',') !== -1) return { problem: badProfiles_('A Facebook account name cannot contain a comma.') };
    var lower = account.toLowerCase();
    if (accounts.some(function (a) { return a.toLowerCase() === lower; })) {
      return { problem: badProfiles_(account + ' is listed twice.') };
    }
    accounts.push(account);
    links.push(link.value);
  }
  while (links.length && !links[links.length - 1]) links.pop();
  return { accounts: accounts, links: links.join('\n') };
}

function badProfiles_(message) {
  return { ok: false, error: 'bad-accounts', message: message };
}

// A Facebook profile's address: https, on facebook.com (www., m., web.) or
// fb.com, any path. Typed without a scheme, https:// is put in front first.
// The app applies the same rule (src/core/links.ts, facebookProfileProblem).
const FACEBOOK_PROFILE_HOSTS = ['facebook.com', 'www.facebook.com', 'm.facebook.com', 'web.facebook.com', 'fb.com'];

/** The profile link as sent: { value } ('' when blank) or { problem }. */
function profileLinkIn_(value) {
  if (value === undefined || value === null) return { value: '' };
  if (typeof value !== 'string') return { problem: badProfileLink_() };
  var text = value.trim();
  if (!text) return { value: '' };
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(text)) text = 'https://' + text;
  var m = /^https:\/\/([^\/?#\s]+)(?:[\/?#][^\s]*)?$/i.exec(text);
  if (!m || FACEBOOK_PROFILE_HOSTS.indexOf(m[1].toLowerCase()) === -1) return { problem: badProfileLink_() };
  return { value: text };
}

function badProfileLink_() {
  return { ok: false, error: 'bad-profile-link', message: 'That isn\'t a Facebook profile link.' };
}

/**
 * updatePerson for one of Firebase's people (v13): their FB accounts and links
 * go on the Team tab row that lists their email, made when there is none (no key: an
 * account signs in by its own sign-in). Name and Role there follow Firebase.
 */
function updateMemberProfiles_(name, accounts, link) {
  var want = textOf_(name).trim().toLowerCase();
  var person = teamMembers_().filter(function (m) { return m.name.trim().toLowerCase() === want; })[0];
  if (!person) return { ok: false, error: 'notfound', message: 'There is nobody called ' + textOf_(name).trim() + ' on the team.' };
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return { ok: false, error: 'busy', message: 'Someone else is saving. Try again.' };
  try {
    var sh = plainTab_('Team', TEAM_HEADERS);
    var col = teamColumns_(sh);
    var values = sh.getDataRange().getValues();
    var r = -1;
    for (var i = 1; i < values.length; i++) {
      if (hasEmail_(values[i][col.Email], person.email)) { r = i; break; }
    }
    var row = {};
    TEAM_HEADERS.forEach(function (h) { row[h] = r === -1 ? '' : values[r][col[h]]; });
    row.Name = person.name;
    // A row found keeps its Email as it is: it may list the person's other sign-in too (D49).
    if (r === -1) row.Email = person.email;
    row.Role = person.role;
    row.Active = 'TRUE';
    if (accounts) row['FB Accounts'] = accounts.list.join(', ');
    if (link) row['FB Profile Link'] = link.value;
    var at = r === -1 ? sh.getLastRow() + 1 : r + 1;
    ['Name', 'Email', 'Role', 'Active', 'FB Accounts', 'FB Profile Link'].forEach(function (h) {
      setText_(sh.getRange(at, col[h] + 1), textOf_(row[h]));
    });
    CacheService.getScriptCache().remove('team');
    return { ok: true, person: memberOfPerson_(person, [row]) };
  } finally {
    lock.releaseLock();
  }
}

function newKey_(req, me) {
  requireAll_(req, ['name']);
  return editTeamRow_(req.name, function (sh, r, col, row) {
    var key = freshKey_();
    setText_(sh.getRange(r, col.Key + 1), key);
    return { ok: true, key: key };
  });
}

/**
 * Finds the person's one Team row by name, as case-insensitive as addPerson's
 * duplicate check, and hands it to `edit` under the lock. The cached Team tab
 * is cleared after the edit, so the change holds from the next call.
 */
function editTeamRow_(name, edit) {
  var want = textOf_(name).trim().toLowerCase();
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return { ok: false, error: 'busy', message: 'Someone else is saving. Try again.' };
  try {
    var sh = plainTab_('Team', TEAM_HEADERS);
    var col = teamColumns_(sh);
    var values = sh.getDataRange().getValues();
    var found = [];
    for (var r = 1; r < values.length; r++) {
      if (textOf_(values[r][col.Name]).trim().toLowerCase() === want) found.push(r);
    }
    if (!found.length) return { ok: false, error: 'notfound', message: 'There is nobody called ' + textOf_(name).trim() + ' on the team.' };
    if (found.length > 1) {
      return { ok: false, error: 'duplicate', message: 'Two rows on the Team tab are called ' + textOf_(name).trim() + '. Fix the tab first.' };
    }
    var row = {};
    TEAM_HEADERS.forEach(function (h) { row[h] = values[found[0]][col[h]]; });
    var result = edit(sh, found[0] + 1, col, row);
    CacheService.getScriptCache().remove('team');
    return result;
  } finally {
    lock.releaseLock();
  }
}

/**
 * The Team tab's header -> 0-based column. Every one of TEAM_HEADERS must be
 * there, except the optional ones (FB Profile Link), which a tab made before
 * them lacks: such a header is added after the last column, as it is about to
 * be written.
 */
function teamColumns_(sh) {
  var header = sh.getRange(1, 1, 1, Math.max(sh.getLastColumn(), 1)).getValues()[0]
    .map(function (h) { return textOf_(h).trim(); });
  var col = {}, missing = [];
  TEAM_HEADERS.forEach(function (h) {
    col[h] = header.indexOf(h);
    if (col[h] === -1 && TEAM_OPTIONAL_HEADERS.indexOf(h) === -1) missing.push(h);
  });
  if (missing.length) throw new Error('The Team tab has no column for: ' + missing.join(', ') + '.');
  TEAM_OPTIONAL_HEADERS.forEach(function (h) {
    if (col[h] !== -1) return;
    var last = sh.getLastColumn();
    if (last >= sh.getMaxColumns()) sh.insertColumnAfter(last);
    setText_(sh.getRange(1, last + 1), h);
    sh.getRange(1, last + 1).setFontWeight('bold');
    col[h] = last;
  });
  return col;
}

/** An active person on the Team tab, by name (case-insensitive), or null. */
function activePerson_(name) {
  var want = textOf_(name).trim().toLowerCase();
  if (!want) return null;
  return teamMembers_().filter(function (m) {
    return m.active && textOf_(m.name).trim().toLowerCase() === want;
  })[0] || null;
}

// ---------------------------------------------------------------- the directory
//
// BuildDirectory.gs walks Drive on a schedule and writes one row per property.
// This script only reads that sheet, so a search is a single read rather than
// hundreds of Drive calls. Columns are found by header name, as with the
// tracker, so the sheet can be rearranged without breaking anything.

const DIRECTORY_FIELDS = {
  category:    { headers: ['Category'], required: true },
  listingType: { headers: ['Listing type'] },
  subCategory: { headers: ['Sub-category'] },
  name:        { headers: ['Property'], required: true },
  folder:      { headers: ['Folder'] },
  photoCount:  { headers: ['Photos'] },
  photoLinks:  { headers: ['Photo links'] },
  postingText: { headers: ['Posting text'] },
  cutAt:       { headers: ['Cut at'] },
  hasOwner:    { headers: ['Owner section'] },
  issues:      { headers: ['Issues'] },
  id:          { headers: ['FolderId'], required: true },
  docId:       { headers: ['DocId'] },
};

function directoryBook_() {
  return CONFIG.DIRECTORY_SHEET_ID
    ? SpreadsheetApp.openById(CONFIG.DIRECTORY_SHEET_ID)
    : book_();
}

/** Every property, cached for a minute so a burst of calls is one read. */
function directoryRows_() {
  var cache = CacheService.getScriptCache();
  var hit = cache.get('dir');
  if (hit) return JSON.parse(hit);

  var sh = directoryBook_().getSheetByName(CONFIG.DIRECTORY_TAB);
  if (!sh) {
    throw new Error('No "' + CONFIG.DIRECTORY_TAB + '" tab. Run BuildDirectory.gs first.');
  }
  var values = sh.getDataRange().getValues();
  if (values.length < 2) return [];

  var col = columnsIn_(values[0], DIRECTORY_FIELDS, sh.getName());
  var tz = zoneOf_(sh);
  var out = values.slice(1)
    .filter(function (r) { return r[col.id]; })
    .map(function (r) { return fieldsOf_(r, DIRECTORY_FIELDS, col, tz); });

  try { cache.put('dir', JSON.stringify(out), 60); } catch (e) { /* too big to cache */ }
  return out;
}

/**
 * The Posts tab's Property type for a listing: its Directory category, title
 * cased the way the owner's tracker writes it ("Warehouse", "Commercial
 * Space", "Condo / House and Lot"). Found by folder id; `fallback` (the
 * category the app sent) when the Directory has no such row or cannot be read.
 */
function propertyTypeOf_(propertyId, fallback) {
  var category = '';
  try {
    var id = textOf_(propertyId).trim();
    var row = id ? directoryRows_().filter(function (r) { return r.id === id; })[0] : null;
    if (row) category = textOf_(row.category);
  } catch (e) { /* no directory: use what the app sent */ }
  return propertyType_(category.trim() ? category : fallback);
}

// Lower case inside a title, as the owner writes "Condo / House and Lot".
const TITLE_SMALL_WORDS = ['a', 'an', 'and', 'at', 'by', 'for', 'in', 'of', 'on', 'or', 'the', 'to', 'with'];

/**
 * A category as the tracker's Property type: "COMMERCIAL SPACE" ->
 * "Commercial Space", "CONDO / HOUSE AND LOT" -> "Condo / House and Lot".
 * Only text written all in one case is recased; "Virtual Office for posting"
 * has been written with care already, and stays as it is. The app's
 * propertyType (core/records.ts), character for character.
 */
function propertyType_(category) {
  var text = textOf_(category).trim().replace(/\s+/g, ' ');
  if (text !== text.toUpperCase() && text !== text.toLowerCase()) return text;
  var index = 0;
  return text.toLowerCase().replace(/[\p{L}\p{N}']+/gu, function (word) {
    var first = index++ === 0;
    if (!first && TITLE_SMALL_WORDS.indexOf(word) !== -1) return word;
    return word.charAt(0).toUpperCase() + word.slice(1);
  });
}

/** Property name for a folder id. */
function nameOf_(propertyId) {
  var row = directoryRows_().filter(function (r) { return r.id === propertyId; })[0];
  return row ? row.name : '';
}

/** Folder id for a property name, so the client may send either. */
function idOf_(propertyName) {
  var want = String(propertyName || '').trim().toLowerCase();
  var row = directoryRows_().filter(function (r) {
    return String(r.name).trim().toLowerCase() === want;
  })[0];
  return row ? row.id : '';
}

// ---------------------------------------------------------------- properties

/**
 * The search list: small, no document text. With the checker's index joined
 * on, when it can be read: city, size, deal type and availability, and whether
 * the checker knows the listing at all. When it cannot (switched off, or the
 * fetch failed) the rows go out without those fields, and the call still works.
 */
function listProperties_(includeDocId) {
  var checker = checkerIndex_(false);
  var geo = geoIndex_();
  var office = virtualOfficeList_();
  var officeIds = idSet_(office);
  var saved = {};   // posts whose text the Directory has a copy of (D43)
  return directoryRows_().filter(function (r) {
    if (!isVirtualOfficeRow_(r, officeIds)) return true;
    if (textOf_(r.postingText).trim()) saved[textOf_(r.id).trim()] = true;
    return false;
  }).map(function (r) {
    var out = {
      id: r.id,
      name: r.name,
      category: r.category,
      listingType: r.listingType,
      subCategory: r.subCategory,
      photoCount: Number(r.photoCount) || 0,
      hasIssues: !!String(r.issues || '').trim(),
      // As BuildDirectory.gs wrote it: the planner skips "No separator" and "No document".
      issues: textOf_(r.issues),
    };
    // The posting document's id, for an Admin's "Open doc" (doc health). Only
    // when there is one, and never to an intern, who has no use for it.
    var docId = textOf_(r.docId).trim();
    if (includeDocId && docId) out.docId = docId;
    joinChecker_(out, checker, r.id);
    joinGeo_(out, geo, r.id);
    return out;
  }).concat(office.map(function (o) {
    if (!saved[o.id]) return o;
    var issues = issuesWithText_(o.issues);
    return Object.assign({}, o, { issues: issues, hasIssues: issues !== '' });
  }));
}

// ---------------------------------------------------------------- virtual office (v20)
//
// The Virtual Office for posting folder holds a few ready-made posts, one per
// folder inside it ("2026 NEW VIRTUAL OFFICE", "2026 V2.0 …"). They are not
// listings: the directory leaves the folder out (D11), and the app offers
// them only to post when an admin asks, by highlighting one (D35). This only
// ever READS the folder: a Word file is not converted, because converting
// writes a copy into Drive.

// As the owner's tracker already writes it in Property type, so a post logged here matches.
const VIRTUAL_OFFICE_CATEGORY = 'Virtual Office for posting';

/**
 * Each post in the folder, cached for ten minutes: { id, name, docId, docMime,
 * photos: [{ id, name }], issues }. Empty when the folder is turned off or
 * can't be opened, and then not cached, so the next call tries again.
 */
function virtualOfficeRows_() {
  if (!CONFIG.VIRTUAL_OFFICE_FOLDER_ID) return [];
  var cache = CacheService.getScriptCache();
  var hit = cache.get('vo');
  if (hit) return JSON.parse(hit);
  var out = [];
  try {
    var folders = DriveApp.getFolderById(CONFIG.VIRTUAL_OFFICE_FOLDER_ID).getFolders();
    while (folders.hasNext()) out.push(virtualOfficeRow_(folders.next()));
  } catch (e) {
    return [];
  }
  out.sort(function (a, b) { return a.name.localeCompare(b.name, 'en', { numeric: true }); });
  try { cache.put('vo', JSON.stringify(out), 600); } catch (e) { /* too big to cache */ }
  return out;
}

/** One post: the first document and every photo in its folder and the folders inside it. */
function virtualOfficeRow_(folder) {
  var photos = [], doc = null;
  var walk = function (f, depth) {
    var files = f.getFiles();
    while (files.hasNext()) {
      var file = files.next();
      var mime = file.getMimeType();
      if (PHOTO_MIME.test(mime)) photos.push({ id: file.getId(), name: file.getName() });
      else if (!doc && (mime === DOC_MIME || mime === 'text/plain' || DOC_NAME.test(file.getName()))) {
        doc = { id: file.getId(), mime: mime, name: file.getName() };
      }
    }
    if (depth >= 2) return;
    var inside = f.getFolders();
    while (inside.hasNext()) walk(inside.next(), depth + 1);
  };
  walk(folder, 1);
  photos.sort(function (a, b) { return a.name.localeCompare(b.name, 'en', { numeric: true }); });

  var issues = [];
  if (!doc) issues.push('No document');
  else if (doc.mime !== DOC_MIME && doc.mime !== 'text/plain' && !/\.(txt|md)$/i.test(doc.name)) {
    issues.push('Word file — save it as a Google Doc');
  }
  if (!photos.length) issues.push('No photos');
  return {
    id: folder.getId(),
    name: String(folder.getName()).trim(),
    docId: doc ? doc.id : '',
    docMime: doc ? doc.mime : '',
    photos: photos,
    issues: issues.join(' · '),
  };
}

/** The ids of these rows, for a quick "is it one of them". */
function idSet_(rows) {
  var ids = {};
  rows.forEach(function (r) { ids[r.id] = true; });
  return ids;
}

/**
 * Whether a Directory row is really one of the virtual office's posts (D41):
 * one of its folders, or any row under its category. The Directory should
 * leave that folder out (D11), but a sheet built before it did still lists
 * them, each with "No separator", and the app keeps the first row of an id,
 * so the Directory's row would win: its text cut and flagged, and given out
 * like any listing instead of only when an admin highlights it (D35). Such a
 * row is never a listing; the virtual office's own row is the one sent.
 */
function isVirtualOfficeRow_(row, officeIds) {
  return officeIds[textOf_(row.id).trim()] === true ||
    textOf_(row.category).trim().toLowerCase() === VIRTUAL_OFFICE_CATEGORY.toLowerCase();
}

/**
 * A post's issues once its text is in hand (D43): a Word file the server
 * can't read is no longer a problem when the Directory has its text.
 */
function issuesWithText_(issues) {
  return String(issues || '').split(' · ').filter(function (part) {
    return part && !/^Word file/.test(part);
  }).join(' · ');
}

/** The posts as rows of the list. `onRequest` keeps them out of Fill queues unless highlighted. */
function virtualOfficeList_() {
  return virtualOfficeRows_().map(function (v) {
    return {
      id: v.id,
      name: v.name,
      category: VIRTUAL_OFFICE_CATEGORY,
      listingType: '',
      subCategory: '',
      photoCount: v.photos.length,
      hasIssues: v.issues !== '',
      issues: v.issues,
      onRequest: true,
    };
  });
}

/**
 * One post's detail, as getProperty_ sends a listing's, read from its folder
 * now. `saved` is the Directory's copy of its text, when a stale row has one
 * (D43): BuildDirectory.gs reads a Word file through a converted copy, which
 * this never makes, so for a Word file that copy is the only text there is.
 */
function virtualOfficeProperty_(id, saved) {
  var v = virtualOfficeRows_().filter(function (r) { return r.id === id; })[0];
  if (!v) throw new Error('property not found: ' + id);
  var text = '', live = false;
  if (v.docId) {
    try {
      text = readLiveDoc_(v.docId, v.docMime);
      live = true;
    } catch (e) {
      // A Word file, or a document since removed: the Directory's copy if there is one, else
      // nothing to show, and the app offers pasting it.
    }
  }
  if (!String(text).trim() && textOf_(saved).trim()) {
    text = textOf_(saved);
    live = false;
  }
  var out = {
    id: v.id,
    name: v.name,
    category: VIRTUAL_OFFICE_CATEGORY,
    listingType: '',
    subCategory: '',
    folder: 'https://drive.google.com/drive/folders/' + v.id,
    issues: v.issues,
    live: live,
    onRequest: true,
    photos: v.photos.map(function (p, i) {
      return {
        id: p.id,
        name: 'photo ' + (i + 1),
        url: 'https://drive.google.com/uc?export=download&id=' + p.id,
        thumb: 'https://drive.google.com/thumbnail?id=' + p.id + '&sz=w640',
      };
    }),
  };
  // Its documents are written for posting, every line (D35): no separator is looked for and
  // no line is flagged, so the text goes out whole, as a separated document's public part does.
  // With no text there is nothing to show, and the app offers pasting it (D34).
  var whole = String(text).trim();
  if (whole) out.issues = issuesWithText_(out.issues);
  out.publicText = whole;
  out.hasInternal = whole !== '';
  out.withheld = whole === '';
  out.cutAt = '';
  var last = latestPost_(v.id, v.name);
  if (last) out.lastPosted = { date: last.day, by: last.postedBy };
  return out;
}

/** Adds `lat` and `lng` for folder `id` when the geocoding sheet has them; nothing otherwise. */
function joinGeo_(out, geo, id) {
  var g = geo[textOf_(id).trim()];
  if (g) {
    out.lat = g.lat;
    out.lng = g.lng;
  }
  return out;
}

// ---------------------------------------------------------------- the geocoding sheet
//
// The owner keeps a sheet of where each listing is: FolderId, Property, Query,
// Lat, Lng, GeoStatus, Checked. It is read by header name, joined on FolderId,
// and never written. A row counts only when Lat and Lng are numbers inside the
// Philippines; anything else is left out, so a listing without a good position
// simply has no lat/lng.

const GEO_CACHE = 'geo';
const GEO_CACHE_SECONDS = 600;
// The Philippines, generously: the app's map is drawn over the same box.
const PH_BOUNDS = { south: 4.5, north: 19.5, west: 116.5, east: 127 };

/**
 * Folder ID -> { lat, lng }. Empty when the sheet or tab cannot be found or
 * read: the map is a bonus, never a reason for `properties` to fail. Cached
 * for ten minutes, like the checker's index.
 */
function geoIndex_() {
  var hit = getChunked_(GEO_CACHE);
  if (hit) return hit;
  var index = {};
  try {
    index = readGeoIndex_();
  } catch (e) {
    index = {};
  }
  putChunked_(GEO_CACHE, index, GEO_CACHE_SECONDS);
  return index;
}

function readGeoIndex_() {
  var id = textOf_(CONFIG.GEO_SHEET_ID).trim();
  var book = id ? SpreadsheetApp.openById(id) : directoryBook_();
  var wanted = textOf_(CONFIG.GEO_TAB).trim();
  var sheets = wanted ? [book.getSheetByName(wanted)] : book.getSheets();
  var index = {};
  for (var i = 0; i < sheets.length; i++) {
    var sh = sheets[i];
    if (!sh) continue;
    var values = sh.getDataRange().getValues();
    if (values.length < 1) continue;
    var header = values[0].map(function (h) { return textOf_(h).trim().toLowerCase(); });
    var col = { id: header.indexOf('folderid'), lat: header.indexOf('lat'), lng: header.indexOf('lng') };
    if (col.id === -1 || col.lat === -1 || col.lng === -1) continue;
    values.slice(1).forEach(function (r) {
      var folder = textOf_(r[col.id]).trim();
      var lat = coordinate_(r[col.lat]);
      var lng = coordinate_(r[col.lng]);
      if (!folder || lat === null || lng === null) return;
      if (lat < PH_BOUNDS.south || lat > PH_BOUNDS.north || lng < PH_BOUNDS.west || lng > PH_BOUNDS.east) return;
      index[folder] = { lat: lat, lng: lng };
    });
    return index; // the first tab that has the columns is the one
  }
  return index;
}

/** A cell as a coordinate: a number, or text that is one. null for anything else. */
function coordinate_(value) {
  if (typeof value === 'number') return isFinite(value) ? value : null;
  var text = textOf_(value).trim();
  if (!/^[+-]?(\d+\.?\d*|\.\d+)$/.test(text)) return null;
  var n = Number(text);
  return isFinite(n) ? n : null;
}

/**
 * Adds the checker's fields for folder `id` to `out`: city, size, deal type,
 * building, created (yyyy-MM-dd, or '' when unreadable), availability and
 * inChecker. Nothing when the join is off or the index could
 * not be read (`checker` null), so the fields are then absent.
 */
function joinChecker_(out, checker, id) {
  if (!checker) return out;
  var c = checker[textOf_(id).trim()];
  out.city = c ? c.city : '';
  out.size = c ? c.size : '';
  out.dealType = c ? c.dealType : '';
  out.building = c ? textOf_(c.building) : '';
  out.created = c ? checkerDay_(c.created) : '';
  out.availability = c ? availabilityOf_(c.status) : '';
  out.inChecker = !!c;
  return out;
}

// ---------------------------------------------------------------- the brochure map's ring
//
// A brochure's location map is a satellite photo with a red ellipse on it, "the
// property is somewhere in here", and nothing that points to the spot (APG
// GIS's docs/BROCHURE-MAP.md). `locationRing` works the ellipse out here, so
// the exact point never leaves the server: the reply is the finished ring, its
// centre, its size and its tilt, and nothing else.
//
// The centre is the listing's pin on the APG map, always (the brief's rule 5).
// That pin is public already, so a ring around it gives nothing new away; a
// ring moved its own way would combine with the pin and narrow the spot down.
// So Post-It works the pin out exactly as APG GIS does: from the same geocoding
// sheet, the same folder id, the same kind and the same secret, the Script
// Property PIN_SECRET copied from APG GIS's project. It is never made here,
// unlike APG GIS's pinSecret_: a new one would not match the APG map. Changing
// it moves every ring, as it moves every APG pin (D33).

const PIN_SECRET_PROPERTY = 'PIN_SECRET';
const RING = {
  STEPS: 128,              // points around the ellipse; the reply has one more, the first again
  NEAR: 220,               // metres: the furthest APG moves a pin (apgMovePin_)...
  FAR: 550,                // ...and a warehouse's
  MARGIN: 50,              // metres: also covers the pin's rounding (under 8 m) and the polygon's chords
  BUILDING_REACH: 40,      // metres: how far one building reaches from its middle
  UNKNOWN_LOT_REACH: 500,  // metres: land or a warehouse whose size can't be read (a 79 ha tract)
  MAX_LOT_SQM: 10000000,   // 1,000 ha: a Size bigger than this is a typo, read as unknown
};
const METRES_PER_DEGREE = 111320;

// APG GIS's KINDS (server/Feed.gs), unchanged: a pin's distance depends on its kind.
const APG_KINDS = {
  'COMMERCIAL SPACE': 'commercial', COMMERCIAL: 'commercial',
  'CONDO HOUSE AND LOT': 'condo', CONDO: 'condo', 'HOUSE AND LOT': 'condo',
  'OFFICE SPACE': 'office', OFFICE: 'office',
  WAREHOUSE: 'warehouse',
};

/**
 * Everyone: the brochure map's ring for the listing whose folder id is
 * `req.id`. { ring: [[lng, lat] x 129], center: [lng, lat], semiMajor,
 * semiMinor (metres), tilt (degrees, anticlockwise from east) }. Refused, with
 * a sentence and a `reason`, when there is no PIN_SECRET ('no-secret'), no such
 * listing ('not-found') or no position for it ('no-position').
 *
 * The brief's highlightFor with a publicPin, then its ellipseRing. One change:
 * `far` is APG's furthest move, without the brief's max(.., distance(point,
 * pin)). Here the pin is worked out from the very point, so that distance is
 * past the furthest move only by the pin's rounding, under 8 m, which MARGIN
 * covers; and when it is, the ring's size would give away how far the point
 * is from the public pin, to the metre. So the size never depends on the point.
 */
function locationRing_(req) {
  requireAll_(req, ['id']);
  var secret = textOf_(PropertiesService.getScriptProperties().getProperty(PIN_SECRET_PROPERTY)).trim();
  if (!secret) return ringRefusal_('no-secret', 'The location map isn\'t set up yet. Ask your admin.');

  var want = textOf_(req.id).trim();
  var row = directoryRows_().filter(function (r) { return textOf_(r.id).trim() === want; })[0];
  if (!row) return ringRefusal_('not-found', 'That listing isn\'t in the directory.');
  var id = textOf_(row.id).trim();
  var spot = geoIndex_()[id];
  if (!spot) return ringRefusal_('no-position', 'This listing has no map position yet.');

  var kind = apgKindOf_(row.category);
  var wide = kind === 'warehouse';
  var pin = apgMovePin_(spot.lat, spot.lng, id, wide, secret);
  var draws = ringDraws_(id, secret);
  var checker = checkerIndex_(false);
  var reach = ringReach_(row.category, checker && checker[id] ? checker[id].size : '');

  var far = wide ? RING.FAR : RING.NEAR;
  var semiMinor = Math.ceil(far + reach + RING.MARGIN);
  var semiMajor = Math.ceil(semiMinor * (1.25 + 0.4 * draws[2]));
  var tilt = Math.round(draws[3] * 180);
  var center = [pin[1], pin[0]];
  return {
    ok: true,
    ring: ellipseRing_(center, semiMajor, semiMinor, tilt),
    center: center,
    semiMajor: semiMajor,
    semiMinor: semiMinor,
    tilt: tilt,
  };
}

/** A refusal the app can show as it is: `error` and `message` are the same sentence. */
function ringRefusal_(reason, sentence) {
  return { ok: false, error: sentence, message: sentence, reason: reason };
}

/** APG GIS's kindOf_ (server/Feed.gs), unchanged: 'commercial', 'condo', 'office', 'warehouse' or 'unsorted'. */
function apgKindOf_(category) {
  var n = textOf_(category).toUpperCase().replace(/&/g, ' AND ').replace(/[^A-Z0-9]+/g, ' ').trim();
  return APG_KINDS[n] || 'unsorted';
}

/**
 * APG GIS's movePin_ (server/Feed.gs), unchanged: the listing's public pin,
 * [lat, lng]. Moved 80-220 m (a warehouse, `wide`, 200-550 m) in a direction
 * only the secret decides, then rounded to 4 decimals. It must stay identical
 * to APG GIS's, byte for byte, or the ring is a second, separately moved pin.
 */
function apgMovePin_(lat, lng, id, wide, secret) {
  var bytes = Utilities.computeHmacSha256Signature(String(id), secret);
  var unit = function (i) {
    return (((bytes[i] & 255) << 8) | (bytes[i + 1] & 255)) / 65536;
  };
  var angle = unit(0) * 2 * Math.PI;
  var metres = wide ? 200 + unit(2) * 350 : 80 + unit(2) * 140;
  var dLat = (metres * Math.cos(angle)) / 111320;
  var dLng = (metres * Math.sin(angle)) / (111320 * Math.cos((lat * Math.PI) / 180));
  return [Math.round((lat + dLat) * 1e4) / 1e4, Math.round((lng + dLng) * 1e4) / 1e4];
}

/**
 * The brief's draws(): four numbers in [0, 1) from the HMAC apgMovePin_ uses,
 * each two bytes big-endian over 65536. Bytes 0-3 move the pin; 4-5 shape the
 * ring and 6-7 tilt it.
 */
function ringDraws_(id, secret) {
  var bytes = Utilities.computeHmacSha256Signature(String(id), secret);
  return [0, 2, 4, 6].map(function (i) {
    return (((bytes[i] & 255) << 8) | (bytes[i + 1] & 255)) / 65536;
  });
}

/**
 * How far the lot reaches from its middle, in metres. Land and warehouses: the
 * radius of a circle of the lot's area, from the checker's Size (sqm), never
 * less than one building; UNKNOWN_LOT_REACH when the size can't be read. Anything
 * else is one building.
 */
function ringReach_(category, size) {
  if (apgKindOf_(category) !== 'warehouse' && !landCategory_(category)) return RING.BUILDING_REACH;
  var sqm = lotSqm_(size);
  return sqm === null ? RING.UNKNOWN_LOT_REACH : Math.max(RING.BUILDING_REACH, Math.sqrt(sqm / Math.PI));
}

/** Land: a category APG GIS has no kind for that names a lot or land ("LOT", "LOT ONLY"), not "HOUSE AND LOT". */
function landCategory_(category) {
  if (apgKindOf_(category) !== 'unsorted') return false;
  var n = textOf_(category).toUpperCase().replace(/&/g, ' AND ').replace(/[^A-Z0-9]+/g, ' ').trim();
  return /\b(?:LOTS?|LAND)\b/.test(n);
}

/**
 * The lot's area in sqm from the checker's Size (sqm) text, read to err large,
 * or null when it says nothing readable. Every number counts, added up, so a
 * range or several units ("150-245", "160.63, 370") are all of them together.
 * A comma between groups of three digits is a thousands comma: "787,374" is
 * one lot of 787,374 sqm. A number followed by ha or hectares is 10,000 sqm a
 * hectare. More than MAX_LOT_SQM is a typo, not a lot: null.
 */
function lotSqm_(size) {
  var text = textOf_(size).toLowerCase().replace(/m2(?!\d)/g, 'm');
  var number = /\d{1,3}(?:,\d{3})+(?!\d)(?:\.\d+)?|\d+(?:\.\d+)?/g;
  var total = 0;
  var found = false;
  var m;
  while ((m = number.exec(text)) !== null) {
    var value = Number(m[0].replace(/,/g, ''));
    if (/^\s*(?:ha|has|hectares?)\b/.test(text.slice(m.index + m[0].length))) value *= 10000;
    total += value;
    found = true;
  }
  if (!found || !(total > 0) || total > RING.MAX_LOT_SQM) return null;
  return total;
}

/** The brief's ellipseRing: STEPS points around the ellipse, [lng, lat], and the first again to close it. */
function ellipseRing_(center, semiMajor, semiMinor, tilt) {
  var t = (tilt * Math.PI) / 180;
  var ring = [];
  for (var i = 0; i < RING.STEPS; i++) {
    var a = (i / RING.STEPS) * 2 * Math.PI;
    var x = semiMajor * Math.cos(a);
    var y = semiMinor * Math.sin(a);
    ring.push(shiftPoint_(center, x * Math.cos(t) - y * Math.sin(t), x * Math.sin(t) + y * Math.cos(t)));
  }
  ring.push(ring[0]);
  return ring;
}

/** The brief's shift: [lng, lat] moved `east` and `north` metres. */
function shiftPoint_(p, east, north) {
  return [p[0] + east / (METRES_PER_DEGREE * Math.cos((p[1] * Math.PI) / 180)), p[1] + north / METRES_PER_DEGREE];
}

// ---------------------------------------------------------------- the listing checker's index
//
// The checker is another team's Apps Script. Its Index is published as CSV,
// and that published CSV is all this script touches: one read-only fetch,
// never a write, never its sheet. Rows are joined to the directory on Folder ID.

const CHECKER_COLUMNS = {
  id:       'Folder ID',
  name:     'Folder name',
  city:     'City',
  size:     'Size (sqm)',
  dealType: 'Deal type',
  building: 'Building / street',
  created:  'Created',
  status:   'Status',
  path:     'Path',
};
const CHECKER_CACHE = 'checker';
const CHECKER_CACHE_SECONDS = 600;
// A cache value is capped at 100 KB. The JSON is made ASCII before it is cut,
// so a chunk of this many characters is this many bytes.
const CACHE_CHUNK_CHARS = 90000;

/**
 * Folder ID -> { name, city, size, dealType, status, path }, or null when the
 * join is switched off or the CSV cannot be read. Cached for ten minutes;
 * `fresh` skips the cache (and refills it).
 */
function checkerIndex_(fresh) {
  var url = textOf_(CONFIG.CHECKER_INDEX_CSV_URL).trim();
  if (!url) return null;

  if (!fresh) {
    var hit = getChunked_(CHECKER_CACHE);
    if (hit) return hit;
  }
  var index = fetchCheckerIndex_(url);
  if (index) putChunked_(CHECKER_CACHE, index, CHECKER_CACHE_SECONDS);
  return index;
}

/** The published CSV, parsed. null on any failure: the join is a bonus, never a reason to fail. */
function fetchCheckerIndex_(url) {
  try {
    var response = UrlFetchApp.fetch(url, { muteHttpExceptions: true, followRedirects: true });
    if (response.getResponseCode() !== 200) return null;
    var rows = Utilities.parseCsv(response.getContentText('UTF-8'));
    if (!rows || rows.length < 1) return null;

    var header = rows[0].map(function (h) { return textOf_(h).replace(/^\uFEFF/, '').trim().toLowerCase(); });
    var col = {};
    Object.keys(CHECKER_COLUMNS).forEach(function (f) { col[f] = header.indexOf(CHECKER_COLUMNS[f].toLowerCase()); });
    // Without Folder ID there is nothing to join on: that is not the Index.
    if (col.id === -1) return null;

    var index = {};
    rows.slice(1).forEach(function (r) {
      var id = textOf_(r[col.id]).trim();
      if (!id) return;
      var entry = {};
      Object.keys(CHECKER_COLUMNS).forEach(function (f) {
        if (f !== 'id') entry[f] = col[f] === -1 ? '' : textOf_(r[col[f]]).trim();
      });
      index[id] = entry;
    });
    return index;
  } catch (e) {
    return null;
  }
}

/**
 * The checker's Created as a yyyy-MM-dd day: "2026-01-05", "2026-01-05 09:30"
 * or "1/5/2026" (month first, as the published sheet shows it). '' otherwise.
 */
function checkerDay_(text) {
  var t = textOf_(text).trim();
  var iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(t);
  if (iso) return iso[1] + '-' + iso[2] + '-' + iso[3];
  var us = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(t);
  if (us) return us[3] + '-' + ('0' + us[1]).slice(-2) + '-' + ('0' + us[2]).slice(-2);
  return '';
}

/** The checker's Status as the app reads it: 'Available', 'Sold', or '' for anything else. */
function availabilityOf_(status) {
  var s = textOf_(status).trim().toLowerCase();
  return s === 'available' ? 'Available' : s === 'sold' ? 'Sold' : '';
}

/** Stores a value too big for one cache entry in several. Best effort: a cache that refuses is skipped. */
function putChunked_(key, value, seconds) {
  try {
    var text = JSON.stringify(value).replace(/[\u0080-\uffff]/g, function (ch) {
      return '\\u' + ('000' + ch.charCodeAt(0).toString(16)).slice(-4);
    });
    var cache = CacheService.getScriptCache();
    var count = Math.max(1, Math.ceil(text.length / CACHE_CHUNK_CHARS));
    for (var i = 0; i < count; i++) {
      cache.put(key + ':' + i, text.slice(i * CACHE_CHUNK_CHARS, (i + 1) * CACHE_CHUNK_CHARS), seconds);
    }
    // Last, so a reader that finds the count finds its chunks.
    cache.put(key + ':n', String(count), seconds);
  } catch (e) { /* not cached; read again next time */ }
}

/** The value putChunked_ stored, or null when any piece of it is gone. */
function getChunked_(key) {
  try {
    var cache = CacheService.getScriptCache();
    var count = Number(cache.get(key + ':n'));
    if (!(count > 0)) return null;
    var text = '';
    for (var i = 0; i < count; i++) {
      var part = cache.get(key + ':' + i);
      if (part === null) return null;
      text += part;
    }
    return JSON.parse(text);
  } catch (e) {
    return null;
  }
}

/**
 * Admin: how the directory and the checker's index disagree. Read fresh, not
 * from the cache, because this is the button somebody presses to find out now.
 */
function indexCheck_() {
  if (!textOf_(CONFIG.CHECKER_INDEX_CSV_URL).trim()) {
    return { ok: false, error: 'checker-off', message: 'The checker\'s index is switched off (CONFIG.CHECKER_INDEX_CSV_URL).' };
  }
  var checker = checkerIndex_(true);
  if (!checker) {
    return { ok: false, error: 'checker-unavailable', message: 'The checker\'s index could not be read. Try again later.' };
  }
  var directory = directoryRows_();
  var ours = {};
  var directoryOnly = [], sold = [];
  directory.forEach(function (r) {
    var id = textOf_(r.id).trim();
    ours[id] = true;
    var c = checker[id];
    if (!c) directoryOnly.push({ id: id, name: r.name });
    else if (availabilityOf_(c.status) === 'Sold') sold.push({ id: id, name: r.name });
  });
  var checkerOnly = Object.keys(checker)
    .filter(function (id) { return !ours[id]; })
    .map(function (id) { return { id: id, name: checker[id].name, path: checker[id].path }; });
  return {
    ok: true,
    checkedAt: now_(),
    directoryCount: directory.length,
    checkerCount: Object.keys(checker).length,
    directoryOnly: directoryOnly,
    checkerOnly: checkerOnly,
    sold: sold,
  };
}

/**
 * One property.
 *
 * The document is re-read live when it can be, so a typo corrected in Drive a
 * moment ago is already gone — the sheet is only as fresh as the last nightly
 * rebuild. The sheet's text is the fallback when there is no document id or the
 * read fails.
 *
 * includeInternal is decided by role, not by the client. An intern gets the
 * internal half of a separated document to read, never an unseparated whole.
 */
function getProperty_(id, includeInternal) {
  // First, and outside the try below: without the one splitter every live
  // re-read would fail and quietly fall back to the sheet's copy.
  requireSeparators_();

  var row = directoryRows_().filter(function (r) { return r.id === id; })[0];
  // Not a listing: one of the virtual office's posts, or nothing (D35), even
  // when a stale Directory row says otherwise (D41); that row's text is kept
  // for when the document can't be read live (D43).
  if (!row) return virtualOfficeProperty_(id, '');
  if (isVirtualOfficeRow_(row, idSet_(virtualOfficeRows_()))) return virtualOfficeProperty_(id, row.postingText);

  // The sheet's copy was already cut by BuildDirectory.gs; it is the fallback.
  var publicText = String(row.postingText || '');
  var internalText = '';
  var separated = row.hasOwner === 'Yes';
  var cutAt = String(row.cutAt || '');
  var live = false;

  if (row.docId) {
    try {
      // The same splitter the directory uses (Separators.gs), never a copy of
      // it. A second, older list here once missed 93% of the library (D13).
      var cut = splitAtSeparator_(readLiveDoc_(row.docId, DOC_MIME));
      publicText = cut.posting;
      internalText = cut.internal;
      separated = cut.found;
      cutAt = cut.cutAt;
      live = true;
    } catch (e) {
      // Fall back to the sheet's copy rather than failing the whole screen.
    }
  }

  var photos = String(row.photoLinks || '')
    .split(/[\n,]/)
    .map(function (u) { return u.trim(); })
    .filter(function (u) { return u; })
    .map(function (u, i) {
      var m = u.match(/[?&]id=([^&]+)/);
      return {
        id: m ? m[1] : String(i),
        name: 'photo ' + (i + 1),
        url: u,
        thumb: m ? 'https://drive.google.com/thumbnail?id=' + m[1] + '&sz=w640' : '',
      };
    });

  var out = {
    id: row.id,
    name: row.name,
    category: row.category,
    listingType: row.listingType,
    subCategory: row.subCategory,
    folder: row.folder,
    issues: row.issues,
    live: live,
    photos: photos,
  };
  withText_(out, { publicText: publicText, internalText: internalText, separated: separated, cutAt: cutAt, hasDoc: !!row.docId }, includeInternal);
  // The same join as the list's, so the screen can rely on the detail alone.
  joinChecker_(out, checkerIndex_(false), row.id);
  // v19: when anyone last posted it, for the "Posted recently" warning.
  var last = latestPost_(row.id, row.name);
  if (last) out.lastPosted = { date: last.day, by: last.postedBy };
  return out;
}

/**
 * Puts a property's text on its reply `out`, from `t` { publicText,
 * internalText, separated, cutAt, hasDoc }, as an intern or an admin may see it.
 */
function withText_(out, t, includeInternal) {
  // Nobody has separated this document, so none of it is confirmed safe. Since
  // v7 an intern is sent it anyway, with a warning, because the owner wants
  // these listings posted (D15): the lines that may hold the owner's or the
  // broker's details are flagged, and the app marks them and leaves them out of
  // what Copy copies. A folder with no document, or a document with no text,
  // has nothing to show, and stays withheld as before (D13).
  var unseparated = !t.separated && t.hasDoc && t.publicText.trim() !== '';
  var withheld = !t.separated && !includeInternal && !unseparated;
  out.publicText = withheld ? '' : t.publicText;
  out.hasInternal = t.separated;
  // True when the text was withheld (no document, or nothing in it), so the
  // screen can say why it is empty rather than look broken.
  out.withheld = withheld;
  // A heading's label quotes the heading ("heading: Commission: 3%"), which
  // is the internal section's first line. An intern is told the kind only.
  out.cutAt = includeInternal ? t.cutAt : t.cutAt.split(':')[0];
  // Since v9 an intern is sent a separated document's internal section too, to
  // read behind a toggle. The app never copies it and never saves it (D1).
  if (includeInternal || t.separated) out.internalText = t.internalText;
  // An Admin's reply is as it was: the whole document, to fix it.
  if (!includeInternal && unseparated) {
    out.unseparated = true;
    out.flaggedLines = flaggedLines_(t.publicText);
  }
}

/** Separators.gs must be in this project: it is where the postable text ends (D13). */
function requireSeparators_() {
  if (typeof splitAtSeparator_ !== 'function') {
    throw new Error('Separators.gs is missing from this Apps Script project. It decides where a ' +
                    'listing\'s postable text ends: add it beside Code.gs and deploy again.');
  }
}

function readLiveDoc_(fileId, mimeType) {
  if (mimeType === DOC_MIME) return liveDocText_(DocumentApp.openById(fileId));
  if (mimeType === 'text/plain') return DriveApp.getFileById(fileId).getBlob().getDataAsString('UTF-8');
  return liveDocText_(DocumentApp.openById(fileId));
}

/**
 * getBody().getText() drops bullet glyphs and runs table cells together, which
 * ruins a feature list, so walk the body instead.
 */
function liveDocText_(doc) {
  var body = doc.getBody(), counters = {}, out = [];
  for (var i = 0; i < body.getNumChildren(); i++) out.push(elementText_(body.getChild(i), counters));
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

function elementText_(el, counters) {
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

// ---------------------------------------------------------------- posting
//
// Saved under a lock, so two saves of one post can't both get through.

function logPost_(req, me) {
  requireAll_(req, ['property', 'propertyId', 'fbAccount']);

  // Every post is logged with its link, so the tracker can always be checked
  // against Facebook. Pending means posted in a group, awaiting its admin.
  var link = textOf_(req.postLink).trim();
  var problem = postLinkProblem_(link);
  if (problem) return problem;
  var status = textOf_(req.status);
  if (status !== 'Posted' && status !== 'Pending') {
    return { ok: false, error: 'bad-status', message: 'Say whether the post is Posted or Pending.' };
  }

  // Who the row is credited to comes from the key, not from the request, so an
  // intern cannot log a post against somebody else's name. An admin may log on
  // someone's behalf, but only for a person who is on the Team tab and active,
  // and only from one of that person's own accounts.
  var poster = me;
  if (me.role !== 'Intern' && textOf_(req.postedBy).trim()) {
    poster = activePerson_(req.postedBy);
    if (!poster) {
      return { ok: false, error: 'unknown-person',
               message: 'There is nobody active called ' + textOf_(req.postedBy).trim() + ' on the team.' };
    }
  }
  var postedBy = poster.name;

  if (poster.fbAccounts.length && poster.fbAccounts.indexOf(req.fbAccount) === -1) {
    var who = poster === me ? 'You are' : poster.name + ' is';
    return { ok: false, error: 'forbidden', message: who + ' not assigned to ' + req.fbAccount + '.' };
  }

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return { ok: false, error: 'busy', message: 'Someone else is saving. Try again.' };
  try {
    // A post's link is its own: the same link again is the same Facebook post.
    // A retry from the app's outbox (v12) whose first try was saved, but whose
    // answer was lost, gets that row back instead of a second one.
    var earlier = postWithLink_(link);
    if (earlier && earlier.postedBy === postedBy) {
      return { ok: true, repeat: true, status: postStatus_(earlier.status), date: sheetDay_(earlier.date),
               time: sheetTime_(earlier.time), type: earlier.type, postedBy: earlier.postedBy };
    }
    // Someone else's post, logged again under another name (v14).
    if (earlier) return linkTaken_(earlier);

    // A retry says when it was logged (v12). The cooldown no longer refuses a
    // post (v19): a listing may need advertising again at once, so the app
    // shows it as posted recently and the post is saved like any other.
    var when = loggedAt_(req.loggedAt, new Date());

    // The date as ISO text, which the app reads; the time as the interns'
    // own sheet writes it, "10:23 AM", on Manila's clock.
    var date = Utilities.formatDate(when, CONFIG.TZ, 'yyyy-MM-dd');
    var time = Utilities.formatDate(when, CONFIG.TZ, 'HH:mm');
    // The listing's category from the Directory; what the app sent only when
    // the Directory has no row for it.
    var type = propertyTypeOf_(req.propertyId, req.type);

    var group = postGroup_(link);
    if (group) ensurePostColumn_('fbGroup');
    appendRow_(CONFIG.POSTS_TAB, POST_FIELDS, {
      date:       date,
      type:       type,
      title:      req.property,
      fbAccount:  req.fbAccount,
      postLink:   link,
      time:       clockTime_(time),
      status:     status,
      postedBy:   postedBy,
      propertyId: req.propertyId,
      fbGroup:    group,
    });
    // The item of the queue its day falls in, else the lowest open one.
    setAssignmentStatus_(req.propertyId, req.property, postedBy, status, date);
    // The row as written. The app shows these, never its own clock or user.
    // The time goes back as HH:mm, the app's format.
    return { ok: true, status: status, date: date, time: time, type: type, postedBy: postedBy };
  } finally {
    lock.releaseLock();
  }
}

/** The Posts row whose link is exactly `link`, or null. */
function postWithLink_(link) {
  var want = textOf_(link).trim();
  if (!want) return null;
  var key = postKey_(want);
  return readRows_(CONFIG.POSTS_TAB, POST_FIELDS).filter(function (p) {
    var theirs = textOf_(p.postLink).trim();
    return theirs === want || (key !== null && postKey_(theirs) === key);
  })[0] || null;
}

// How far back a retried post may be dated: an outbox kept over a weekend.
const LOGGED_AT_MAX_AGE_MS = 4 * 24 * 60 * 60 * 1000;

/**
 * When a post was logged: `sent` (ISO, from the app's outbox) when it is a
 * real moment within the last few days and not in the future, else `now`.
 */
function loggedAt_(sent, now) {
  var text = textOf_(sent).trim();
  // ISO with its zone only, as the app sends it: anything else would be read in the script's zone.
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/.test(text)) return now;
  var at = new Date(text);
  var ms = at.getTime();
  if (isNaN(ms) || ms > now.getTime() || now.getTime() - ms > LOGGED_AT_MAX_AGE_MS) return now;
  return at;
}

/**
 * The property's latest Posted or Pending row by day, as { day, postedBy }, or
 * null when it has none: by folder id when both have one, else by name; a date
 * that can't be read is skipped; the first row of a day wins. Since v19 the
 * listing's detail carries it, so every agent sees a recent post, not only
 * the one who made it (the posts reply holds an intern's own rows only).
 */
function latestPost_(propertyId, propertyName) {
  var key = normalizeName_(propertyName);
  var latest = null;
  readRows_(CONFIG.POSTS_TAB, POST_FIELDS).forEach(function (p) {
    if (!sameProperty_(p.propertyId, p.title, propertyId, key)) return;
    var status = textOf_(p.status).trim();
    if (status !== 'Posted' && status !== 'Pending') return;
    var day = sheetDay_(p.date);
    if (day && (!latest || day > latest.day)) latest = { day: day, postedBy: textOf_(p.postedBy).trim() };
  });
  return latest;
}

// A Facebook post's address (v14): https, on one of Facebook's own hosts, and
// one post's: a group post, a page's or person's post, permalink.php or
// story.php with story_fbid, /share/p/, a photo with fbid, a Marketplace item.
// A profile, a group's front page or the home page is not a post. The app
// applies the same rule before it asks (src/core/links.ts, postKeyOf).
const FACEBOOK_HOSTS = ['facebook.com', 'www.facebook.com', 'm.facebook.com', 'web.facebook.com', 'fb.com'];
const FACEBOOK_LINK = /^https:\/\/([^\/?#\s]+)(\/[^?#\s]*)?(\?[^#\s]*)?(#\S*)?$/i;
const FACEBOOK_ID = /^[A-Za-z0-9_.-]+$/;

/**
 * The post a link is to, the same for every copy of that link (m. or web.,
 * a tracking query, a trailing slash, letter case, /permalink/ or /posts/):
 * "groups/apg/posts/123". Null when it isn't a Facebook post's link.
 */
function postKey_(value) {
  var m = FACEBOOK_LINK.exec(textOf_(value).trim());
  if (!m || FACEBOOK_HOSTS.indexOf(m[1].toLowerCase()) === -1) return null;
  var parts = (m[2] || '').split('/').filter(String).map(function (x) { return x.toLowerCase(); });
  var query = {};
  (m[3] || '').replace(/^\?/, '').split('&').forEach(function (pair) {
    if (!pair) return;
    var at = pair.indexOf('=');
    var name = (at === -1 ? pair : pair.slice(0, at)).toLowerCase();
    if (!(name in query)) query[name] = at === -1 ? '' : pair.slice(at + 1);
  });
  function id(v) { return (v !== undefined && FACEBOOK_ID.test(v)) ? v.toLowerCase() : null; }
  var a = parts[0], b = parts[1], c = parts[2], d = parts[3];

  if (a === 'groups' && (c === 'posts' || c === 'permalink')) {
    return id(b) && id(d) ? 'groups/' + id(b) + '/posts/' + id(d) : null;
  }
  if (a === 'share' && b === 'p') return id(c) ? 'share/p/' + id(c) : null;
  if (a === 'marketplace' && b === 'item') return id(c) ? 'marketplace/' + id(c) : null;
  if (parts.length === 1 && (a === 'permalink.php' || a === 'story.php')) {
    return id(query.story_fbid) ? 'story/' + id(query.story_fbid) : null;
  }
  if (parts.length <= 2 && (a === 'photo.php' || a === 'photo') && (b === undefined || b === '')) {
    return id(query.fbid) ? 'photo/' + id(query.fbid) : null;
  }
  if (a !== undefined && a !== 'groups' && b === 'posts') {
    return id(a) && id(c) ? id(a) + '/posts/' + id(c) : null;
  }
  return null;
}

/** A refusal for a post link that is missing, not Facebook's, or not a post's, else null. */
function postLinkProblem_(value) {
  var text = textOf_(value).trim();
  if (!text) return { ok: false, error: 'link-required', message: 'Paste the post\'s link.' };
  var m = FACEBOOK_LINK.exec(text);
  if (!m || FACEBOOK_HOSTS.indexOf(m[1].toLowerCase()) === -1) {
    return { ok: false, error: 'bad-link', message: 'That isn\'t a Facebook link.' };
  }
  if (!postKey_(text)) {
    return { ok: false, error: 'not-a-post',
             message: 'That\'s a Facebook link, but not a post\'s. Open the post (click its date) and copy that address.' };
  }
  return null;
}

/** The refusal for a post already logged by someone else (v14): one post, one person. */
function linkTaken_(earlier) {
  var day = sheetDay_(earlier.date);
  return { ok: false, error: 'link-taken',
           message: 'That post is already logged, by ' + earlier.postedBy + (day ? ' on ' + fullDate_(dayNumber_(day)) : '') + '.' };
}

/**
 * Where a post went, read from its link (v17): the group's name as the link
 * has it ("apgmain", or the group's number), "Marketplace", or '' when the
 * link doesn't say (a page's or person's post, a share link, a photo).
 */
function postGroup_(value) {
  var key = postKey_(value);
  if (!key) return '';
  var parts = key.split('/');
  if (parts[0] === 'groups') return parts[1];
  if (parts[0] === 'marketplace') return 'Marketplace';
  return '';
}

/** Writes the post's group in row `row` of the Posts tab, adding the column first when it has none. Holds no lock: the caller does. */
function setPostGroup_(sh, row, link) {
  var group = postGroup_(link);
  if (!group) return;
  ensurePostColumn_('fbGroup');
  var col = columnsOf_(sh, POST_FIELDS);
  setText_(sh.getRange(row, col.fbGroup + 1), group);
}

/**
 * Turn a Pending row into Posted once the live link exists. Of the listing's
 * Pending rows the caller may complete, the one that already has this link
 * (Approved sends the link the post was logged with), else the newest (an
 * old row logged without one). An intern completes only their own; an admin
 * anyone's (bug 5). Since D31 an admin works a queue too, so the app sends
 * whose post it is (postedBy) and an admin completes only that person's;
 * without it (an older app), anyone's, by the same rule.
 */
function addLink_(req, me) {
  requireAll_(req, ['postLink']);
  if (!req.propertyId && !req.property) throw new Error('missing: property');
  var problem = postLinkProblem_(req.postLink);
  if (problem) return problem;
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return { ok: false, error: 'busy' };
  try {
    // The link already on the tracker (v14): fine only on the row it completes.
    var earlier = postWithLink_(req.postLink);
    var sh = sheetFor_(CONFIG.POSTS_TAB, POST_FIELDS);
    var values = sh.getDataRange().getValues();
    var col = columnsIn_(values[0], POST_FIELDS, sh.getName());
    var tz = zoneOf_(sh);

    // By folder id when both the row and the request have one, otherwise by
    // name: rows logged before the PropertyId column was added have no id.
    var name = req.property || nameOf_(req.propertyId);
    var id = req.propertyId || idOf_(name);
    var key = normalizeName_(name) || null;   // a blank name finds no row by name
    var owner = me.role === 'Intern' ? '' : textOf_(req.postedBy).trim();   // D31: whose post an admin means
    var link = String(req.postLink).trim();
    var linkKey = postKey_(link);

    var found = -1;
    var matched = false;   // found already has the link
    for (var r = values.length - 1; r >= 1; r--) {
      var p = fieldsOf_(values[r], POST_FIELDS, col, tz);
      if (!sameProperty_(p.propertyId, p.title, id, key)) continue;
      if (postStatus_(p.status) !== 'Pending') continue;
      if (me.role === 'Intern' && p.postedBy !== me.name) continue;  // not yours
      if (owner && textOf_(p.postedBy).trim() !== owner) continue;    // not the post asked for
      if (found === -1) found = r;                                    // the newest
      var theirs = textOf_(p.postLink).trim();
      if (theirs && (theirs === link || (linkKey !== null && postKey_(theirs) === linkKey))) {
        found = r;                                                    // this very post (Approved)
        matched = true;
        break;
      }
    }
    if (found === -1) return { ok: false, error: 'notfound', message: 'No pending post for that property.' };

    var post = fieldsOf_(values[found], POST_FIELDS, col, tz);
    // A link on any other row is never copied, the caller's own included: a
    // second Approved, after the first was saved but its answer lost, must not
    // put this post's link on another of their posts.
    if (earlier && (!matched || earlier.postedBy !== post.postedBy || !sameProperty_(earlier.propertyId, earlier.title, id, key))) {
      return linkTaken_(earlier);
    }
    setText_(sh.getRange(found + 1, col.status + 1), 'Posted');
    setText_(sh.getRange(found + 1, col.postLink + 1), link);
    setPostGroup_(sh, found + 1, req.postLink);
    // As logPost_ does, by the row's Date: the item of the queue it falls in, else the lowest open one.
    setAssignmentStatus_(id, name, post.postedBy, 'Posted', post.date);
    return { ok: true, row: found + 1 };
  } finally {
    lock.releaseLock();
  }
}

// ---------------------------------------------------------------- spot checks (v16)
//
// Nothing confirms a logged post is on Facebook, about the right listing, or
// still up, and Facebook can't be read by a script. So each week an admin
// opens a few of each agent's posts (the app picks them) and says what they
// found. The results are kept on the admin sheet's own Spot checks tab, one
// row per post; the tracker itself is not changed. Admins only: PERMISSIONS
// gives an intern neither action.

const SPOT_TAB = 'Spot checks';
const SPOT_HEADERS = ['Post', 'Link', 'Agent', 'Posted', 'Property', 'Property ID', 'Result', 'Checked by', 'Checked at'];
const SPOT_RESULTS = ['Verified', 'Not found', 'Wrong listing'];

/** Every spot check, oldest first: { postKey, link, agent, posted, property, propertyId, result, checkedBy, checkedAt }. */
function spotChecks_() {
  var sh = plainTab_(SPOT_TAB, SPOT_HEADERS);
  if (sh.getLastRow() < 2) return [];
  var values = sh.getDataRange().getValues();
  var head = values[0].map(function (h) { return textOf_(h).trim(); });
  var tz = zoneOf_(sh);
  function at(r, h) { var i = head.indexOf(h); return i === -1 ? '' : cellText_(r[i], tz, h === 'Posted' ? 'date' : ''); }
  return values.slice(1).filter(function (r) { return r.join(''); }).map(function (r) {
    return {
      postKey: at(r, 'Post'), link: at(r, 'Link'), agent: at(r, 'Agent'), posted: at(r, 'Posted'),
      property: at(r, 'Property'), propertyId: at(r, 'Property ID'), result: at(r, 'Result'),
      checkedBy: at(r, 'Checked by'), checkedAt: at(r, 'Checked at'),
    };
  });
}

/**
 * saveSpotCheck { postLink, result }: what an admin found on opening a post,
 * Verified, Not found or Wrong listing. The post must be on the tracker; its
 * agent, day and listing are taken from there. Checking a post again replaces
 * its result. Replies { check }.
 */
function saveSpotCheck_(req, me) {
  requireAll_(req, ['postLink', 'result']);
  var result = textOf_(req.result).trim();
  if (SPOT_RESULTS.indexOf(result) === -1) {
    return { ok: false, error: 'bad-result', message: 'A spot check is Verified, Not found or Wrong listing.' };
  }
  var key = postKey_(req.postLink);
  if (!key) return postLinkProblem_(req.postLink);
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return { ok: false, error: 'busy' };
  try {
    var post = postWithLink_(req.postLink);
    if (!post) return { ok: false, error: 'notfound', message: 'That post isn\'t on the tracker any more. Refresh.' };
    var day = sheetDay_(post.date);
    var check = {
      postKey: key, link: textOf_(post.postLink).trim(), agent: post.postedBy, posted: day || textOf_(post.date),
      property: post.title, propertyId: post.propertyId, result: result, checkedBy: me.name, checkedAt: now_(),
    };
    var row = [check.postKey, check.link, check.agent, check.posted, check.property, check.propertyId,
               check.result, check.checkedBy, check.checkedAt];

    var sh = plainTab_(SPOT_TAB, SPOT_HEADERS);
    var values = sh.getDataRange().getValues();
    var keyCol = values[0].map(function (h) { return textOf_(h).trim(); }).indexOf('Post');
    for (var r = 1; r < values.length; r++) {
      if (keyCol !== -1 && textOf_(values[r][keyCol]).trim().toLowerCase() === key) {
        var range = sh.getRange(r + 1, 1, 1, row.length);
        range.setNumberFormat('@');
        range.setValues([row]);
        return { ok: true, check: check };
      }
    }
    appendText_(sh, row, row.map(function (_, i) { return i; }));
    return { ok: true, check: check };
  } finally {
    lock.releaseLock();
  }
}

// ---------------------------------------------------------------- highlighted listings (v19)
//
// A listing an admin or owner wants advertised now: every agent sees it at the
// top of My queue, with the admin's note, and Fill queues gives it out first.
// It stays highlighted until an admin takes it off. Kept on the admin sheet's
// own Highlights tab, one row per listing. Everyone may read the list;
// PERMISSIONS gives an intern only highlights, not setHighlight.

const HIGHLIGHT_TAB = 'Highlights';
const HIGHLIGHT_HEADERS = ['Property ID', 'Property', 'Note', 'Highlighted by', 'Highlighted at'];
const HIGHLIGHT_NOTE_MAX = 280;

/** Every highlighted listing, newest first: { propertyId, property, note, by, at }. */
function highlights_() {
  var sh = plainTab_(HIGHLIGHT_TAB, HIGHLIGHT_HEADERS);
  if (sh.getLastRow() < 2) return [];
  var values = sh.getDataRange().getValues();
  var head = values[0].map(function (h) { return textOf_(h).trim(); });
  function at(r, h) { var i = head.indexOf(h); return i === -1 ? '' : textOf_(r[i]).trim(); }
  return values.slice(1)
    .map(function (r) {
      return { propertyId: at(r, 'Property ID'), property: at(r, 'Property'), note: at(r, 'Note'),
               by: at(r, 'Highlighted by'), at: at(r, 'Highlighted at') };
    })
    .filter(function (h) { return h.propertyId; })
    .reverse();
}

/**
 * setHighlight { propertyId, property, on, note? }: Admin only. on true adds the
 * listing, or changes its note; on false takes it off. Replies { highlights }.
 */
function setHighlight_(req, me) {
  requireAll_(req, ['propertyId']);
  var id = textOf_(req.propertyId).trim();
  var on = truthy_(req.on) || req.on === undefined;
  var note = textOf_(req.note).trim().replace(/\s+/g, ' ');
  if (note.length > HIGHLIGHT_NOTE_MAX) {
    return { ok: false, error: 'too-long', message: 'Keep the note under ' + HIGHLIGHT_NOTE_MAX + ' characters.' };
  }
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return { ok: false, error: 'busy', message: 'Someone else is saving. Try again.' };
  try {
    var sh = plainTab_(HIGHLIGHT_TAB, HIGHLIGHT_HEADERS);
    var values = sh.getDataRange().getValues();
    var idCol = values[0].map(function (h) { return textOf_(h).trim(); }).indexOf('Property ID');
    var found = -1;
    for (var r = 1; r < values.length; r++) {
      if (idCol !== -1 && textOf_(values[r][idCol]).trim() === id) { found = r; break; }
    }
    if (!on) {
      if (found !== -1) sh.deleteRow(found + 1);
      return { ok: true, highlights: highlights_() };
    }
    var name = textOf_(req.property).trim() || id;
    var row = [id, name, note, me.name, now_()];
    if (found !== -1) {
      var range = sh.getRange(found + 1, 1, 1, row.length);
      range.setNumberFormat('@');
      range.setValues([row]);
    } else {
      appendText_(sh, row, row.map(function (_, i) { return i; }));
    }
    return { ok: true, highlights: highlights_() };
  } finally {
    lock.releaseLock();
  }
}

// ---------------------------------------------------------------- refused posts (v18)
//
// A post the app kept on its PC (the outbox) and sent again later, inside the
// cooldown, was refused and written on the admin sheet's own Refused posts
// tab, so an admin could decide what to do on Facebook. Since v19 the cooldown
// refuses nothing, so no new rows are written; the ones before stay, to be
// handled. Admins only: PERMISSIONS gives an intern neither action.

const REFUSED_TAB = 'Refused posts';
const REFUSED_HEADERS = ['Post', 'Link', 'Agent', 'Logged at', 'Property', 'Property ID', 'FB account',
                         'Last posted', 'Last posted by', 'Next allowed', 'Handled by', 'Handled at'];

/** Every refused post, oldest first: { postKey, link, agent, loggedAt, property, propertyId, fbAccount, lastPosted, lastPostedBy, nextAllowed, handledBy, handledAt }. */
function refusedPosts_() {
  var sh = plainTab_(REFUSED_TAB, REFUSED_HEADERS);
  if (sh.getLastRow() < 2) return [];
  var values = sh.getDataRange().getValues();
  var head = values[0].map(function (h) { return textOf_(h).trim(); });
  var tz = zoneOf_(sh);
  function at(r, h) {
    var i = head.indexOf(h);
    return i === -1 ? '' : cellText_(r[i], tz, h === 'Last posted' || h === 'Next allowed' ? 'date' : '');
  }
  return values.slice(1).filter(function (r) { return r.join(''); }).map(function (r) {
    return {
      postKey: at(r, 'Post'), link: at(r, 'Link'), agent: at(r, 'Agent'), loggedAt: at(r, 'Logged at'),
      property: at(r, 'Property'), propertyId: at(r, 'Property ID'), fbAccount: at(r, 'FB account'),
      lastPosted: at(r, 'Last posted'), lastPostedBy: at(r, 'Last posted by'), nextAllowed: at(r, 'Next allowed'),
      handledBy: at(r, 'Handled by'), handledAt: at(r, 'Handled at'),
    };
  });
}

/**
 * handleRefused { postLink }: an admin has dealt with a refused post on
 * Facebook. Writes who and when on its row; the tracker is not changed.
 * Replies { refused } with the row as it now is.
 */
function handleRefused_(req, me) {
  requireAll_(req, ['postLink']);
  var key = postKey_(req.postLink);
  if (!key) return postLinkProblem_(req.postLink);
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return { ok: false, error: 'busy' };
  try {
    var sh = plainTab_(REFUSED_TAB, REFUSED_HEADERS);
    var values = sh.getDataRange().getValues();
    var head = values[0].map(function (h) { return textOf_(h).trim(); });
    var keyCol = head.indexOf('Post'), byCol = head.indexOf('Handled by'), atCol = head.indexOf('Handled at');
    if (keyCol === -1 || byCol === -1 || atCol === -1) {
      return { ok: false, error: 'notfound', message: 'The Refused posts tab is missing a column. Check its headers.' };
    }
    for (var r = 1; r < values.length; r++) {
      if (textOf_(values[r][keyCol]).trim().toLowerCase() !== key) continue;
      setText_(sh.getRange(r + 1, byCol + 1), me.name);
      setText_(sh.getRange(r + 1, atCol + 1), now_());
      var item = refusedPosts_().filter(function (p) { return p.postKey.toLowerCase() === key; })[0];
      return { ok: true, refused: item };
    }
    return { ok: false, error: 'notfound', message: 'That refused post isn\'t on the list any more. Refresh.' };
  } finally {
    lock.releaseLock();
  }
}

// ---------------------------------------------------------------- which property a row is
//
// The app decides these the same way (cooldown.ts, matcher.ts, tracker.ts),
// and the tests in src/server-tests hold the two to agreeing.

const NAME_ABBREVIATIONS = { blk: 'block', lt: 'lot', ph: 'phase', bldg: 'building' };

/**
 * Whether a tracker row is about the property: by folder id when both have
 * one, so a renamed folder keeps its history; otherwise by name. `key` is the
 * property's name already normalised.
 */
function sameProperty_(rowId, rowTitle, id, key) {
  var a = textOf_(rowId).trim();
  var b = textOf_(id).trim();
  if (a && b) return a === b;
  return normalizeName_(rowTitle) === key;
}

/**
 * "Sunrise Homes Blk. 3, Lt 9" -> "sunrise homes block 3 lot 9": case, accents,
 * punctuation and "&" do not matter, and the usual abbreviations are spelled
 * out. matcher.ts's normalize, character for character.
 */
function normalizeName_(name) {
  var text = textOf_(name).toLowerCase()
    .normalize('NFD').replace(/(?=[\0-\u{FFFF}])\p{Mn}/gu, '').normalize('NFC')
    .split('&').join(' and ')
    .replace(/['\u{2019}]/gu, '');
  return text
    .replace(/[^\p{L}\p{Nd}]|[\u{10000}-\u{10FFFF}]/gu, ' ')
    .split(' ')
    .filter(function (token) { return token !== ''; })
    .map(function (token) {
      return Object.prototype.hasOwnProperty.call(NAME_ABBREVIATIONS, token) ? NAME_ABBREVIATIONS[token] : token;
    })
    .join(' ');
}

// ---------------------------------------------------------------- the tracker's times
//
// The interns' sheet writes "10:23 AM". The app reads and shows HH:mm
// (tracker.ts readSheetTime), so the posts action gives every time back as
// HH:mm, whichever way the cell was written.

const TRACKER_CLOCK = /^(\d{1,2}):(\d{2})(?::\d{2}(?:\.\d+)?)?(?:\s*([ap])\.?\s*m\.?)?$/i;

/** "14:30" -> "2:30 PM", "00:15" -> "12:15 AM". */
function clockTime_(hhmm) {
  var h = +hhmm.slice(0, 2), m = hhmm.slice(3, 5);
  return (h % 12 === 0 ? 12 : h % 12) + ':' + m + (h < 12 ? ' AM' : ' PM');
}

/** "2:30 PM", "2:30pm", "14:30", "9:05" -> HH:mm. Anything else is returned as it was. */
function sheetTime_(text) {
  var m = TRACKER_CLOCK.exec(textOf_(text).trim());
  if (!m) return text;
  var h = +m[1], min = +m[2], half = m[3] ? m[3].toLowerCase() : '';
  if (min > 59) return text;
  if (half) {
    if (h < 1 || h > 12) return text;
    h = (h % 12) + (half === 'p' ? 12 : 0);
  } else if (h > 23) {
    return text;
  }
  return pad2_(h) + ':' + pad2_(min);
}

// ---------------------------------------------------------------- the queue's words
//
// A queue item not posted yet is "Not Shared", the word the interns' own
// sheet uses. Rows written before that say "To post": the same thing.

const NOT_SHARED = 'Not Shared';

/** A queue status as written: Posted, Pending, or else Not Shared ("To post" included). */
function queueStatus_(value) {
  var s = textOf_(value).trim().toLowerCase();
  if (s === 'posted') return 'Posted';
  if (s === 'pending') return 'Pending';
  return NOT_SHARED;
}

/** A Posts row's status as the app reads it (tracker.ts): Pending, or else Posted. */
function postStatus_(value) {
  return textOf_(value).trim().toLowerCase() === 'pending' ? 'Pending' : 'Posted';
}

// ---------------------------------------------------------------- the tracker's dates
//
// Read as the app reads them (tracker.ts readSheetDate): yyyy-MM-dd, an ISO
// timestamp, or M/d/yyyy, which is what a date typed into a plain-text cell
// stays as. Days are counted as whole calendar days, by Date.UTC, so no clock
// but Manila's is involved.

const TRACKER_DAY      = /^(\d{4})-(\d{2})-(\d{2})$/;
const TRACKER_STAMP    = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?\s*(Z|[+-]\d{2}:?\d{2})?$/i;
const TRACKER_US_DAY   = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:[\sT,].*)?$/;
const TRACKER_WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const TRACKER_MONTHS   = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAY_MS = 86400000;

/** A tracker date as yyyy-MM-dd, or '' when it is not one. */
function sheetDay_(value) {
  var text = textOf_(value).trim();

  var m = TRACKER_DAY.exec(text);
  if (m) return calendarDay_(+m[1], +m[2], +m[3]);

  m = TRACKER_STAMP.exec(text);
  if (m) {
    var y = +m[1], mo = +m[2], d = +m[3], h = +m[4], mi = +m[5], s = +(m[6] || 0);
    if (!calendarDay_(y, mo, d) || h > 23 || mi > 59 || s > 59) return '';
    if (!m[7]) return calendarDay_(y, mo, d);   // no zone: the clock as written
    var offset = 0;
    if (m[7].toUpperCase() !== 'Z') {
      var digits = m[7].replace(':', '');
      offset = (digits.charAt(0) === '-' ? -1 : 1) * (Number(digits.slice(1, 3)) * 60 + Number(digits.slice(3, 5)));
    }
    var instant = new Date(Date.UTC(y, mo - 1, d, h, mi, s) - offset * 60000);
    return Utilities.formatDate(instant, CONFIG.TZ, 'yyyy-MM-dd');
  }

  m = TRACKER_US_DAY.exec(text);
  if (m) return calendarDay_(+m[3], +m[1], +m[2]);
  return '';
}

/** yyyy-MM-dd for a real calendar day, '' for 2026-02-30 and friends. */
function calendarDay_(year, month, day) {
  if (year < 1000 || month < 1 || month > 12 || day < 1 || day > 31) return '';
  var d = new Date(Date.UTC(year, month - 1, day));
  if (d.getUTCFullYear() !== year || d.getUTCMonth() !== month - 1 || d.getUTCDate() !== day) return '';
  return year + '-' + pad2_(month) + '-' + pad2_(day);
}

/** Whole days since 1970 for a yyyy-MM-dd. */
function dayNumber_(iso) {
  return Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) / DAY_MS;
}

function isoDay_(day) { return new Date(day * DAY_MS).toISOString().slice(0, 10); }

/** "9 Mar" */
function dayMonth_(day) {
  var d = new Date(day * DAY_MS);
  return d.getUTCDate() + ' ' + TRACKER_MONTHS[d.getUTCMonth()];
}

/** "Mon 9 Mar 2026" */
function fullDate_(day) {
  var d = new Date(day * DAY_MS);
  return TRACKER_WEEKDAYS[d.getUTCDay()] + ' ' + d.getUTCDate() + ' ' + TRACKER_MONTHS[d.getUTCMonth()] + ' ' +
         d.getUTCFullYear();
}

function days_(n) { return n === 1 ? '1 day' : n + ' days'; }
function ago_(n) { return n === 0 ? 'today' : days_(n) + ' ago'; }
function pad2_(n) { return n < 10 ? '0' + n : String(n); }

// ---------------------------------------------------------------- the work week (v6)
//
// Queues are weekly: Monday to Friday, and Friday is the deadline. A week is
// named by its Monday, yyyy-MM-dd on Manila's calendar (the "week key"), and
// an Assignments row's Date holds it. Saturday and Sunday belong to the NEXT
// week: the reset happens after Friday. The app's src/core/week.ts is the
// same rule.

/** The week key of a yyyy-MM-dd day: Mon–Fri give that Monday, Sat and Sun the next. '' for anything else. */
function weekOf_(iso) {
  var text = textOf_(iso).trim();
  if (!TRACKER_DAY.test(text) || !calendarDay_(+text.slice(0, 4), +text.slice(5, 7), +text.slice(8, 10))) return '';
  var day = dayNumber_(text);
  var weekday = new Date(day * DAY_MS).getUTCDay();   // 0 Sun … 6 Sat
  if (weekday === 0) return isoDay_(day + 1);
  if (weekday === 6) return isoDay_(day + 2);
  return isoDay_(day - (weekday - 1));
}

/** True for a real yyyy-MM-dd day that is a Monday. */
function isMonday_(iso) {
  var text = textOf_(iso).trim();
  return text !== '' && weekOf_(text) === text;   // a weekend maps to a later day, never itself
}

/** Manila's date now, yyyy-MM-dd: the server's "today" for the held rule. */
function today_() {
  return Utilities.formatDate(new Date(), CONFIG.TZ, 'yyyy-MM-dd');
}

/** True once `today` is past the week's Friday: its open rows are Missed and hold nothing. */
function isWeekOver_(week, today) {
  return dayNumber_(today) > dayNumber_(week) + 4;
}

/** "2–6 Nov", or "30 Oct – 3 Nov" across months, for a week key. */
function weekLabel_(week) {
  var mon = new Date(dayNumber_(week) * DAY_MS);
  var fri = new Date((dayNumber_(week) + 4) * DAY_MS);
  if (mon.getUTCMonth() === fri.getUTCMonth()) {
    return mon.getUTCDate() + '\u2013' + fri.getUTCDate() + ' ' + TRACKER_MONTHS[fri.getUTCMonth()];
  }
  return mon.getUTCDate() + ' ' + TRACKER_MONTHS[mon.getUTCMonth()] + ' \u2013 ' +
         fri.getUTCDate() + ' ' + TRACKER_MONTHS[fri.getUTCMonth()];
}

/**
 * The week a saveQueue(s) request names: `week`, which must be a Monday, else
 * `date`, any day, read as its week (an app written for daily queues).
 * Returns { week } or a refusal.
 */
function requestWeek_(req) {
  var week = textOf_(req.week).trim();
  if (week) {
    if (!isMonday_(week)) {
      return { refusal: { ok: false, error: 'bad-week', message: 'The week must be a Monday written yyyy-MM-dd, not "' + week + '".' } };
    }
    return { week: week };
  }
  var date = textOf_(req.date).trim();
  if (!date) return { refusal: { ok: false, error: 'missing: week' } };
  var fromDate = weekOf_(date);
  if (!fromDate) return { refusal: { ok: false, error: 'bad-date', message: 'The date must be a day written yyyy-MM-dd.' } };
  return { week: fromDate };
}

/**
 * Assignments rows as the reply gives them: each with its `week` (the week of
 * its Date, which names its queue) and its `due` as a day ('' when it has
 * none), the Date kept as written.
 */
function withWeeks_(rows) {
  return rows.map(function (a) {
    return Object.assign({}, a, { week: weekOf_(sheetDay_(a.date)), due: sheetDay_(a.due) });
  });
}

// ---------------------------------------------------------------- queue periods (v14)
//
// A queue runs on working days, Monday to Friday, from its start for 1, 2 or
// 3 weeks of them (5, 10 or 15 working days, the start counted): saved on a
// Friday for 2 weeks, it is due the Thursday after next. Its rows hold the
// start in Date and the deadline in Due, and it is named by the week its
// start is in (weekOf_ the Date), so a person has one queue per week. One
// queue at a time: a person's queues never share a working day. A row with no
// Due is a one-week queue: its week, due Friday. src/core/queues.ts is the
// same rule.

/** Monday to Friday, for a day number. */
function isWorkdayNumber_(day) {
  var weekday = new Date(day * DAY_MS).getUTCDay();
  return weekday !== 0 && weekday !== 6;
}

/** Working days from `from` to `to` (yyyy-MM-dd), both counted; 0 when `to` is earlier. */
function workdaysBetween_(from, to) {
  var a = dayNumber_(from), b = dayNumber_(to), n = 0;
  for (var d = a; d <= b; d++) if (isWorkdayNumber_(d)) n++;
  return n;
}

/**
 * The period of an Assignments row: { key, start, due }. With a Due on or
 * after its start, the Date is the start (a weekend: the Monday after);
 * without one, its week, Monday to Friday. null when the Date can't be read.
 */
function rowPeriod_(a) {
  var day = sheetDay_(a.date);
  var key = weekOf_(day);
  if (!key) return null;
  var due = sheetDay_(a.due);
  var start = isWorkdayNumber_(dayNumber_(day)) ? day : key;
  if (due && due >= start) return { key: key, start: start, due: due };
  return { key: key, start: key, due: isoDay_(dayNumber_(key) + 4) };
}

/** True once `today` is past the row's deadline: an open row is Missed and holds nothing. No period: over. */
function isRowOver_(a, today) {
  var p = rowPeriod_(a);
  return !p || dayNumber_(today) > dayNumber_(p.due);
}

/**
 * When a saved queue runs, from a request or one of saveQueues' queues:
 * { start, due } both sent, each a working day, the deadline on or after the
 * start and no more than 3 weeks of working days on. Returns { start, due },
 * null when neither is sent, or { refusal }.
 */
function requestPeriod_(source) {
  var start = textOf_(source.start).trim();
  var due = textOf_(source.due).trim();
  if (!start && !due) return null;
  var bad = function (message) { return { refusal: { ok: false, error: 'bad-period', message: message } }; };
  if (!TRACKER_DAY.test(start) || sheetDay_(start) !== start || !TRACKER_DAY.test(due) || sheetDay_(due) !== due) {
    return bad('Send the start and due dates of the queue, written yyyy-MM-dd.');
  }
  if (!isWorkdayNumber_(dayNumber_(start)) || !isWorkdayNumber_(dayNumber_(due))) {
    return bad('A queue starts and is due on a working day, Monday to Friday.');
  }
  if (due < start) return bad('The due date must be on or after the start.');
  if (workdaysBetween_(start, due) > 15) return bad('A queue runs 3 weeks at most.');
  return { start: start, due: due };
}

/**
 * Each queue's period: the one sent with it, else the request's, else the
 * one its rows already have (an app before v14 re-saving a queue keeps its
 * dates), else a one-week queue of `week`. Sets key, start and due on each.
 * The caller holds the lock.
 */
function placeQueues_(week, queues, shared) {
  var periods = savedPeriods_();
  queues.forEach(function (q) {
    var when = q.when || shared;
    if (when) {
      q.key = weekOf_(when.start);
      q.start = when.start;
      q.due = when.due;
      q.writeDue = true;
      q.sent = true;
      return;
    }
    // An app before v14: its rows' own dates kept, or written as before (a week key, no Due).
    var had = periods[q.assignedTo + '|' + week];
    q.key = week;
    q.start = had && had.explicit ? had.start : week;
    q.due = had ? had.due : isoDay_(dayNumber_(week) + 4);
    q.writeDue = Boolean(had && had.explicit);
  });
}

/** Every saved queue's period, as { 'person|week': { person, key, start, due } }. */
function savedPeriods_() {
  var sh = sheetFor_(CONFIG.ASSIGNMENTS_TAB, ASSIGN_FIELDS);
  var values = sh.getDataRange().getValues();
  var periods = {};
  if (values.length < 2) return periods;
  var col = columnsIn_(values[0], ASSIGN_FIELDS, sh.getName());
  var tz = zoneOf_(sh);
  for (var r = 1; r < values.length; r++) {
    if (!values[r].join('')) continue;
    var a = fieldsOf_(values[r], ASSIGN_FIELDS, col, tz);
    var p = rowPeriod_(a);
    if (!p) continue;
    var id = a.assignedTo + '|' + p.key;
    var had = periods[id];
    var explicit = Boolean(sheetDay_(a.due)) || Boolean(had && had.explicit);
    if (!had || p.due > had.due) periods[id] = { person: a.assignedTo, key: p.key, start: had ? had.start : p.start, due: p.due, explicit: explicit };
    else had.explicit = explicit;
  }
  return periods;
}

/**
 * The first saved queue that shares a working day with one of `queues`
 * (placed: { assignedTo, key, start, due, items }) of the same person, as
 * { queue, other }; null when none does. A queue being emptied takes no
 * days, and a queue saved over its own week is a replace. The caller holds
 * the lock.
 */
function overlapOf_(queues) {
  var periods = savedPeriods_();
  for (var q = 0; q < queues.length; q++) {
    var queue = queues[q];
    if (!queue.items.length) continue;
    for (var k in periods) {
      if (!Object.prototype.hasOwnProperty.call(periods, k)) continue;
      var other = periods[k];
      if (other.person !== queue.assignedTo || other.key === queue.key) continue;
      if (other.start <= queue.due && queue.start <= other.due) return { queue: queue, other: other };
    }
  }
  return null;
}

/** "Ana Reyes already has a queue 9–20 Nov. One queue at a time: ..." */
function overlapMessage_(o) {
  return o.queue.assignedTo + ' already has a queue ' + dayMonth_(dayNumber_(o.other.start)) + ' to ' +
         dayMonth_(dayNumber_(o.other.due)) + '. One queue at a time: start this one after it, or shorten it.';
}

/** Adds a column for `field` to the Posts tab, after the last, when no accepted spelling of it has one (v17). */
function ensurePostColumn_(field) {
  var sh = sheetFor_(CONFIG.POSTS_TAB, POST_FIELDS);
  var col = columnsOf_(sh, POST_FIELDS);
  if (col[field] !== -1) return;
  var at = Math.max(sh.getLastColumn(), 1) + 1;
  if (at > sh.getMaxColumns()) sh.insertColumnAfter(sh.getMaxColumns());
  sh.getRange(1, at).setValue(POST_FIELDS[field].headers[0]).setFontWeight('bold');
}

/** Adds a column with `header` to the Assignments tab when no accepted spelling of the field has one. */
function ensureAssignColumn_(field) {
  var sh = sheetFor_(CONFIG.ASSIGNMENTS_TAB, ASSIGN_FIELDS);
  var col = columnsOf_(sh, ASSIGN_FIELDS);
  if (col[field] !== -1) return;
  var at = Math.max(sh.getLastColumn(), 1) + 1;
  if (at > sh.getMaxColumns()) sh.insertColumnAfter(sh.getMaxColumns());
  sh.getRange(1, at).setValue(ASSIGN_FIELDS[field].headers[0]).setFontWeight('bold');
}

// ---------------------------------------------------------------- queues

function saveQueue_(req, me) {
  requireAll_(req, ['assignedTo']);
  var period = requestPeriod_(req);
  if (period && period.refusal) return period.refusal;
  var when = period ? { week: weekOf_(period.start) } : requestWeek_(req);
  if (when.refusal) return when.refusal;
  var items = req.items || [];
  if (typeof items === 'string') items = JSON.parse(items);
  var person = activePerson_(req.assignedTo);
  var queue = {
    assignedTo: person ? person.name : String(req.assignedTo),
    items: (Array.isArray(items) ? items : []).map(function (it) {
      it = it || {};
      return {
        property:   textOf_(it.property !== undefined ? it.property : it.propertyName),
        propertyId: textOf_(it.propertyId).trim(),
        status:     it.status,
      };
    }),
  };

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return { ok: false, error: 'busy' };
  try {
    return saveHeldChecked_(when.week, [queue], period);
  } finally {
    lock.releaseLock();
  }
}

/**
 * Several people's queues for one week, all or none: everything is checked
 * before anything is written, and the writing is done under one hold of the
 * lock, so nobody sees half a week's plan or saves into the middle of it.
 * Each queue is for an active intern or an active admin (D31).
 */
function saveQueues_(req, me) {
  var shared = requestPeriod_(req);
  if (shared && shared.refusal) return shared.refusal;
  var when = shared ? { week: weekOf_(shared.start) } : requestWeek_(req);
  if (when.refusal) return when.refusal;
  var week = when.week;
  var queues = req.queues;
  if (typeof queues === 'string') {
    try { queues = JSON.parse(queues); } catch (e) { queues = null; }
  }
  if (!Array.isArray(queues)) return { ok: false, error: 'bad-queues', message: 'Send the queues as a list.' };

  var seen = {}, clean = [];
  for (var q = 0; q < queues.length; q++) {
    var queue = queues[q] || {};
    var person = activePerson_(queue.assignedTo);
    // An intern or, since D31, an admin: anyone active on the team.
    if (!person || ROLES.indexOf(person.role) === -1) {
      return { ok: false, error: 'bad-intern',
               message: (textOf_(queue.assignedTo).trim() || 'A queue with no name') + ' is not active on the team.' };
    }
    if (seen[person.name]) {
      return { ok: false, error: 'bad-queues', message: person.name + ' has two queues for the week of ' + weekLabel_(week) + '. Send one.' };
    }
    seen[person.name] = true;
    // v14: each queue may say when it runs.
    var own = requestPeriod_(queue);
    if (own && own.refusal) return own.refusal;
    var items = queue.items || [];
    if (!Array.isArray(items)) return { ok: false, error: 'bad-queues', message: person.name + '\'s items must be a list.' };
    var named = [];
    for (var i = 0; i < items.length; i++) {
      var it = items[i] || {};
      var property = textOf_(it.propertyName !== undefined ? it.propertyName : it.property).trim();
      if (!property) {
        return { ok: false, error: 'bad-queues', message: 'Item ' + (i + 1) + ' of ' + person.name + '\'s queue has no property.' };
      }
      named.push({ property: property, propertyId: textOf_(it.propertyId).trim(), status: textOf_(it.status).trim() });
    }
    clean.push({ assignedTo: person.name, items: named, when: own });
  }

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return { ok: false, error: 'busy', message: 'Someone else is saving. Try again.' };
  try {
    return saveHeldChecked_(week, clean, shared);
  } finally {
    lock.releaseLock();
  }
}

// ---------------------------------------------------------------- held listings
//
// The owner's rule: a listing assigned to an intern is held by that intern
// until it is posted, or until the week of that queue is over (v6). An open
// Assignments row (Not Shared, or the older "To post") holds the listing for
// its assignee while its week (weekOf_ its Date) is not over on Manila's
// today; after that Friday it is Missed and holds nothing. Posted and Pending
// release it. Nobody else may be given a held listing, and the same intern
// may not be given it again in another week. Re-saving the same intern's
// queue for the same week is a replace, so their own rows of that week hold
// nothing; and taking an item out of a queue releases it. A row whose date
// can't be read belongs to no week and holds nothing.

/**
 * Saves the queues when nothing in them is held, all or none. The caller
 * holds the lock, so the check and the writing see the same rows.
 */
function saveHeldChecked_(week, queues, shared) {
  // Each item's folder id, found once: the check and the rows written agree.
  queues.forEach(function (q) {
    q.items.forEach(function (it) { it.propertyId = it.propertyId || idOf_(it.property); });
  });
  // v14: when each queue runs, and one queue at a time.
  placeQueues_(week, queues, shared || null);
  var overlap = overlapOf_(queues);
  if (overlap) {
    return { ok: false, error: 'overlap', person: overlap.queue.assignedTo,
             start: overlap.other.start, due: overlap.other.due, message: overlapMessage_(overlap) };
  }
  var held = heldItems_(week, queues);
  if (held.length) {
    return { ok: false, error: 'held', held: held, message: heldMessage_(held) };
  }
  return { ok: true, saved: replaceQueues_(queues) };
}

/**
 * The items in `queues` that someone holds: [{ propertyName, propertyId,
 * heldBy, date, week }], in request order, one per item. `date` is the
 * holding row's Date as a day, `week` its week. Matched the way every
 * tracker row is (sameProperty_): by folder id when both have one, else by
 * name as the app normalises it. A listing sent in two of the queues is held
 * by the first of them.
 */
function heldItems_(week, queues) {
  var sh = sheetFor_(CONFIG.ASSIGNMENTS_TAB, ASSIGN_FIELDS);
  var values = sh.getDataRange().getValues();
  var col = values.length ? columnsIn_(values[0], ASSIGN_FIELDS, sh.getName()) : null;
  var tz = zoneOf_(sh);
  var today = today_();
  var replaced = {};
  queues.forEach(function (q) { replaced[q.assignedTo + '|' + q.key] = true; });

  var open = [];
  for (var r = 1; col && r < values.length; r++) {
    if (!values[r].join('')) continue;
    var a = fieldsOf_(values[r], ASSIGN_FIELDS, col, tz);
    if (queueStatus_(a.status) !== NOT_SHARED) continue;
    var day = sheetDay_(a.date);
    var rowWeek = weekOf_(day);
    // Missed (its deadline has passed), or in no week at all: it holds nothing.
    if (!rowWeek || isRowOver_(a, today)) continue;
    // The rows this save replaces (replaceQueues_ deletes exactly these) hold nothing.
    if (Object.prototype.hasOwnProperty.call(replaced, a.assignedTo + '|' + rowWeek)) continue;
    open.push({ propertyId: a.propertyId, property: a.property, heldBy: a.assignedTo, date: day, week: rowWeek });
  }

  var held = [];
  var given = [];   // what this request gives out, so no listing goes to two of its queues
  queues.forEach(function (q) {
    q.items.forEach(function (it) {
      var key = normalizeName_(it.property) || null;   // a blank name finds no row by name
      var holder = null;
      for (var i = 0; i < open.length && !holder; i++) {
        if (sameProperty_(open[i].propertyId, open[i].property, it.propertyId, key)) holder = open[i];
      }
      for (var g = 0; g < given.length && !holder; g++) {
        if (given[g].heldBy !== q.assignedTo &&
            sameProperty_(given[g].propertyId, given[g].property, it.propertyId, key)) holder = given[g];
      }
      if (holder) {
        held.push({ propertyName: it.property, propertyId: it.propertyId || '', heldBy: holder.heldBy,
                    date: holder.date, week: holder.week });
      } else {
        given.push({ propertyId: it.propertyId, property: it.property, heldBy: q.assignedTo, date: q.start, week: q.key });
      }
    });
  });
  return held;
}

/** "Casa Amara is already with Ana Reyes. Remove it from their queue first.", naming the first. */
function heldMessage_(held) {
  var first = held[0];
  var more = held.length > 1 ? ' ' + (held.length - 1) + ' more ' + (held.length === 2 ? 'is' : 'are') + ' held too.' : '';
  return first.propertyName + ' is already with ' + first.heldBy + ' (queue for the week of ' + weekLabel_(first.week) + '). ' +
         'Remove it from their queue first.' + more;
}

/**
 * Replaces each queue's open Assignments rows with its items, and leaves everyone
 * else's alone. A queue (placed by placeQueues_: assignedTo, key, start, due)
 * is its person's rows whose Date is in its week: the week key, its start, or
 * a day written before v6. A new row's Date is the queue's start and its Due the
 * deadline; the Due column is added when the tab has none.
 *
 * A started row (Posted or Pending) is never dropped, reopened or renamed. It
 * stays in its row, with its own name, folder id and status. When the save sends
 * a period for a queue with items, its Date and Due move to the queue's. An item
 * that names a started row is not written again, and a started row that no item
 * names is kept the same way. The caller holds the lock. Returns the number of
 * items sent.
 */
function replaceQueues_(queues) {
  if (queues.some(function (q) { return q.writeDue; })) ensureAssignColumn_('due');
  var sh = sheetFor_(CONFIG.ASSIGNMENTS_TAB, ASSIGN_FIELDS);
  var values = sh.getDataRange().getValues();
  var col = columnsIn_(values[0], ASSIGN_FIELDS, sh.getName());
  if (col.due === -1 && queues.some(function (q) { return q.writeDue; })) throw new Error('The Assignments tab has no Due column.');
  var tz = zoneOf_(sh);
  var queueOf = {};   // 'assignedTo|key' -> { queue, started: [{ at, fields }], open: [sheet rows] }
  queues.forEach(function (q) { queueOf[q.assignedTo + '|' + q.key] = { queue: q, started: [], open: [] }; });

  // The rows as they are before any change: a row's number is its place in the sheet now.
  for (var r = 1; r < values.length; r++) {
    var a = fieldsOf_(values[r], ASSIGN_FIELDS, col, tz);
    var id = a.assignedTo + '|' + weekOf_(sheetDay_(a.date));
    if (!Object.prototype.hasOwnProperty.call(queueOf, id)) continue;
    if (queueStatus_(a.status) === NOT_SHARED) queueOf[id].open.push(r + 1);
    else queueOf[id].started.push({ at: r + 1, fields: a });
  }

  // The items to write: each one that no started row of its queue already holds.
  var saved = 0;
  var news = [];
  queues.forEach(function (q) {
    var here = queueOf[q.assignedTo + '|' + q.key];
    q.items.forEach(function (it) {
      saved++;
      var held = here.started.some(function (s) { return namesRow_(it, s.fields); });
      if (!held) news.push({ q: q, it: it, propertyId: it.propertyId || idOf_(it.property) });
    });
    // A started row takes the queue's period only when the request sends one and the queue has items.
    // Without items it takes no days (overlapOf_); without a sent period it stays as it is.
    if (q.sent && q.writeDue && q.items.length) {
      here.started.forEach(function (s) {
        setText_(sh.getRange(s.at, col.date + 1), q.start);
        setText_(sh.getRange(s.at, col.due + 1), q.due);
      });
    }
  });

  // Open rows of the named weeks go, bottom up so the rows above keep their numbers.
  var doomed = [];
  queues.forEach(function (q) {
    queueOf[q.assignedTo + '|' + q.key].open.forEach(function (at) {
      if (doomed.indexOf(at) === -1) doomed.push(at);
    });
  });
  doomed.sort(function (x, y) { return y - x; }).forEach(function (at) { sh.deleteRow(at); });

  news.forEach(function (n) {
    appendRow_(CONFIG.ASSIGNMENTS_TAB, ASSIGN_FIELDS, {
      date: n.q.start,
      due: n.q.writeDue ? n.q.due : '',
      assignedTo: n.q.assignedTo,
      property: n.it.property,
      status: queueStatus_(n.it.status),
      propertyId: n.propertyId,
    });
  });
  return saved;
}

/** Whether a queue item is the listing of this row: by folder id when both have one, else by name. */
function namesRow_(it, row) {
  return sameProperty_(row.propertyId, row.property, it.propertyId, normalizeName_(it.property) || null);
}

/** Set one queue item's status directly (the client's UpdateAssignmentAsync). */
function setStatus_(req, me) {
  requireAll_(req, ['property', 'assignedTo', 'status']);
  if (me.role === 'Intern' && req.assignedTo !== me.name) {
    return { ok: false, error: 'forbidden', message: 'That is not your queue item.' };
  }
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return { ok: false, error: 'busy' };
  try {
    var id = req.propertyId || idOf_(req.property);
    // "To post", from an older app, is written as Not Shared.
    var row = setAssignmentStatus_(id, req.property, req.assignedTo, queueStatus_(req.status));
    if (!row) {
      return {
        ok: false,
        error: 'notfound',
        message: 'There is no open queue item for ' + req.property + ' assigned to ' + req.assignedTo +
                 '. Reload the queue: it may have changed.',
      };
    }
    // Approved in the group: the post itself is live now too, or Records and
    // the Tracker would go on calling it Pending. Only the assignee's own post,
    // which for an intern is checked above to be their own.
    if (queueStatus_(req.status) === 'Posted') markPostPosted_(id, req.property, req.assignedTo);
    return { ok: true };
  } finally {
    lock.releaseLock();
  }
}

/**
 * Marks the person's newest Pending post of the property as Posted: by folder
 * id when both have one, otherwise by name as the app normalises it. Only
 * the newest, since an older Pending row is an earlier post the group admin
 * never approved. Its link is kept. Returns its row number, or 0 when there is
 * none (a queue item marked done by hand, with no post logged, is fine). The
 * caller holds the lock.
 */
function markPostPosted_(propertyId, propertyName, postedBy) {
  var sh = sheetFor_(CONFIG.POSTS_TAB, POST_FIELDS);
  var values = sh.getDataRange().getValues();
  if (values.length < 2) return 0;
  var col = columnsIn_(values[0], POST_FIELDS, sh.getName());
  var tz = zoneOf_(sh);
  var key = normalizeName_(propertyName) || null;   // a blank name finds no row by name
  var who = textOf_(postedBy);

  var best = 0, bestDay = '';
  for (var r = values.length - 1; r >= 1; r--) {
    var p = fieldsOf_(values[r], POST_FIELDS, col, tz);
    if (!sameProperty_(p.propertyId, p.title, propertyId, key)) continue;
    if (p.postedBy !== who) continue;
    if (postStatus_(p.status) !== 'Pending') continue;
    // Newest by date; on a tie, or a date nobody can read, the lower row.
    var day = sheetDay_(p.date);
    if (!best || day > bestDay) { best = r; bestDay = day; }
  }
  if (!best) return 0;
  setText_(sh.getRange(best + 1, col.status + 1), 'Posted');
  return best + 1;
}

/**
 * Moves the person's open queue item for the property to `status`: the lowest
 * such row, and never one already Posted. With `day`, a post's date, the item
 * whose queue that day falls in, as the app counts a post toward the queue it
 * was made in; when that item is already Posted (the listing posted twice in
 * one queue), none, rather than another queue's. A day that none of their
 * items of this listing covers: the lowest open one, as before, which may be
 * a later queue's. Returns its row number, or 0 when there is none.
 */
function setAssignmentStatus_(propertyId, propertyName, assignedTo, status, day) {
  var sh = sheetFor_(CONFIG.ASSIGNMENTS_TAB, ASSIGN_FIELDS);
  var values = sh.getDataRange().getValues();
  if (values.length < 2) return 0;
  var col = columnsIn_(values[0], ASSIGN_FIELDS, sh.getName());
  var tz = zoneOf_(sh);
  var key = normalizeName_(propertyName) || null;   // a blank name finds no row by name
  var when = day ? sheetDay_(day) : '';

  var lowest = 0, inQueue = 0, queued = false;
  for (var r = values.length - 1; r >= 1; r--) {
    var a = fieldsOf_(values[r], ASSIGN_FIELDS, col, tz);
    if (!sameProperty_(a.propertyId, a.property, propertyId, key)) continue;
    if (a.assignedTo !== textOf_(assignedTo)) continue;
    var open = queueStatus_(a.status) !== 'Posted';
    var period = when ? rowPeriod_(a) : null;
    if (period && period.start <= when && when <= period.due) {
      queued = true;
      if (open && !inQueue) inQueue = r;
    }
    if (open && !lowest) lowest = r;
  }
  var row = queued ? inQueue : lowest;
  if (!row) return 0;
  setText_(sh.getRange(row + 1, col.status + 1), status);
  return row + 1;
}

// ---------------------------------------------------------------- sheets
//
// The tracker already exists, with its own columns in its own order, and it is
// a live business document. So nothing here writes by position: every field is
// located by matching the header row against a list of accepted spellings. A
// column the sheet does not have is simply skipped, unless it is required.
//
// The header row is read with the rows, never cached: a column moved in the
// tracker must not send the next write into the wrong column.
//
// Everything written is written as plain text (D7). A value written to a cell
// Sheets formats automatically is read as if it were typed: "14:30" becomes a
// time, "1201" a number and "=..." a formula. Everything read comes back as
// text, the way the app reads it.

// The Posts tab's columns, in the order a new tab gets them: the interns' own
// "POSTING TRACKER - INTERNS" sheet's, then Posted by and Property ID, which
// the records and the cooldown need. The first spelling is the one a new tab
// is given; the rest are older spellings, still read, so an existing tab
// keeps working.
const POST_FIELDS = {
  date:       { headers: ['Date'], required: true },
  type:       { headers: ['Property type', 'Type', 'Category'] },
  title:      { headers: ['Property title', 'Title', 'Property', 'Property Name'], required: true },
  fbAccount:  { headers: ['FB account name', 'FB Account', 'Account', 'Facebook Account', 'FB'] },
  postLink:   { headers: ['Link', 'Post Link', 'URL', 'Facebook Link'], required: true },
  time:       { headers: ['Time posted', 'Time'] },
  status:     { headers: ['Share posting', 'Status'], required: true },
  postedBy:   { headers: ['Posted by', 'Intern', 'By'], required: true },
  propertyId: { headers: ['Property ID', 'PropertyId', 'Folder Id'] },
  // v17: where it was posted, read from the link (postGroup_). Added on the first post that has one.
  fbGroup:    { headers: ['FB Group'] },
};

const ASSIGN_FIELDS = {
  date:       { headers: ['Date'], required: true },
  assignedTo: { headers: ['Assigned To', 'Assigned to', 'Intern'], required: true },
  property:   { headers: ['Property', 'Title', 'Property Name'], required: true },
  status:     { headers: ['Status'], required: true },
  propertyId: { headers: ['PropertyId', 'Property Id', 'Folder Id'] },
  // v14: the queue's deadline. The Date is then its start. Blank: a one-week queue, due its Friday.
  due:        { headers: ['Due', 'Due date', 'Deadline'] },
};

// Sheets' day zero. A time of day is stored as a date on it.
const SHEETS_DAY_ZERO = '1899-12-30';

function book_() {
  if (CONFIG.TRACKER_SHEET_ID) return SpreadsheetApp.openById(CONFIG.TRACKER_SHEET_ID);
  var bound = SpreadsheetApp.getActiveSpreadsheet();
  if (!bound) throw new Error('CONFIG.TRACKER_SHEET_ID is not set, and this script is not bound to the tracker.');
  return bound;
}

/** Where the script's own tabs live — private, because Team holds the keys. */
function adminBook_() {
  return CONFIG.ADMIN_SHEET_ID ? SpreadsheetApp.openById(CONFIG.ADMIN_SHEET_ID) : book_();
}

/** The tab, created with default headers only when it does not exist yet. */
function sheetFor_(name, fields) {
  var ss = book_();
  var sh = ss.getSheetByName(name);
  if (sh) return sh;

  var headers = Object.keys(fields).map(function (f) { return fields[f].headers[0]; });
  sh = ss.insertSheet(name);
  sh.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold');
  sh.setFrozenRows(1);
  return sh;
}

/** Logical field name -> 0-based column index, from the sheet's own header row. */
function columnsOf_(sh, fields) {
  var header = sh.getRange(1, 1, 1, Math.max(sh.getLastColumn(), 1)).getValues()[0];
  return columnsIn_(header, fields, sh.getName());
}

/** The same, from a header row already read. */
function columnsIn_(header, fields, tabName) {
  var names = header.map(function (h) { return String(h).trim().toLowerCase(); });
  var col = {}, missing = [];
  Object.keys(fields).forEach(function (f) {
    var idx = -1;
    fields[f].headers.some(function (h) {
      idx = names.indexOf(h.toLowerCase());
      return idx !== -1;
    });
    if (idx === -1 && fields[f].required) missing.push(fields[f].headers[0]);
    col[f] = idx;
  });

  if (missing.length) {
    throw new Error('Tab "' + tabName + '" has no column for: ' + missing.join(', ') +
                    '. Add it, or add an accepted spelling to its field list in Code.gs.');
  }
  return col;
}

/** Rows as objects keyed by logical field name, every value text. */
function readRows_(name, fields) {
  var sh = sheetFor_(name, fields);
  var values = sh.getDataRange().getValues();
  if (values.length < 2) return [];
  var col = columnsIn_(values[0], fields, sh.getName());
  var tz = zoneOf_(sh);

  return values.slice(1)
    .filter(function (r) { return r.join(''); })
    .map(function (r) { return fieldsOf_(r, fields, col, tz); });
}

/** One row of getValues() as an object keyed by logical field name. */
function fieldsOf_(r, fields, col, tz) {
  var o = {};
  Object.keys(fields).forEach(function (f) {
    o[f] = col[f] === -1 ? '' : cellText_(r[col[f]], tz, f);
  });
  return o;
}

/**
 * A cell as text. A folder named "1201", written before the cell was plain
 * text, is a number to Sheets, and the app cannot match a number. A date is
 * yyyy-MM-dd and a time HH:mm, on the sheet's own clock, which is the one it
 * was typed on. A time of day is a date on Sheets' day zero: that is what
 * "14:30" became in a cell that was not plain text, and read as a date it came
 * back as "1899-12-30", the time lost.
 */
function cellText_(value, tz, field) {
  if (value === null || value === undefined) return '';
  if (value instanceof Date) {
    if (isNaN(value.getTime())) return '';
    var timeOfDay = field === 'time' || Utilities.formatDate(value, tz, 'yyyy-MM-dd') === SHEETS_DAY_ZERO;
    return Utilities.formatDate(value, tz, timeOfDay ? 'HH:mm' : 'yyyy-MM-dd');
  }
  if (value === true || value === false) return value ? 'TRUE' : 'FALSE';
  // "10:23 AM", as the script writes it and the interns type it: HH:mm.
  if (field === 'time') return sheetTime_(String(value));
  return String(value);
}

/** The time zone a sheet's dates were typed in. */
function zoneOf_(sh) {
  return sh.getParent().getSpreadsheetTimeZone() || CONFIG.TZ;
}

function textOf_(value) {
  return value === null || value === undefined ? '' : String(value);
}

/** Append, placing each value in whichever column the sheet keeps it in. */
function appendRow_(name, fields, values) {
  var sh = sheetFor_(name, fields);
  var col = columnsOf_(sh, fields);
  var row = new Array(Math.max(sh.getLastColumn(), 1)).fill('');
  var filled = [];
  Object.keys(values).forEach(function (f) {
    if (col[f] === undefined || col[f] === -1) return;
    row[col[f]] = textOf_(values[f]);
    filled.push(col[f]);
  });
  appendText_(sh, row, filled);
}

/**
 * Writes `row` below the last row, with the cells in `columns` (0-based) made
 * plain text first. Only those: a column the script does not fill keeps
 * whatever format the tracker gives it. Not Sheet.appendRow(), which cannot format
 * the row before it writes it.
 */
function appendText_(sh, row, columns) {
  var r = sh.getLastRow() + 1;
  if (r > sh.getMaxRows()) sh.insertRowAfter(sh.getMaxRows());
  columns.forEach(function (c) { sh.getRange(r, c + 1).setNumberFormat('@'); });
  sh.getRange(r, 1, 1, row.length).setValues([row]);
}

/** Writes one cell as plain text. */
function setText_(range, value) {
  range.setNumberFormat('@');
  range.setValue(textOf_(value));
}

/** The Team tab, read plainly — this one is ours, so its columns are known. */
function readSheet_(name, headers) {
  var ss = adminBook_();
  var sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    sh.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold');
    sh.setFrozenRows(1);
    return [];
  }
  if (sh.getLastRow() < 2) return [];
  var values = sh.getDataRange().getValues();
  var head = values[0];
  return values.slice(1).filter(function (r) { return r.join(''); }).map(function (r) {
    var o = {};
    head.forEach(function (h, i) { o[h] = r[i]; });
    return o;
  });
}

/** A tab this script owns outright, with headers it defines. Private book. */
function plainTab_(name, headers) {
  var ss = adminBook_();
  var sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    sh.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  return sh;
}

// ---------------------------------------------------------------- odds and ends

function activeEmail_() {
  try { return Session.getActiveUser().getEmail() || ''; } catch (e) { return ''; }
}

function now_() { return Utilities.formatDate(new Date(), CONFIG.TZ, "yyyy-MM-dd'T'HH:mm:ssXXX"); }

function truthy_(v) { return v === true || v === 'true' || v === '1'; }

function requireAll_(req, names) {
  var missing = names.filter(function (n) { return !req[n]; });
  if (missing.length) throw new Error('missing: ' + missing.join(', '));
}

// ---------------------------------------------------------------- the rules
//
// The cooldown, the repost age and the planner's items per intern. The admin
// changes them from the app (setRules); they are kept on the Settings tab of
// the private admin sheet, one Key and Value per row, as text. A rule the tab
// does not have, or has as something other than a whole number in range, is
// CONFIG's default. Every reader goes through rules_(), the cooldown check
// included, so a change holds from the next call.

const SETTINGS_TAB = 'Settings';
const SETTINGS_HEADERS = ['Key', 'Value'];
const RULES_CACHE = 'rules';
const RULES_CACHE_SECONDS = 30;

/**
 * Each rule: its default (CONFIG), the whole numbers it may be, the Key it is
 * written under on the Settings tab, and the Keys it is read from, first
 * found wins. Keys are compared ignoring case, spaces and underscores, so
 * "Per week", "perWeek" and "per_week" are one key. v6: perWeek, the
 * listings per intern per week, replaces perIntern; an older tab's
 * "Per intern" (or "perIntern") is read when there is no good "Per week".
 */
function ruleSpecs_() {
  return {
    cooldownDays:  { fallback: CONFIG.COOLDOWN_DAYS,   min: 1, max: 60,  label: 'The cooldown',
                     key: 'cooldownDays',  reads: ['cooldownDays'] },
    repostDueDays: { fallback: CONFIG.REPOST_DUE_DAYS, min: 1, max: 120, label: 'The repost age',
                     key: 'repostDueDays', reads: ['repostDueDays'] },
    perWeek:       { fallback: CONFIG.PER_WEEK,        min: 1, max: 200, label: 'Listings per week',
                     key: 'Per week',      reads: ['Per week', 'Per intern'] },
    // v14: how many weeks of working days a new queue runs by default.
    queueWeeks:    { fallback: CONFIG.QUEUE_WEEKS,     min: 1, max: 3,   label: 'The queue length',
                     key: 'Queue weeks',   reads: ['Queue weeks'] },
  };
}

/** A Settings tab Key as compared: "Per week" → "perweek". */
function settingKey_(value) {
  return textOf_(value).replace(/[\s_]+/g, '').toLowerCase();
}

/** A whole number, as a number or its digits, or null. */
function wholeNumber_(value) {
  if (typeof value === 'number') return Number.isInteger(value) ? value : null;
  var text = textOf_(value).trim();
  return /^\d{1,6}$/.test(text) ? Number(text) : null;
}

/**
 * { cooldownDays, repostDueDays, perWeek, perIntern }: the live rules, cached
 * briefly. perIntern is perWeek again, under its old name, for an app built
 * before v6.
 */
function rules_() {
  var cache = CacheService.getScriptCache();
  try {
    var hit = cache.get(RULES_CACHE);
    if (hit) return JSON.parse(hit);
  } catch (e) { /* read the tab */ }

  var specs = ruleSpecs_();
  var saved = {};   // settingKey_ → the first value under it
  var sh = adminBook_().getSheetByName(SETTINGS_TAB);
  if (sh && sh.getLastRow() >= 2) {
    sh.getDataRange().getValues().slice(1).forEach(function (r) {
      var key = settingKey_(r[0]);
      if (key && !Object.prototype.hasOwnProperty.call(saved, key)) saved[key] = r[1];
    });
  }
  var out = {};
  Object.keys(specs).forEach(function (k) {
    var spec = specs[k];
    out[k] = spec.fallback;
    for (var i = 0; i < spec.reads.length; i++) {
      var n = wholeNumber_(saved[settingKey_(spec.reads[i])]);
      if (n !== null && n >= spec.min && n <= spec.max) { out[k] = n; break; }
    }
  });
  out.perIntern = out.perWeek;
  try { cache.put(RULES_CACHE, JSON.stringify(out), RULES_CACHE_SECONDS); } catch (e) { /* ignore */ }
  return out;
}

/**
 * setRules { cooldownDays?, repostDueDays?, perWeek? }: Admin only. perIntern,
 * perWeek's old name, is read when perWeek is not sent. Every field sent is
 * checked before any is written; a field left out stays as it is. Written as
 * text on the Settings tab (perWeek under "Per week"), under the lock.
 * Replies { rules }.
 */
function setRules_(req) {
  var specs = ruleSpecs_();
  var asked = {
    cooldownDays: req.cooldownDays,
    repostDueDays: req.repostDueDays,
    perWeek: blank_(req.perWeek) ? req.perIntern : req.perWeek,
    queueWeeks: req.queueWeeks,
  };
  var changes = {};
  var problem = null;
  Object.keys(specs).forEach(function (k) {
    if (problem || blank_(asked[k])) return;
    var n = wholeNumber_(asked[k]);
    var spec = specs[k];
    if (n === null || n < spec.min || n > spec.max) {
      problem = { ok: false, error: 'bad-rules', field: k,
                  message: spec.label + ' must be a whole number from ' + spec.min + ' to ' + spec.max + '.' };
      return;
    }
    changes[k] = n;
  });
  if (problem) return problem;

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return { ok: false, error: 'busy', message: 'Someone else is saving. Try again.' };
  try {
    var keys = Object.keys(changes);
    if (keys.length) {
      var sh = plainTab_(SETTINGS_TAB, SETTINGS_HEADERS);
      var values = sh.getDataRange().getValues();
      keys.forEach(function (k) {
        var key = specs[k].key;
        var row = 0;
        for (var r = 1; r < values.length; r++) {
          if (settingKey_(values[r][0]) === settingKey_(key)) { row = r + 1; break; }
        }
        if (row) {
          setText_(sh.getRange(row, 2), String(changes[k]));
        } else {
          appendText_(sh, [key, String(changes[k])], [0, 1]);
          values.push([key, String(changes[k])]);
        }
      });
    }
    CacheService.getScriptCache().remove(RULES_CACHE);
    return { ok: true, rules: rules_() };
  } finally {
    lock.releaseLock();
  }
}

function blank_(value) { return value === undefined || value === null || value === ''; }

// ---------------------------------------------------------------- rebuilding the directory from the app
//
// BuildDirectory.gs's RESTART scans the whole library, which takes minutes:
// far longer than a web request may run. So rebuildDirectory only schedules
// it, on a one-off trigger for RESTART_FROM_APP (BuildDirectory.gs) about ten
// seconds later, and answers at once. directoryStatus says how it is going,
// from the script properties BuildDirectory keeps (cursor, total, builtAt).

const REBUILD_HANDLER = 'RESTART_FROM_APP';
const REBUILD_DELAY_MS = 10 * 1000;

/** True when a trigger for RESTART_FROM_APP is waiting to fire. */
function rebuildScheduled_() {
  return ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === REBUILD_HANDLER; });
}

/** Admin: schedules a full rebuild of the directory. busy while one is running or scheduled. */
function rebuildDirectory_() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return { ok: false, error: 'busy', message: 'Someone else is saving. Try again.' };
  try {
    if (typeof RESTART_FROM_APP !== 'function') {
      return { ok: false, error: 'no-builder',
               message: 'BuildDirectory.gs is missing from this Apps Script project. Add it beside Code.gs and deploy again.' };
    }
    var status = directoryStatus_();
    if (status.running) {
      return { ok: false, error: 'busy',
               message: 'The directory is already being rebuilt (' + status.done + ' of ' + status.total + ' done).' };
    }
    ScriptApp.newTrigger(REBUILD_HANDLER).timeBased().after(REBUILD_DELAY_MS).create();
    return { ok: true, started: true };
  } finally {
    lock.releaseLock();
  }
}

/** Admin: { running, done, total, builtAt }. builtAt is '' until a build has finished. */
function directoryStatus_() {
  var props = PropertiesService.getScriptProperties();
  var done = Number(props.getProperty('cursor') || 0) || 0;
  var total = Number(props.getProperty('total') || 0) || 0;
  // Scheduled, or RESTART still scanning the library before it has set cursor and total.
  var starting = typeof rebuildStarting_ === 'function' && rebuildStarting_(props);
  var running = (total > 0 && done < total) || rebuildScheduled_() || starting;
  return { ok: true, running: running, done: done, total: total, builtAt: textOf_(props.getProperty('builtAt')) };
}

// ---------------------------------------------------------------- setup

function onOpen() {
  SpreadsheetApp.getUi().createMenu('Post-It')
    .addItem('Add a team member…', 'promptAddTeamMember')
    .addItem('Check the connection', 'SETUP')
    .addToUi();
}

/**
 * Standalone setup, for when this script is not bound to a spreadsheet (so there
 * is no Post-It menu). Run it once, with your own name and role Admin, to get
 * the first admin key: it is printed in the execution log and written on the
 * Team tab. Add everyone else from the app (Settings > Team).
 */
function ADD_PERSON() {
  var name       = 'Your Name';
  var role       = 'Admin';           // Admin (assigns postings) | Intern
  var fbAccounts = '';                // FB broker name(s), comma separated; blank = any
  var fbProfileLink = '';             // optional: https://www.facebook.com/...

  var key = addTeamMember_(name, '', role, fbAccounts, fbProfileLink);
  Logger.log('%s (%s) key: %s', name, role, key);
  return key;
}

/** Check that everything this script depends on is reachable. */
function SETUP() {
  requireSeparators_();
  Logger.log('Separators.gs: present.');
  Logger.log('Server version: %s.', SERVER_VERSION);
  Logger.log('Rules: %s.', JSON.stringify(rules_()));
  var properties = listProperties_();
  Logger.log('Directory: %s properties.', properties.length);
  Logger.log('Tracker tab "%s": %s rows.', CONFIG.POSTS_TAB, readRows_(CONFIG.POSTS_TAB, POST_FIELDS).length);
  Logger.log('Team: %s people.', teamRows_().length);
  if (!textOf_(CONFIG.CHECKER_INDEX_CSV_URL).trim()) {
    Logger.log('Checker index: switched off.');
  } else {
    var checker = checkerIndex_(true);
    Logger.log(checker ? 'Checker index: %s listings.' : 'Checker index: could not be read%s.',
               checker ? Object.keys(checker).length : '');
  }
  // Never the secret itself: only whether it is there.
  Logger.log(textOf_(PropertiesService.getScriptProperties().getProperty(PIN_SECRET_PROPERTY)).trim()
    ? 'Location map: PIN_SECRET is set.'
    : 'Location map: no PIN_SECRET. Copy APG GIS\'s into this project\'s Script Properties, under the same name.');
  if (!properties.length) {
    Logger.log('The directory is empty — run BuildDirectory.gs before using the app.');
  }
}

function promptAddTeamMember() {
  var ui = SpreadsheetApp.getUi();
  var name = ui.prompt('Full name').getResponseText();
  if (!name) return;
  var role = ui.prompt('Role: Admin or Intern').getResponseText();
  var fb = ui.prompt('FB broker name: the Facebook account name they post as (comma separated, blank = any)').getResponseText();
  var link = ui.prompt('FB profile link (optional)').getResponseText();
  var key = addTeamMember_(name, '', role, fb, link);
  ui.alert('Key for ' + name + ':\n\n' + key + '\n\nPaste it into their copy of Post-It. It is on the Team tab if you need it again.');
}
