# Decisions

Numbered so other documents can point at them. Newest last. A decision is recorded when it
was hard to reach, cost something, or will look arbitrary to whoever reads the code next.

---

### D1. The posting text is split on the server, not hidden in the app (Oct 30, 2026)

*Changed by D16:* an intern now gets a separated document's internal section, to read.

An intern's reply from the web app contains no internal text **at all** — not hidden, absent.
The alternative, sending the whole document and collapsing part of it, leaves the owner's
details and the commission sitting in memory on a machine we do not control, one developer
tool away from being read.

### D2. Each person has their own key; the key is the identity (Oct 30, 2026)

The script runs as the Drive owner, so `Session.getActiveUser()` says nothing useful about
who is calling. Identity comes from a key on a private Team tab, resolved to a name and a
role before anything is dispatched. No Google Workspace and no per-user Google sign-in
needed. Revoking somebody is one cell. `Posted By` is taken from the key, so a post cannot
be logged under another name.

This is where Post-It parts company with the checker, which is deliberately anonymous
(its D4, D20). The checker publishes what agents post publicly anyway; Post-It withholds
owner and commission details by role and records who did what.

### D3. The Team tab lives in a private spreadsheet, not the tracker (Oct 30, 2026)

The Team tab holds every person's key. The tracker is open to the whole team, so a key kept
there could be read by anyone who can open it — including a manager's. `ADMIN_SHEET_ID`
names a separate spreadsheet shared with nobody.

### D4. The directory sheet is the index; Drive stays the origin (Oct 30, 2026)

`BuildDirectory.gs` walks Drive nightly and writes one row per listing. The app reads that
sheet, so a search is one read rather than hundreds of Drive calls. But the sheet is only as
fresh as the last rebuild, so **opening a property re-reads its document live**; the sheet's
copy is the fallback, and the reply says which one was used.

### D5. Cut the posting text at whichever marker comes first (Oct 30, 2026)

The documents do not agree on one separator. Across 1,474 listings: `---` in 1,079, `__` in
124, `===` in 93, `━━━` in 45, and a bare heading such as `1 MONTH STANDARD COMMISSION` in
54. The `__` we were told about covers 8%.

So every known marker is checked and the text is cut at the earliest. This occasionally cuts
a line early — a listing advertising "no commission" loses its last line. That is the right
way round: a short post can be fixed, a published owner's phone number cannot. The marker
used is recorded in a `Cut at` column so the result can be audited rather than trusted.

### D6. A document with no separator cannot be copied (Oct 31, 2026)

> **Superseded in part by D15 (Nov 1, 2026).** Such a document is now shown, and can be
> copied after a check, without its flagged lines. What still holds: a missing separator
> is never treated as "safe", and the documents stay a visible queue to fix.

79 of 1,474 documents have no marker of any kind. The check for this existed but only
warned, and a warning stops nobody. It now blocks Copy.

A missing marker does not mean there is nothing private in the document; it means nobody has
separated it yet, and in the real library those are exactly the ones carrying the owner's
mobile number. About 5% of the library is affected, which is the point: an invisible hazard
becomes a visible queue of documents to fix.

### D7. Nothing written to a sheet may be evaluated (Oct 30, 2026)

A `Cut at` label beginning with `=` became `#ERROR!` in 35 rows. The same trap was aimed at
the posting text, where a listing opening `+ 3 bedrooms` would have been evaluated and lost
silently. The output range is formatted as plain text before anything is written.

### D8. A long job hands over to a trigger, and schedules its successor first (Oct 30, 2026)

Apps Script kills a function at six minutes. The directory builder scanned and then called
the writing phase inline, so both shared one execution: the scan used most of it and the
writer was killed before it could write a row **or** schedule its follow-up. A full queue, an
empty sheet, nothing running, and no error to show for it.

The scan now hands over to a trigger, and each batch schedules its successor **before** doing
the work, so a batch that overruns still leaves the run going.

### D9. A folder is a listing when it has no sub-folders, or holds files of its own (Oct 31, 2026)

The library's depth is not fixed: `COMMERCIAL SPACE` goes category → listing type → listing,
while `CONDO / HOUSE AND LOT` goes category → `FOR SALE` → `Lot` → listing. Counting levels
missed 499 listings.

Testing for files alone was too slow — two Drive calls per folder ran the scan past the time
limit. Testing for sub-folders alone lost a listing that keeps its photos in one:
`Taguig, 135 East Tower` vanished and its `Pics (DO NOT POST) - for clients only` folder took
its place as a row. Both tests, with the files probe made only for the few folders that have
sub-folders at all.

A file saved in the wrong place broke this (Dec 16, 2026): one document in `FOR SALE` →
`Condo/House` made that folder a listing and hid the 128 inside it. So a folder that holds
files is still looked into when it is a `For lease` or `For sale` folder, or has two or more
sub-folders named as listings are (a comma and a number, as in `Makati, 120 Ayala`).

### D10. The app is built in Tauri, React and TypeScript (Oct 31, 2026)

Following the IT head's Oct 30 decision that every company system uses this stack, so they
can be joined later. Post-It and the checker are two halves of one job and will be combined.

Post-It had a C# / WPF prototype with 204 tests, never run on Windows. It is kept as a
specification — its tests say what right means — and deleted once the Tauri app passes them.
Moving now costs less than moving the checker does: Post-It has no installed version and no
user data, so there is no period of maintaining two apps.

See [the plan](plans/TAURI-PLAN.md).

### D11. The exclusion list is the checker's (Oct 31, 2026)

Both apps read the same library, so they must agree on what counts as a listing.
`Contents`, `Hiring`, `Sir Mark`, `TV VIDEO`, `VO`, `Virtual Office for posting`, plus the
ones Post-It found for itself. Matched as whole names: the checker matches `VO` as a prefix,
which would also exclude a top-level folder beginning "Vo…".

### D12. The design system is copied from the checker, not shared as a package (Oct 31, 2026)

The two apps must read as one family, and will later sit in one launcher. The
colours, type scale, spacing, motion and focus rule are copied into
`src/theme/tokens.css`. A shared package would keep them in step
automatically, but needs somewhere to live and a release process; a copy is
what was asked for. When the checker changes a token, change it here too.

The discipline that comes with it: gold does exactly four jobs — the brand
word, the one primary button on a screen, what is selected, and keyboard
focus. Everything else is carried by status colour.

### D13. Where the postable text ends is decided in one file (Oct 31, 2026)

`server/Separators.gs` decides it. The directory builder, the web
app's live re-read when a property is opened, and the desktop app all use that
one file unchanged — the app links it at build time, so nothing is run from a
string.

