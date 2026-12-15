/**
 * BuildDirectory.gs writes every property in the library once, one build at a time.
 *
 * A rebuild in December left about 740 listings out of the Directory tab, in
 * two unbroken runs of its queue, every COMMERCIAL SPACE listing among them: a
 * CONTINUE still running from one build carried its place into the next. These
 * race two executions the way the harness can, by starting the second at one
 * of the first's sheet reads.
 */

import { describe, expect, it } from 'vitest';
import { loadProject, type Project } from './harness';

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

function setup() {
  const project = loadProject();
  project.sheets.create(SHEET);
  const names = library(project, LIBRARY);
  project.evaluate(`(CFG.ROOT_FOLDER_ID = '${ROOT}', CFG.SHEET_ID = '${SHEET}', 0)`);
  return { project, names };
}

/** The Property column of the Directory tab, below its headers. */
const written = (project: Project): string[] =>
  project.sheets.book(SHEET).sheet('Directory').show().slice(1).map((row) => row[3]!);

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

/** Each queue read takes `seconds` of the clock, so a CONTINUE runs out of time after about 240 / seconds properties. */
function slow(project: Project, seconds: number): void {
  project.interleave((what) => {
    if (isQueueRead(what)) project.clock.advance(seconds * 1000);
  });
}

/** Runs `then` once, as an execution of its own, at the nth queue read of the outermost execution. */
function atQueueRead(project: Project, nth: number, then: () => void): void {
  let reads = 0;
  project.interleave((what, depth) => {
    if (depth !== 1 || !isQueueRead(what)) return;
    if (++reads === nth) then();
  });
}

describe('BuildDirectory.gs, one build at a time', () => {
  it('writes every property once, in the order it queued them, over several batches', () => {
    const { project, names } = setup();
    project.run('START');
    slow(project, 20);
    runOut(project);

    expect(written(project)).toEqual(names);
    expect(project.properties.get('cursor')).toBe(String(TOTAL));
    expect(project.properties.get('builtAt')).toBeTruthy();
    expect(project.properties.has('lease')).toBe(false);
    expect(project.logs).toContain(`Finished: ${TOTAL} properties written to "Directory".`);
    expect(project.logs.some((l) => l.startsWith('WARNING'))).toBe(false);
  });

  it("stops a CONTINUE left from an older build at its next write, so the new build doesn't lose its start", () => {
    const { project, names } = setup();
    project.run('START');
    project.clock.advance(30_000);
    // Part way through the first build's batch, a rebuild begins (the app's button).
    atQueueRead(project, 40, () => project.run('RESTART'));
    project.fireTriggers();
    project.interleave(null);
    expect(project.logs).toContain('A newer build has started, so this one stops. Nothing more was written.');

    runOut(project);
    expect(written(project)).toEqual(names);
    expect(written(project).filter((n) => n.startsWith('commercial'))).toHaveLength(30);
  });

  it('lets one CONTINUE write at a time: a second leaves it be and tries again a minute later', () => {
    const { project, names } = setup();
    project.run('START');
    project.clock.advance(30_000);
    atQueueRead(project, 10, () => project.run('CONTINUE'));
    project.fireTriggers();
    project.interleave(null);
    expect(project.logs).toContain('Another batch is still writing. Trying again in a minute.');

    runOut(project);
    expect(written(project)).toEqual(names);
  });

  it('lets the later of two rebuilds carry on, and the earlier stop without queueing', () => {
    const { project, names } = setup();
    project.run('START');
    let nested = false;
    project.interleave((what, depth) => {
      if (depth === 1 && !nested && what === 'before _Queue clear') {
        nested = true;
        project.run('RESTART');
      }
    });
    project.run('RESTART');
    project.interleave(null);
    expect(project.logs).toContain('Another rebuild began while this one was scanning. That one carries on.');

    runOut(project);
    expect(written(project)).toEqual(names);
  });

  it('starts no CONTINUE while a rebuild scans, nor after one that stopped before it began writing', () => {
    const { project } = setup();
    project.properties.set('run', `scan:${project.clock.now() - 60_000}:x`);
    project.properties.set('total', '5');
    project.run('CONTINUE');
    expect(project.logs.at(-1)).toBe('A rebuild is scanning the library. It starts writing on its own.');

    project.properties.set('run', `scan:${project.clock.now() - 11 * 60_000}:x`);
    project.run('CONTINUE');
    expect(project.logs.at(-1)).toBe('A rebuild stopped before it began writing. Run RESTART.');
    expect(project.triggers.list()).toEqual([]);
  });

  it('leaves the build that was there to continue when a rebuild cannot open the library', () => {
    const { project, names } = setup();
    project.run('START');
    slow(project, 20);
    project.clock.advance(30_000);
    project.fireTriggers();
    project.interleave(null);
    const part = written(project).length;
    expect(part).toBeGreaterThan(0);
    expect(part).toBeLessThan(TOTAL);

    project.evaluate("(CFG.ROOT_FOLDER_ID = 'gone', 0)");
    project.run('RESTART');
    expect(project.logs).toContain('Could not open the library folder gone.');
    expect(project.triggers.list()).toEqual([]); // RESTART's STOP paused it, as before

    project.evaluate(`(CFG.ROOT_FOLDER_ID = '${ROOT}', 0)`);
    project.run('CONTINUE');
    runOut(project);
    expect(written(project)).toEqual(names);
  });

  it('warns when the tab holds fewer rows than the scan found, and STATUS counts them', () => {
    const { project } = setup();
    project.run('START');
    slow(project, 20);
    project.clock.advance(30_000);
    project.fireTriggers();
    // The place moved on by something else, as the December rebuild's was.
    const part = written(project).length;
    project.properties.set('cursor', String(part + 20));
    runOut(project);
    project.interleave(null);

    expect(written(project)).toHaveLength(TOTAL - 20);
    expect(project.logs).toContain(
      `WARNING: the scan found ${TOTAL} properties, but "Directory" has ${TOTAL - 20} rows. Run VERIFY to see which, then RESTART.`,
    );
    project.run('STATUS');
    expect(project.logs.slice(-2)).toEqual([`${TOTAL} of ${TOTAL} properties written.`, `The "Directory" tab has ${TOTAL - 20} rows.`]);
  });
});