This replaced three implementations, and the reason it had to is the worst
thing found so far. `BuildDirectory.gs` learned the real separators on Oct 30
(D5). `Code.gs`, which re-reads a document live whenever somebody opens a
property, still had the older list from before anyone had looked at the
library. On every document separated by `---`, `__`, `===` or a bar — 93% of
them — the owner's name, mobile number and commission would have been sent to
the intern who opened it. It was never deployed, so nothing leaked. The
checker's D2, "one matcher, linked, never copied", exists to prevent exactly
this.

Neither old list was complete: the library's missed `[Do not post]` and `For
internal use`, the prototype's missed every bare divider. The one file has the
union. Porting it to TypeScript then found six more gaps in it, closed the same
day: a curly apostrophe in "owner’s" (which Google Docs types by default), an
emoji before a heading, the plural "commissions", "call the owner at 0917…",
a heading ending in "line" being taken for a divider, and listing copy such as
"Internal area: 120 sqm" and "Owner financing available" being cut.

Two further rules came with it:

- **An intern is never sent text nobody has separated.** (Superseded by D15:
  now they are, marked `unseparated`, with the risky lines flagged.) Blocking the Copy
  button (D6) is not enough: text on screen can be selected and copied by
  hand. When no separator is found, an intern's reply has an empty
  `publicText` and `withheld: true`; a manager still gets the whole document,
  to fix it.
- **The file is pure ASCII.** Literal characters inside its regexes broke two
  edits, and the file is pasted into the Apps Script editor, where an encoding
  slip would silently corrupt a rule. A test enforces it.

### D14. Two roles: Admin and Intern (Oct 31, 2026)

The owner's decision. The Admin is the person who assigns the postings; everyone else is an
Intern. The old middle role, Manager, is merged into Admin: with a team this size the person
who builds the queues is the person who owns the setup, and a third role only added a column
to every permission check and a way for an admin to lose a screen by being tested for
`'Manager'`.

So every Admin gets Assign, Tracker and Settings. `PERMISSIONS` in `Code.gs` has two entries,
and `roleOf_` reads a Team row that still says `Manager` as Admin, so nobody's row has to be
retyped; the app's `parseRole` does the same with a reply. Anything else, blank included, is
Intern: an unknown role gets the fewest rights, never the most. On screen, a person to ask is
"your admin". The folder `ui/screens/manager` and `canManage` keep their names.

The boundaries in `ROLES.md` are unchanged: the internal section still never reaches an
Intern, and the role is still the key's, never the request's.

### D15. Unseparated documents are shown with a warning (Nov 1, 2026)

**Supersedes part of D6** (and the first rule under D13): a document with no separator is
no longer blocked outright.

The owner's decision. Blocking left about 79 listings, 5% of the library, unpostable
until somebody found time to separate each document, and the screen that blocked them was
confusing: "Copy is blocked: the document has no separator yet", "The document has nothing
above its separator" and "No price found in the public text" at once, about a document
that had a separator problem and a price. The owner would rather the intern read the
document, check it, and post it.

So an unseparated document is shown whole, under one amber notice, "No separator. Check
before posting." The safeguards:

- **Flagged lines are not copied.** The server sends `flaggedLines`: every line that
  `markerKind_` names, or that carries a Philippine mobile or landline number, or mentions an
  owner or a commission (`flaggedLines_` in `Separators.gs`, so the rule lives in the one
  file, D13). The app adds its own flags from the same file, so an app newer than its
  server still marks what it knows. Since D48 the agency's own contact line and the
  standard disclaimer are not flagged. Flagged lines are marked on screen ("Not copied"), not
  selectable, and left out of what Copy copies.
- **A tick before copying.** Copy stays off until the intern ticks "I checked it", once
  per listing.
- **The checks run on what would be copied.** A commission word the flags missed ("3
  percent to whoever closes", "rebate") still blocks Copy, and the screen names its line.
  Sold, the cooldown and a folder with no document still block too.
- **Only on the server's word.** An intern's app shows the text only when the server says
  `unseparated: true`. A reply without it, from a server before v7, is withheld as before,
  and a folder with no document is still `withheld: true`.

The cost is the agent's own number: in an unseparated document it cannot be told from the
owner's, so it is flagged too, and "Contact numbers present" warns. A post missing a contact
number can be fixed; a published owner's number cannot (D5). Separated documents are
unchanged, and the internal section still never reaches an intern (until D16).

### D16. Interns read the internal section, never copy it (Nov 3, 2026)

Part of D1 is reversed: a `property` reply now carries a separated document's `internalText`
to an intern too, and the app shows it folded under a warning, as it does for an Admin. Agents
need the commission and terms to answer a client. It is never copied: Copy takes the public
text only, the section can't be selected, and a copy made from it by hand is cancelled. It is
still never written to disk. An unseparated document is unchanged (D15). The cost: a leaked
intern key can now read internal text. This is step 1 of the plan to join the listing hub,
where an intern is an agent.

### D17. One person, several FB accounts, each with its own profile link (Nov 3, 2026)

An intern may run more than one Facebook account (CJ posts as Cyrus and as Kevs), and each
account has its own profile. The Team tab keeps its columns rather than gaining one per
account: FB Accounts lists the names and FB Profile Link holds one link per line, in the same
order, so an old one-link cell still reads as the first account's. Accounts are edited as rows
of name and link. The weekly target stays per person, not per account.

### D18. Sign in with the Firebase account; no keys in the app (Nov 4, 2026)

Post-It signs in with the same email and password as Alpha Listing Hub. Listings, posts and
queues stay in the Apps Script web app: each call carries the account's sign-in token instead
of a key, Code.gs asks Google's accounts:lookup whose it is (kept five minutes), and finds the
person by the Team tab's Email. The name and role are still the Team tab's, so history matches;
the account's role must agree (agent = Intern, admin or owner = Admin), and a scanner or an
account with no role is turned away. Keys still work on the server, for a copy of the app not
yet updated. The cost: each person's Team tab Email must be their account's email.

### D19. The Firebase account says who you are; the sheets hold the data (Nov 4, 2026)

Amends D18. Signing in needed a Team tab row with the account's email, so an account the
People screen had made could not use Post-It until an admin also typed it into the sheet. Now
the account alone decides: Code.gs reads its name and role from Google's accounts:lookup (the
`role` claim: agent is Intern, admin or owner is Admin; anything else is refused). A Team row with
the same email still lends its name and FB accounts, so Posted By and the history keep matching,
but its Role no longer counts. Listings, posts and queues stay in the sheets. Not changed: a
queue is still given only to an active Intern on the Team tab. (Amended by D31: an active
Admin may be given one too.)

### D20. Never lose a log: kept on this PC, sent again, never twice (Nov 4, 2026)

By the time an intern logs a post it is on Facebook, so a save that fails on the way (no
connection, a timeout, Apps Script busy) used to lose the record. Now it is kept on this PC (the
platform's local store), shown as "n posts waiting to save" with Retry now, and sent again at
sign-in, every five minutes and when the connection comes back, only while the same person is
signed in. A post's Facebook link is its own, so the server takes a second save of a link the
same person already logged as the first one and writes nothing (no new column, which PI-68
would have needed). A retry carries when it was logged, and the server dates the row by it if
that is within the last four days. A refusal (the cooldown, an FB account that isn't yours) is
still shown at once and never kept; one that only comes on a retry is shown until dismissed.

### D21. The team is Firebase's people; the Team tab keeps only FB accounts (Nov 4, 2026)

Amends D19. Signed in by account, Post-It's team is Alpha Listing Hub's people, read with the
admin's sign-in from the hub's `listPeople`: agent is Intern, admin or owner is Admin, and a
scanner or an account with no role is left out. People are added, given roles and turned off on
the hub's People screen only, so Post-It's Add person, Turn off and New key are gone there (the
server refuses them, `hub-people`). The name everywhere is the People screen's: the server keeps
the names `listPeople` last gave, by email, so an intern's own posts are credited under the same
name the admin's screens show. Each person's FB accounts and profile links stay in the sheets,
on the Team tab row with their email (made when there is none). A copy still on a key keeps the
Team tab as before. Queues and logging on someone's behalf take only active people on Firebase.

### D22. Only a post's link, and one post is one person's (Nov 9, 2026)

A logged post must be checkable, so its link has to open that one post: a group post, a page's or
person's post, `permalink.php` or `story.php` with `story_fbid`, `/share/p/`, a photo with `fbid`,
or a Marketplace item, on facebook.com (www, m, web) or fb.com. A profile, a group's front page or
the home page is refused ("not a post's"), and fb.me short links are gone because they hide where
they go. Copies of one link (m. or web., a tracking query, a trailing slash, letter case,
/permalink/ for /posts/) are the same post, so the same post logged again by its poster is still a
repeat, and logged by anyone else is refused with who logged it and when (`link-taken`). Add link
applies the same rules to a pending post. The app checks the link before it asks; the server
checks again. Older rows keep their links; the rules apply to new logs only.

### D23. Spot checks: an admin opens a few of each agent's posts a week (Nov 9, 2026)

Facebook can't be read by a script (logins, private groups), so nothing else confirms a logged
post is up and about the listing logged. Each week the app picks 3 of each agent's Posted posts
with a post's link, dated that week. The pick is a fixed shuffle of the week, the agent and the
post: every admin sees the same posts, agents can't tell which, and a post once checked stays
picked. On the Agents screen, the agent's panel lists them: Open, then Verified, Not found or
Wrong listing. The table's Checks column shows how far the week's check is, and a failure is a red
pill. Results are kept on the admin sheet's own Spot checks tab, one row per post, with who
checked and when: the interns' tracker is not changed, so the owner's sheet keeps its shape.
Checking a post again replaces its result. A web app before v16 has no spot checks, and the
Agents screen goes on without them.

### D25. The FB group is read from the post's link (Nov 10, 2026)

The tracker said which FB account posted, not where. The owner agreed to one more column on
the Posts tab, `FB Group`. It is filled from the link the agent already pastes, so logging
takes no extra step: a group post's link names its group (`groups/apgmain/posts/123`), a
Marketplace item is `Marketplace`, and a page's or person's post, a share link or a photo
leaves it blank. The cell holds the group as the link names it (a short name or a number);
readable names for the numbers are AID-191's, a list the admin keeps. The column is added
after the tab's last one on the first post with a group, as `Due` was on Assignments, so the
owner's own columns keep their order. Rows logged before it stay blank.

### D26. A retry refused for the cooldown goes to the admin (Nov 11, 2026)

A post kept on an agent's PC (D20) is already on Facebook when it is sent again. If, in the
meantime, someone else posted the same listing, the later save falls inside the cooldown. The
cooldown still decides (ROLES.md: nobody posts inside it, admins included): the save is refused
and nothing goes on the tracker. Before, only the agent saw it, on their own PC, in the words
meant for someone about to post, and once dismissed it was gone. Now the server writes it on
the admin sheet's own Refused posts tab, under the same lock as the check, and words the refusal
for a post already made. The admin sees the open ones on the Agents screen, opens each on
Facebook, decides there (take it down or leave it), and marks it handled. There is no "log it
anyway": that would be posting inside the cooldown. Only retries are written: a first try refused
on the spot is seen by the agent at once, and the app already blocks Copy inside the cooldown.
The tracker gets no new tab. A server before v18 doesn't tell the admin, so the app asks the
agent to.

### D27. Copy one photo goes through Rust; Copy separator copies `---` (Nov 11, 2026)

Copy photo (AID-245) puts one listing photo on the clipboard, to paste into a Facebook post
with Ctrl+V. It is a Rust command, `copy_photo`, not the WebView's clipboard: it fetches the
photo exactly as Download photos does (Drive only, a photo's bytes only, a sign-in page said
in words), turns it the way the camera held it (a pasted bitmap carries no EXIF), scales it to
2048 px on its longest side (the largest Facebook keeps; a phone photo is a quarter the size on
the clipboard) and writes it with the same clipboard plugin as Copy. A WebView version written
earlier, never wired to a button, is gone: it fetched through a second path with none of those
checks. HEIC and AVIF photos can't be copied; the message says to download them.

Copy separator (AID-176) is on the "No separator" notice, for admins. It copies `---`, which
1,079 of the 1,474 documents already use, and the marker comes from `Separators.gs`
(`standardSeparator_`, D13), so what is copied is always a marker the cut recognises.

### D28. A WebP photo is saved as a JPG, on the PC only (Nov 11, 2026)

Some listing folders on Drive hold WebP photos, which Facebook's upload box and many people's
tools don't take everywhere. Download photos now saves a WebP as a JPG (quality 92; anything
see-through is laid on white, since a JPG can't be). Only the downloaded copy is converted:
Post-It never writes to Drive, and the file there stays a WebP. The conversion runs in Rust
(`photos.rs`), off the download threads, after the bytes prove it is a WebP: a photo's name on
the server has no extension, so nothing is known before it arrives. Each step of a save is sent
to the window as a `photos-progress` event, tagged with that save's id. While a WebP is being
converted, the photos section says so in the accent colour ("Converting photo 4 of 10 from WebP
to JPG… The file on Drive is not changed."), and the "saved" message says how many were
converted. A WebP that can't be read is left out, with the reason, and the others are saved.
Copy photo already reads WebP (D27).

### D29. Rewording a post is Post-It's own Firebase function, on the hub's Claude key (Nov 11, 2026)

Reword (AID-129) asks Claude (`claude-haiku-5-5`) for a fresh wording of the public text, so
the same listing can be posted again without reading the same. It replaces plan rows PI-93 to
PI-97, which had Apps Script call Claude with a key of its own in Script Properties. Instead,
Post-It has its own `firebase/` folder with one callable function, `paraphrase`, deployed as
the codebase `post-it` beside the hub's `default` (two repos deploying one codebase delete each
other's functions). It uses the hub's `CLAUDE_API_KEY` secret and the hub's limits: it reads
`config/claude` (never writes it), refuses past a person's day or the month, both apps counted
together, and adds each call to `claudeUsage` under the job `paraphrase`. Firestore and Storage
rules stay the hub's; Post-It never deploys them.

Only what Copy would copy is sent: never the internal section, and never a document nobody has
separated (D15), which isn't offered a reword until it is fixed. The reword is shown beside the
original and gets the same pre-post checks; one whose numbers differ from the original's (a
price, a size, a phone) can't be chosen. Copy takes the one the person chooses. The posts log
doesn't yet record which was posted (PI-96's last part).

### D30. Sharing the hub's Firebase: the account is checked on every call (Nov 13, 2026)

Post-It and Alpha Listing Hub share the Firebase project `apr-listing-live`, and will keep
sharing it: the accounts, People, the Claude budget and, later, the listings. Each app keeps its
own repo and its own functions codebase (`post-it` here, `default` in the hub). A check of both
servers against the shared project found three things, fixed here and in the hub together:

- **The account, not only the sign-in.** `paraphrase` read the role saved in the sign-in, which
  lasts up to an hour, so someone turned off on People could go on spending the shared Claude
  budget until it ran out. `caller()` now asks Firebase about the account on every call, as the
  hub's `requireCurrentRole` does: turned off, or signed in before its sign-ins were ended, is
  `unauthenticated`; a role Post-It doesn't allow *now* is `permission-denied`. Every new
  Post-It function uses the same check.
- **One key, two deploys.** Both apps use the secret `CLAUDE_API_KEY`, and a function keeps the
  version it was deployed with. After a new key, Post-It's functions are deployed again too, and
  the old key is revoked only after both are (firebase/README.md).
- **Each app deploys its own functions.** The hub deploys `functions:default` only. Post-It's
  codebase may be added to the hub's `firebase.json` on a PC for the emulator, never committed
  there, and Post-It's functions deploy only from this repo, with `--only functions:post-it`.

Still shared, with no change: Claude's prices are written in both repos (`PRICES` in
`limits.ts` here, the hub's `claude-jobs.ts`), and change together; Post-It reads and writes
the hub's `config/claude`, `claudeUsage` and `users/{uid}.name`, which the hub won't rename
without saying; function names are unique across both apps, so a new one is cleared with the
hub's developer or prefixed (`posting…`).

### D31. An admin may be given a queue (Nov 19, 2026)

Amends D19 (a queue only for an active Intern). The owner's decision, closing `ROLES.md`'s third
open question. An admin may be given a queue of postings, by another admin or by themselves,
and works it as an agent does. Nothing about
the queue changes: the same deadline, the same held-listing rule, Missed on the same day, and
the same posts and checks. The role still decides only what a person may *see and change*; who
may *be given postings* is now everyone active on the team.

- **Server.** `saveQueues` takes an active Admin as it takes an active Intern; anyone else, or
  someone turned off, is still `bad-intern` (the code is kept for older apps). `saveQueue`
  never checked the role. `logPost` already credits an admin's own post to them, and their
  row of the queue follows it. `addLink` (Approved, or a pending post's link) takes the
  row that already has the link, else the newest of the person the app names (`postedBy`),
  so an admin completes their own post, not someone else's of the same listing; a link
  already on any other row is refused, so a second Approved can't move it onto another
  post. Both move the item of the queue the post's day falls in (`addLink`: the completed
  row's Date), none when it's already Posted; a day none of their items of the listing
  covers moves the lowest open one, as before, which may be a later queue's.
- **Assign.** After the agents' cards, a group of the admins' cards, the signed-in admin's
  marked You. Fill queues lists the admins after the agents, none ticked, so filling the
  week's queues gives an admin nothing unless someone ticks them. Until the team is read,
  its list is everyone the tracker mentions, admins perhaps among them, so nobody is ticked
  until the team arrives.
- **My queue.** An admin's sidebar gets My queue, before Find, with its count, while they
  have a queue running or coming, or a post of their own waiting for approval (only My queue
  marks it approved), and while they are on it: an admin who never posts sees no empty
  screen. It is the agent's screen, reading the admin's own rows; after a post made from it,
  it moves on to their next listing. The admin's welcome tour points at it, after Agents,
  only while it is in their sidebar, and its count of steps says so; on a first sign-in it
  starts once their queue is read.
- **Agents.** An admin with a queue in the week shown is a row of the monitor and of the
  Tracker's week, marked Admin, with the same pace, warnings and spot checks; an admin
  without one isn't listed. Records lists an admin as anyone else: once they post in the
  period or a queue of theirs falls due in it (no 0 row for a quiet one).

### D32. Settings for agents; no web app card (Nov 19, 2026)

Amends D14, where Settings was an admin's. The owner's decision. Settings → App loses its Web
app card, for everyone: the link built into the app (shown read-only, with Copy) and the check
of the web app's version, with the steps to deploy. Agents get Settings in their sidebar, after
Find: the App tab's cards alone, Appearance, Reminders and About, with no tabs. An admin's
Settings keeps its four tabs.

- **Nothing new is read.** An agent's Settings asks the server for nothing an admin's tabs do
  (the team, the rules, the directory). The theme and the reminder days are kept on the PC, as
  an admin's are; About shows the app's version and the web app's, as last pinged.
- **A web app that is behind** is said only on the startup screen: to an admin, "deploy a New
  version in Apps Script", as Settings used to say; to an agent, "tell your admin".
- **Errors that pointed at Settings** for the web app link or the key now say to sign in with
  them, or to check the link.

### D33. The flyer, with an optional location map (Nov 25, 2026)

**What.** A listing page offers **Make a flyer** (Alt+F) under the photos, once the text may be
copied. The flyer follows `docs/mockups/flyer.html`: three looks (Framed, Big photo, Light),
page 1 the flyer, then the photos the person picks on more pages (2, 3, 4 or 6 a page), each
1080 × 1350. An optional last page is a satellite map with a red ring around the area.
**Copy page** puts one page on the clipboard; **Save all pages** writes `Flyer 1.png`… next to
the downloaded photos.

**Only the text Copy takes.** The facts (size, prices, place, highlights, contact numbers) are
read from the same text the Copy button takes, so nothing below the line can reach a flyer.
Kind, deal, title and place can be edited in the dialog; nothing edited there is saved.

**The ring, never the spot** (apg-gis `docs/BROCHURE-MAP.md`). The server works the ring out
(`locationRing`) and the app only ever gets the ring. Its centre is APG GIS's public pin for
the listing, worked out with the same `PIN_SECRET`, copied into Post-It's Script Properties, so
the flyer and the APG map never narrow the spot down together. The ring is bigger than the
furthest the pin can be from the listing plus the lot's reach plus 50 m, so the listing is
always inside, never at its centre. The ring's size never depends on the spot itself: it uses APG's furthest move
(220 m, 550 m for a warehouse), not the distance from the spot to the pin, which would tell it. Only city and town names are drawn; the page names the
town and province, and says the address is shared on inquiry.

**Imagery.** Esri World Imagery, as APG GIS's live map, with its credit on the picture. Its
terms for printed and posted marketing pictures are to be checked before flyers with a map go
out; the provider is one line in `src/ui/screens/intern/flyer/locationMap.ts`.

### D34. Pasting a document's text the app can't show (Nov 25, 2026)

**The problem.** An agent opened a listing and saw nothing to copy: the server had no text to
send (a Word file read without the Drive service, no document, or an older server withholding
a document with no separator). The listing could not be posted until an admin fixed it.

**What the agent does now.** The Posting text card offers Open in Drive (the listing's folder;
the agent may be asked for access) and a box to paste the document's text. Pasted text goes
the same way as a document: it is cut at its separator with Separators.gs's own splitter
(D13), so a separator or an "Owner:" heading still keeps everything below it out. With no
separator it is an unseparated document (D15): the app flags the owner and commission lines,
never copies them, runs the checks on what would be copied, and waits for "I checked it".
Reword is offered on it only after the tick, and is sent only what Copy would copy.

**Not kept.** The pasted text lives on that screen only: never saved, never sent to the
server, gone when the listing is closed. The document itself is still the admin's to fix.

**Show me how.** A walkthrough of the box (the `paste` tour). It never starts by itself; its
button glows, as the one next step, until the person has taken or closed it once.

### D35. The virtual office's posts, in the app, when an admin asks (Nov 26, 2026)

**The problem.** Now and then an admin asks for the virtual office to be advertised. Its
ready-made posts sit in Drive, in APR LISTING → "Virtual Office for posting", one folder per
version ("2026 NEW VIRTUAL OFFICE", "2026 V2.0 …"), so an agent had to open Drive to post one.

**What the app does now.** The server reads that folder (`CONFIG.VIRTUAL_OFFICE_FOLDER_ID`)
and adds each folder inside it to the list, after the listings, as category "Virtual Office
for posting" with `onRequest: true`. The folder stays out of the directory and out of the
checker's world (D11): nothing is written to the Directory tab. Find shows them under their own
"Virtual office" chip. One opens like a listing, read from Drive now. Its first document is
written for posting, every line, so it goes out whole: no separator is looked for and no
line is flagged (not D13 or D15), and text pasted for one is kept whole too. Every photo in
the folder and the folders inside it can be downloaded. The category is the one the owner's tracker already
writes in Property type, so a post logged here matches the rows already there.

**Only when asked.** Posting one is optional. An admin asks by highlighting it, which already
puts it at the top of every agent's My queue (1.1.6). Until then an agent's page says "Post
this only when an admin highlights it", and Fill queues and Add leave it out; once
highlighted, they give it out first like any highlighted listing.

**Read only.** A Word file is not converted (converting writes a copy into Drive): its text is
withheld, and the agent can paste it (D34). Videos in the folder are not offered yet.

### D36. Drive links are never posted (Nov 26, 2026)

Some documents end with a link to the listing's Drive folder or a Doc: where the files are
kept, not something for Facebook. The app takes Google Drive, Docs and Photos links out of
the text it shows and copies, and out of text pasted by hand. A line that held only a link, or
a link and its label ("Photos: …"), goes; a link inside a sentence is taken out of it. The
document is never changed. Flagged line numbers are moved to match, so the right lines stay
marked. In Find, the Virtual office chip comes first after All, in its own hue (D35).

### D37. The poster, and a call to action in Copy (Nov 26, 2026)

A fourth look in the Flyer, Poster: a big headline (what it is, in capitals) with the deal and
the place above it, over one photo that fades up into it, and a strip at the bottom with the
numbers, the email and the Facebook page the post names, beside the logo. Feed (1080 x 1350),
Square (1080 x 1080) or Story (1080 x 1920). A price badge is optional and off at first. Like
the flyer, it is made only from the text Copy takes (nothing below the line), so the contacts
are the document's own. It is one picture: no photo pages and no map page. Saved, it is named
"00 Poster.png" so it sorts before the photos in the folder and goes up first.

**Call to action.** Copy can end the post with one line asking for a viewing, when ticked: "Schedule
a site viewing today: message us here, or call the numbers above." It is fixed words only,
never a number or a name, so nothing that was not already in the post goes out. It points at
the numbers only when the post has some, and is not added twice.

### D38. A tour for every screen, and a guide in Help (Nov 26, 2026)

Every screen now has its own short tour, pointing at the real buttons: My queue, Find,
Tracker, Assign, Agents, Records and Settings, as the listing page already had. Each starts
by itself the first time the screen is opened, one at a time and never right after the
welcome tour on the same screen; closing the welcome tour still turns them all off (1.1.7).
Help's Tour this page starts the one for the screen the person is on. Tours stay short:
three steps at most a screen, and the listing tour five (six for admins), each step naming
every button it is about. Related things share a step (the call to action with Copy, the
flyer and poster with the photos, Pending approval with Posted); the step-by-step detail is
in Help's guide.

Help also has a guide, "How do I…": short step-by-step topics for posting, photos, flyers
and posters, the queue and Find, the admin work, and what to do when something goes wrong.
It is searchable, and shows admins the admin topics only. Each topic is a walkthrough (D39).
The Flyer has no tour of its own: it opens as a dialog, which sits above any tour, so the
listing tour and the guide explain it instead.

### D39. Each guide topic is a walkthrough (Nov 26, 2026)

Clicking a topic in Help's guide starts its walkthrough: it goes to the screen the topic
happens on and lights up each button in turn, the way a tour does. The written steps stay
behind Steps, beside the topic. A topic about a listing opens one for the person: the
listing already open, else Next up in My queue, else the first listing in Find, by
clicking its link as they would. It only points: nothing is copied, posted or saved, and
walkthroughs are not kept in the person's tour record. A step whose button is not on the
screen (a listing with no photos, a desktop-only button) is passed over, and a closing
step says where to find it.

### D40. Help is a page (Nov 26, 2026)

Help in the sidebar now opens a Help page, like any other screen, in place of the small
popup: there was too much in it to find things easily. At the top, a search box. Then the
getting-started list and every tour the person has (the welcome tour, and each screen's
own tour for their role), each started from there. Then the guide: topics grouped on the
left, and the open topic on the right with its steps and Show me on screen, which starts
its walkthrough (D39). The open topic is kept in the address (?topic=), so Back returns
to it. Searching hides the list and the tours, so the results come first. Tour this page
is gone: each screen's tour is listed on the page instead.

### D41. A Directory row never stands in for a virtual office post (Nov 27, 2026)

**The problem.** On the live sheet, Find showed the three virtual office posts with "No
separator", which only the Directory's Issues text says. So the Directory still has a row
for each of their folders, though BuildDirectory.gs leaves the folder out (D11): the sheet
was built before it did, or by an older copy. The app keeps the first row of an id: the
Directory's. So the post opened as a listing, its text cut and its lines flagged (not D35),
and without `onRequest` Fill queues treated it as a listing with no separator and skipped it,
even when an admin had highlighted it.

**What the server does now** (`2026-11-27.1`). A Directory row whose folder is one of the
virtual office's posts, or whose category is "Virtual Office for posting", is left out of
the list, and opening its id opens the virtual office's post. Each post is sent once, as the
virtual office has it. A row under that category is left out even when the folder can't be
opened: it is never offered as a listing. Nothing is written to the Directory tab; a
rebuild with the current BuildDirectory.gs drops those rows anyway.

### D42. The flyer fits a virtual office post (Nov 27, 2026)

A virtual office post (D35) is a plan, not a property, so the flyer made for listings said the
wrong things about it: "Virtual office for posting" as the heading, For sale or For lease, a
plain "Price" read as a price to buy, a map it has no position for, and a site viewing to ask
for. For one of its posts the flyer is now headed "Virtual office" (still editable). Its deal
is Now available, Monthly plan or Yearly plan, chosen from what its price says and changeable.
Its first price is the plan's, under "Price"; another plan's price stays a highlight rather
than being lost. It has no size and no map. The contact strip asks them to inquire, and
Copy's call to action asks them to set one up. Everything else is the listing flyer as it was:
the four looks, the photos from its folder, the highlights and the contacts. A price "a year"
is now read as such, for listings too.

### D43. A Word file's text comes from the Directory's copy (Nov 27, 2026)

Once D41 sent the virtual office's own post, a post whose document is a Word file opened
empty, with Copy blocked: the server reads a Word file only by converting a copy, which
writes into Drive, so it never does (D35). The Directory's stale row had its text all along,
because BuildDirectory.gs does convert a temporary copy when the owner rebuilds. So when the
document can't be read live, the server now sends that row's Posting text, whole, as the
post's text (`live: false`), and "Word file" is dropped from its issues, in the list and on
the page, since there is text to post. A rebuild that leaves the folder out (D11) takes that
copy away again: the lasting fix is to save each virtual office document as a Google Doc.
Server version `2026-11-27.2`.

### D44. A Virtual office page for its own designs (Nov 27, 2026)

The virtual office's ready-made posts (D35) are fixed pictures in Drive. Virtual office, in
every sidebar after Find, makes twelve designs from one offer: six feed posts, two stories,
two A4 posters and a brochure's two sides, in the posters' black and gold. The offer starts
as the "2026 V3.0 NEW VIRTUAL OFFICE" document has it (Ortigas, the three plans and their
prices, the numbers and the email) and is edited once, behind Edit, so the designs fill the
page until then. Its photos are the office's own, from the posters, built in; a person can
add their own, which stay on that PC. Copy image puts the chosen design on the clipboard to
paste into a post; Save PNG puts it in Downloads\APG Post-It\Virtual office. Nothing is sent
to the server or written to Drive, and posting stays as D35 has it: when an admin asks.

### D45. Listings are read ahead, and open on what was read (Dec 2, 2026)

Opening a listing waited for the server every time: its text and photos were read only
when it was opened. Now the app reads them ahead. My queue reads Next up first, then the
rest to post, then what waits for a link; it also reads the first three highlighted
listings. Find reads its top five rows once typing has stopped. Pointing at any listing's
link reads it before the rest. At most two reads go to the server at a time, ten at most
for each list, and a listing already kept is never read ahead again. One whose read failed
is left for five minutes. Each read also starts loading its first four thumbnails.

A listing kept shows at once. When it was read more than 30 seconds ago, it is read again
behind what is shown and replaces it only if it changed. A failed read leaves it as it was,
except when the listing is gone. A refresh of the list no longer drops what was read: it
marks it stale, so it still opens at once and is read again. What is kept stays in memory
only, up to 200 listings, and sign-out clears it (D1). Nothing is written or posted.

### D46. Only a complete listing is queued or posted (Dec 3, 2026)

A queue held listings whose document was broken, and an agent found out only on opening
one. Now a listing is complete only when the directory found nothing wrong with it: a
separated Google Doc it could read, with text above the separator, and photos. Anything
else makes it incomplete: no separator, no document, a Word file, a document or folder it
couldn't read, an empty document, or no photos. An incomplete listing is left out of Fill
queues, can't be added in Assign (typed or pasted), isn't Ready in Properties, and is never
Next up. Its page says what to fix; Copy, the paste box and logging the post are off until
the directory is rebuilt without the problem. One queued before it broke stays in the
queue, marked with its problem. The virtual office's posts are never incomplete (D35, D43).

This replaces D15 for a listing the directory flags with no separator: it is no longer
posted after a check. A document whose separator went after the last rebuild is still
shown whole to be checked, as D15 has it, until the next rebuild flags it.

### D47. The directory reads four named folders (Dec 16, 2026)

`BuildDirectory.gs` used to read every top-level folder of the library except a list of ones
to skip, so a new or renamed folder (`ALSGRO - AIDC`, `LOT`, `Sir Mark Marketing`) could put
its sub-folders in the app as listings. It now reads only `CFG.CATEGORIES`: `COMMERCIAL
SPACE`, `CONDO / HOUSE AND LOT`, `OFFICE SPACE` and `WAREHOUSE`, the owner's choice. A new
category has to be added there.

A list to include has its own risk: rename a folder, and its whole category would leave the
app. So a rebuild that finds no listings for one of them replaces nothing, and its log names
the category.

### D48. What every post carries is not flagged (Dec 16, 2026)

Two checks flagged listings that held nothing private, and one let a share through.
Measured over the 1,575 listings in the directory that day.

**A broker's fee the price covers.** The commission check blocked Copy on any "broker's
fee". Three listings said only that the price includes it ("CGT, Doc Stamp, and Broker's
Fee included"), which is a selling point. That plain statement now passes, and only that.
The rule in `checks.ts` is an allow-list, because what it lets through is published:

- The clause (up to a full stop, colon, semicolon, bar or bracket) holds the fee, the word
  that includes it, and the taxes and fees listed beside it ("CGT", "Doc Stamp",
  "government taxes"), with nothing else. Any other word blocks: "not", "applies",
  "shouldered by buyer", "professional fee", a figure.
- The line holds no percentage and no number of months, no figure after the clause, and
  no "not", "plus", "payable" or "account" outside it.
- The line above and the line below give no percentage or number of months, unless that
  line names what else it is a share of ("20% down payment", "2 months deposit"), and the
  line below does not open with a peso amount.
- An agent's fee, a share, a cut, a referral or finder's fee and a commission block as
  before, included or not.

Known limit: "₱50,000 (broker's fee included)" passes, because it reads as the price,
like "Selling Price: ₱21,000,000 (Inclusive of ... broker's fee)".

**The agency's contact line and the disclaimer.** In a document nobody has separated
(D15), 27 of the 58 flagged lines were Alpha Premier's own three numbers or "Property's
availability is upon owner's confirmation", so the post went out without its contact
line. `flaggedLines_` now leaves a line alone when it is one of those and nothing else:
the agency's numbers with, at most, the words that introduce them ("For inquiries and
viewing contact:"), or the disclaimer sentence alone. A line with any other word, digit
or "@" is judged as it always was, so a second number in any form, a name or an email
beside the agency's number still flags it. `markerKind_` is asked first, as before. The
rule is in `Separators.gs`, so the server and the app change together. It has no
`SERVER_VERSION` of its own yet: `Code.gs` reached `2026-12-28.2` without it. Pasting this
`Separators.gs` into Apps Script goes with a new version, in `Code.gs` and in
`src/config.ts`. Until then the server still flags these lines, and the app keeps its flags.

**A share paid to us.** The same count found wording the commission check had always let
through: "₱32,000,000 net to seller (owner pays our 3% from this amount)". "Net to
seller" now blocks as "net to owner" does, and so does a share paid to us ("pays our 3%",
"gives us five percent"). A price that is only "NET", "net of VAT" or "gross" is still
posted, as some sixty lines are. Where a document is cut is unchanged: `markerKind_` does
not know the new wording, so no listing's public text shrinks at its price line.

A first version of the two loosened rules took the agency's numbers and the disclaimer
out of a line and judged the rest, and allowed the fee wherever "included" was near with
no "not". Reviewers got a fee's amount and an owner's name past both in dozens of ways
(a peso amount after "included", the figure on the next line, "subject to owner approval
of Mr Reyes"), which is why both are now "this and nothing else". Their wordings are in
the tests.

### D49. The accounts become Keystone's, behind a switch (Dec 26, 2026)

Post-It is going inside APG Keystone, as a shortcut under Connected systems on its Home, beside
List-It's (the user, Dec 27). Its accounts were List-It's (D18 to D21, D30). On
Dec 24, 2026 List-It moved into Keystone's Firebase project, `apg-keystone` (its D343 to D363).
There the CEO makes one account with one role in Keystone's User Accounts, and List-It's
`keystoneMember` turns that role into the `role` claim Post-It already reads. The old project,
`apr-listing-live`, refuses every List-It function but `listPeople`, so nobody can be added to
Post-It or turned off there any more.

| Keystone role | List-It's claim | In Post-It |
|---|---|---|
| CEO | owner | Admin |
| Staff, IT, HR, Marketing, HR Intern | admin | Admin |
| Intern (before Dec 28, 2026: Accounting Intern, Marketing Intern) | agent | Agent |
| Any other, or not a member | none | Not let in |

The table is List-It's. Post-It sees only the claim, so it can't tell an HR intern from staff.

- **The app** signs in to one project, `ACCOUNTS` in `src/config.ts`: `keystone` since Dec 27, not
  released yet. The wording follows it. The email filled in at sign-in is kept apart from the old
  accounts' one, which Keystone doesn't know. Posts not sent yet go by name, so they carry over.
- **Keystone's shortcut** needs nothing more from Post-It: it finds the installed app by its
  Uninstall key `APG Post-It` with `apg-post-it.exe`, on a Mac by `com.alphapremier.apgpostit`, and
  the releases are public. The shortcut itself is a connector in Keystone's repo, as List-It's is
  (its ADR 0077). Keystone's owner added it on Dec 28, 2026 (Deign86/apg-keystone#167, its ADR
  0091), which does what our #163 did; people have it since Keystone 0.87.0 (Dec 29). Each app signs in by itself, with the same account.
- **Code.gs takes both** (`CONFIG.FIREBASE_PROJECTS`, server `2026-12-26.1`), so it can be deployed
  before the app is out, and copies not yet updated keep working. A sign-in goes only to its own
  project's `listPeople`, and each project's names are kept apart.
- **Post-It's functions** use List-It's database `list-it` in Keystone's project
  (`firebase/functions/src/project.ts`), for the limits, the spending and the names. The copies
  deployed there on Dec 15 use the default database, which holds Keystone's own records: deploy
  over them before any app calls them.

To move everyone, in this order:

1. Deploy Post-It's functions to Keystone's project (firebase/README.md). List-It's owner agreed
   (told Dec 27, 2026) to the database `list-it` and to one set of Claude limits for both apps.
   Deployed Dec 27, 2026. Working: on Dec 29 Caption in Marketing wrote new words in the trial app
   (the user), so the project's default compute account, which the functions run as, needed nothing
   more. Reword can't show it: the app has had none since 1.1.10. From the next deploy they run as
   an account of their own, which has to be made first (D53).
2. The CEO makes each person's Keystone account, with a role: Settings › User Accounts › Make
   account. The Role list starts at Staff, which is an Admin here, so pick the role each time.
   - First, as List-It's owner asked: the 3 marketing people, as Marketing Intern, so agents in
     both apps. Since Dec 28 that role is Intern in Keystone's list (D50); Marketing is an Admin. Not done: on Dec 28 the trial app's Team list had 11 active people, all admins, and
     all 15 agents inactive, Aron among them. The other agents come later. A wrong role is changed
     with Change role…, not a new account.
   - An inactive person there is List-It's old record, with no Keystone account. A new account comes
     in as a second person beside it, and List-It doesn't join the two. Post-It finds people by
     name, so Code.gs `2026-12-28.2` leaves out anyone turned off whose name an active person has.
     Live since Dec 28. The two names must be the same, whatever the capitals.
   - Still open: Keystone's `firestore.rules` let any member read and change its vouchers, billing
     statements and log, whatever the screens show (Keystone's ADR 0072). List-It's owner finds the
     hidden screens enough for now, and didn't say if Keystone's owner was asked.
3. Each person's name in Keystone is the one Post-It has now, from the start: List-It takes it when
   the account is made, and after that it's changed in List-It's Accounts. Queues and Posted By go
   by name, so a different name starts with no history.
4. Paste Code.gs and deploy it as a new version of the same deployment. Before the next step: the
   server until then takes one email a row, and would find nobody's FB accounts in a row with two.
   Done Dec 27, 2026: a row with two emails kept its FB accounts in the app (the user). Done
   again Dec 28 for `2026-12-28.2` (step 2, D50): the interns show in Assign (the user). Pasting
   it, keep the live file's own sheet ids: they are blank here.
5. On the Team tab, add each person's Keystone email to their Email cell, after the old one, with a
   comma between. Don't replace the old one, and don't add a second row: FB accounts go by email,
   and copies not yet updated sign in with the old one. Someone with no row needs none.
   Started Dec 27, one row at a time, by the user.
6. Once everyone who uses Post-It has an account, not only the first 3: release (`ACCOUNTS` is
   already `keystone`). Everyone signs in again, with the Keystone account.
7. When no old copy is left, take `apr-listing-live` out of Code.gs, the app and its CSP, and the
   old emails off the Team tab.

Finish before Feb 2, 2027: List-It's handoff says `apr-listing-live` is on a free trial until then.

Tried Dec 27, 2026: a build with the release's own security rules, signed in with a real Keystone
account, showed the admin screens, the listings and the team (the user). New words in Marketing:
Dec 29 (the user).

To try it again, with a Keystone account: `VITE_FIREBASE=live
VITE_ACCOUNTS=keystone npm run tauri dev`.

### D50. Assign lists every Keystone intern (Dec 28, 2026)

Assign's cards are the agents' alone (by request, Dec 3). With Keystone's accounts (D49), IT and HR
interns come from List-It as admins, so they left Assign, though some of them post. The user chose
to list all interns there: IT, HR, Marketing and Accounting. The CEO and staff are still not listed.

- **Only who may be picked changes.** Everyone's role stays, and so what they may open. An IT or HR
  intern is an admin with a queue, as D31 has it: My queue shows while they have one.
- **How it's known:** List-It's `listPeople` sends each person's Keystone role. Code.gs
  (`2026-12-28.2`) sends `intern: true` with anyone whose role ends in `-intern`, and the app's
  `assignable` counts them with the agents. The old accounts carry no such role, so nothing changes
  for them.
- **Keystone's new roles** (Deign86/apg-keystone#170, in its 0.87.0; List-It's #80, deployed Dec 28):
  CEO, IT, HR, Marketing, Intern and HR Intern. `intern` is an agent in List-It, so listed. HR and Marketing are
  employees, so admins, and not listed: a marketing intern gets Intern, not Marketing. IT keeps
  `it-intern`, so an IT employee is listed too. Someone who has `marketing-intern` keeps working.
- **Elsewhere as before:** the Tracker's daily goals and the Agents page's full list are the agents'
  alone; an admin is on the Agents page in a week they have a queue.

### D51. The same corners as the other APG apps (Dec 28, 2026)

Cards have 12px corners and controls 8px (they were 8 and 6), and what sits inside a control
stays 4px. Keystone, Intern Systems, Attendance, the ID Maker and Branding Studio use the
same three, so a part that looks the same works the same in every APG app. Only the tokens
change. Posters, flyers and the virtual office designs keep their own corners.

### D52. The same type and icons as the other APG apps (Dec 28, 2026)

The interface is set in Poppins, with Orbitron for the product name and the clock, in place
of Manrope and Sora. Text has six sizes: 28 for a big number, 20 for a page title, 16 for
headings and names, 14 for everything else, and 13 or 12 only where a part has no room for
14. Icons are 16px beside words and 20px alone, in one line weight. Every APG app
follows this, so the same thing looks the same in each. The download page follows.
Posters, flyers and the virtual office designs keep their own fonts and sizes.

### D53. Claude is asked through Keystone's server, on Keystone's key (Jan 2, 2027)

Keystone keeps one Claude API key for the company, and the systems it opens use that one for
their AI. So Reword and Marketing no longer use the hub's `CLAUDE_API_KEY` (D29, D30).
`CLAUDE_URL` is now Keystone's function `claudeForSystems`, which takes the same question
Anthropic does, adds the key and passes the answer back. The key never leaves Keystone's server.

In place of a key, the functions sign in with a Google token for the service account they run
as, made for that address alone and good for an hour at most. Keystone answers only the
accounts it names, and stops Post-It at $50 a month. The prompts, the model, the hub's limits in
`config/claude` and the record in `claudeUsage` are as they were, and the app needs no new
version.

Keystone's function is deployed first, then Post-It's. Post-It's functions deployed before this
keep working on the hub's key, so that secret is removed only once Reword works on the new one.
When Keystone's server is down, or its key is removed or out of credit, Reword and new words
say so, and the original can still be posted.

In Keystone's project (D49) the functions run as an account of Post-It's own, `post-it-functions`.
Its default one is Keystone's functions' too, so Keystone doesn't answer it. That account has to be
made, and let in by Deign86/apg-keystone#194, before the next deploy there (firebase/README.md). The
copies there since Dec 27 run on a key of their own and keep working until then.
