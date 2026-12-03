import { planForIntern, planQueues, type PlanForInternInput, type PlanInput } from './planner';
import type { DirectoryRow } from './summary';
import type { Assignment, PostLogEntry } from './types';

const DATE = '2026-11-02';
const RULES = { cooldownDays: 7, repostDueDays: 14 };

function prop(id: string, over: Partial<DirectoryRow> = {}): DirectoryRow {
  return {
    id,
    name: `Listing ${id}`,
    category: 'CONDO',
    listingType: 'FOR SALE',
    subCategory: '',
    photoCount: 3,
    hasIssues: false,
    ...over,
  };
}

function posted(propertyId: string, date: string, over: Partial<PostLogEntry> = {}): PostLogEntry {
  return {
    date,
    time: '09:00',
    type: 'Group post',
    title: `Listing ${propertyId}`,
    status: 'Posted',
    fbAccount: 'APG Homes',
    postLink: 'https://fb.com/1',
    postedBy: 'Jan',
    propertyId,
    ...over,
  };
}

function queuedFor(assignedTo: string, propertyId: string, over: Partial<Assignment> = {}): Assignment {
  return { date: DATE, assignedTo, propertyName: `Listing ${propertyId}`, propertyId, status: 'Not Shared', ...over };
}

function plan(over: Partial<PlanInput>) {
  return planQueues({
    properties: [],
    posts: [],
    assignments: [],
    interns: ['Jan'],
    perIntern: 20,
    date: DATE,
    rules: RULES,
    keepExisting: false,
    ...over,
  });
}

const ids = (items: readonly { propertyId?: string | undefined }[] | undefined) => (items ?? []).map((i) => i.propertyId);

describe('planning queues', () => {
  it('never gives one listing to two interns', () => {
    const properties = Array.from({ length: 50 }, (_, i) => prop(`P${i}`, { category: `C${i % 4}` }));
    const result = plan({ properties, interns: ['Jan', 'Bea', 'Mia'], perIntern: 10 });
    const all = [...result.queues.values()].flatMap((q) => ids(q));

    expect(all).toHaveLength(30);
    expect(new Set(all).size).toBe(30);
    expect(result.shortBy).toBe(0);
  });

  it('skips and counts each reason', () => {
    const properties = [
      prop('sold', { availability: 'Sold' }),
      prop('nosep', { hasIssues: true, issues: 'No separator · No photos' }),
      prop('flagged', { hasIssues: true }), // cannot tell which issue: not skipped
      prop('queued'),
      prop('queued2', { name: 'Queued By Name' }),
      prop('recent'),
      prop('old'),
      prop('fresh', { availability: 'Available' }),
    ];
    const result = plan({
      properties,
      posts: [posted('recent', '2026-10-30'), posted('old', '2026-10-01'), posted('', '2026-11-01', { title: 'queued by name' })],
      assignments: [queuedFor('Bea', 'queued'), queuedFor('Bea', '', { propertyName: 'QUEUED BY NAME' })],
    });

    expect(result.skipped).toEqual([
      { reason: 'sold', count: 1 },
      { reason: 'noSeparator', count: 1 },
      { reason: 'held', count: 2 },
    ]);
    // 1.1.9: one posted three days ago is planned too, after those never posted and the longest unposted.
    expect(ids(result.queues.get('Jan'))).toEqual(['flagged', 'fresh', 'old', 'recent']);
  });

  it("reads BuildDirectory.gs's own Issues wording, in any case, and queues only complete listings (1.1.10)", () => {
    const result = plan({
      properties: [
        prop('sep', { hasIssues: true, issues: 'No separator line — the whole document is treated as postable. Check it. · No photos' }),
        prop('sepUpper', { hasIssues: true, issues: 'NO SEPARATOR LINE — the whole document is treated as postable.' }),
        prop('nodoc', { hasIssues: true, issues: 'No document · No photos' }),
        prop('nodocLower', { hasIssues: true, issues: 'no document' }),
        prop('photos', { hasIssues: true, issues: 'No photos' }),
        prop('empty', { hasIssues: true, issues: 'Document is empty above the separator' }),
        prop('unread', { hasIssues: true, issues: 'Could not read document: Required permissions: https://www.googleapis.com/auth/documents' }),
        prop('word', { hasIssues: true, issues: 'Word file — save it as a Google Doc' }),
        prop('fine', { hasIssues: false, issues: '' }),
        prop('vo', { hasIssues: true, issues: 'Word file — save it as a Google Doc', onRequest: true }),
      ],
      highlighted: new Set(['vo']),
    });

    expect(result.skipped).toEqual([
      { reason: 'noSeparator', count: 2 },
      { reason: 'noDocument', count: 2 },
      { reason: 'wordFile', count: 1 },
      { reason: 'unreadable', count: 1 },
      { reason: 'empty', count: 1 },
      { reason: 'noPhotos', count: 1 },
    ]);
    // The virtual office's post is never incomplete: its words and pictures come from the app.
    expect(ids(result.queues.get('Jan'))).toEqual(['vo', 'fine']);
  });

  it('leaves nothing out for a recent post (1.1.9): the longest unposted first, a pending post counted as a post', () => {
    const result = plan({
      properties: [prop('a'), prop('b')],
      posts: [posted('a', '2026-10-27', { status: 'Pending' }), posted('b', '2026-10-26')],
    });
    expect(result.skipped).toEqual([]);
    expect(ids(result.queues.get('Jan'))).toEqual(['b', 'a']);
  });

  it('puts never-posted first, then the oldest last post, then by name', () => {
    const properties = [
      prop('x1', { name: 'Zeta' }),
      prop('x2', { name: 'Alpha' }),
      prop('x3', { name: 'Mid' }),
      prop('x4', { name: 'Old' }),
      prop('x5', { name: 'Older' }),
    ];
    const posts = [
      posted('x3', '2026-10-01'),
      posted('x4', '2026-09-01'),
      posted('x4', '2026-10-20'), // its latest counts
      posted('x5', '2026-08-01'),
    ];
    const result = plan({ properties, posts });
    expect(ids(result.queues.get('Jan'))).toEqual(['x2', 'x1', 'x5', 'x3', 'x4']);
  });

  it('gives each intern a mix of categories', () => {
    const properties = [
      ...Array.from({ length: 10 }, (_, i) => prop(`a${i}`, { name: `A ${i}`, category: 'CONDO' })),
      ...Array.from({ length: 10 }, (_, i) => prop(`b${i}`, { name: `B ${i}`, category: 'LOT' })),
      ...Array.from({ length: 10 }, (_, i) => prop(`c${i}`, { name: `C ${i}`, category: 'COMMERCIAL' })),
    ];
    const one = plan({ properties, perIntern: 6 });
    expect(ids(one.queues.get('Jan'))).toEqual(['a0', 'b0', 'c0', 'a1', 'b1', 'c1']);

    const three = plan({ properties, interns: ['Jan', 'Bea', 'Mia'], perIntern: 3 });
    for (const queue of three.queues.values()) {
      const categories = new Set(ids(queue).map((id) => id![0]));
      expect(categories.size).toBe(3);
    }
  });

  it('says how short it fell when there are not enough listings', () => {
    const properties = Array.from({ length: 25 }, (_, i) => prop(`P${i}`));
    const result = plan({ properties, interns: ['Jan', 'Bea'], perIntern: 20 });
    const sizes = [...result.queues.values()].map((q) => q.length);

    expect(sizes.reduce((a, b) => a + b, 0)).toBe(25);
    expect(Math.max(...sizes) - Math.min(...sizes)).toBeLessThanOrEqual(1); // shared, not first come
    expect(result.shortBy).toBe(15);
  });

  it('keeps existing queues first and counts them toward the target', () => {
    const properties = Array.from({ length: 10 }, (_, i) => prop(`P${i}`));
    const assignments = [
      queuedFor('Jan', 'P5', { status: 'Posted' }),
      queuedFor('Jan', 'P7'),
      queuedFor('Jan', 'P1', { date: '2026-10-30', status: 'Posted' }), // last week, posted: no effect
    ];
    const kept = plan({ properties, assignments, perIntern: 4, keepExisting: true });
    expect(kept.queues.get('Jan')).toEqual([
      { propertyName: 'Listing P5', propertyId: 'P5', status: 'Posted' },
      { propertyName: 'Listing P7', propertyId: 'P7', status: 'Not Shared' },
      { propertyName: 'Listing P0', propertyId: 'P0' },
      { propertyName: 'Listing P1', propertyId: 'P1' },
    ]);

    // v6: replacing a week's queue replaces its Not Shared items; what was posted stays.
    const replaced = plan({ properties, assignments, perIntern: 4, keepExisting: false });
    expect(replaced.queues.get('Jan')).toEqual([
      { propertyName: 'Listing P5', propertyId: 'P5', status: 'Posted' },
      { propertyName: 'Listing P0', propertyId: 'P0' },
      { propertyName: 'Listing P1', propertyId: 'P1' },
      { propertyName: 'Listing P2', propertyId: 'P2' },
    ]);
    expect(replaced.skipped).toEqual([{ reason: 'held', count: 1 }]);
  });

  it('keeps an older "To post" item as Not Shared, the same thing', () => {
    const properties = [prop('P1'), prop('P2')];
    const old = queuedFor('Jan', 'P1', { status: 'To post' as Assignment['status'] });
    const kept = plan({ properties, assignments: [old], perIntern: 2, keepExisting: true });
    expect(kept.queues.get('Jan')).toEqual([
      { propertyName: 'Listing P1', propertyId: 'P1', status: 'Not Shared' },
      { propertyName: 'Listing P2', propertyId: 'P2' },
    ]);
  });

  it('gives an intern already at the target nothing more', () => {
    const result = plan({
      properties: [prop('a'), prop('b')],
      assignments: [queuedFor('Jan', 'a')],
      perIntern: 1,
      keepExisting: true,
    });
    expect(ids(result.queues.get('Jan'))).toEqual(['a']);
    expect(result.shortBy).toBe(0);
  });

  it('is deterministic whatever order the rows come in', () => {
    const properties = Array.from({ length: 200 }, (_, i) =>
      prop(`P${i}`, { name: `Listing ${i % 37} ${i}`, category: `C${i % 5}` }),
    );
    const posts = Array.from({ length: 100 }, (_, i) => posted(`P${i * 2}`, `2026-0${(i % 9) + 1}-1${i % 10}`));
    const first = plan({ properties, posts, interns: ['Jan', 'Bea', 'Mia'] });
    const again = plan({ properties: [...properties].reverse(), posts: [...posts].reverse(), interns: ['Jan', 'Bea', 'Mia'] });
    expect([...again.queues]).toEqual([...first.queues]);
    expect(again.shortBy).toBe(first.shortBy);
  });

  it('plans 1,500 listings for 20 interns in under half a second', () => {
    const categories = ['CONDO', 'LOT', 'COMMERCIAL SPACE', 'HOUSE AND LOT', 'WAREHOUSE', 'OFFICE'];
    const properties = Array.from({ length: 1500 }, (_, i) =>
      prop(`F${i}`, {
        name: `Sunrise Homes Blk. ${i % 40}, Lt ${i}`,
        category: categories[i % categories.length]!,
        ...(i % 50 === 0 ? { availability: 'Sold' as const } : {}),
        ...(i % 70 === 0 ? { hasIssues: true, issues: 'No separator' } : {}),
      }),
    );
    const posts = Array.from({ length: 8000 }, (_, i) =>
      posted(i % 3 === 0 ? '' : `F${(i * 7) % 1500}`, `2026-${String((i % 10) + 1).padStart(2, '0')}-${String((i % 28) + 1).padStart(2, '0')}`, {
        title: `Sunrise Homes Block ${i % 40} Lot ${(i * 7) % 1500}`,
      }),
    );
    const interns = Array.from({ length: 20 }, (_, i) => `Intern ${i}`);
    const assignments = Array.from({ length: 100 }, (_, i) => queuedFor(interns[i % 20]!, `F${i * 3}`));

    // The fastest of three runs: a busy PC (the whole suite at once, a release build) slows one run, not the planner.
    let took = Infinity;
    let result = plan({ properties, posts, assignments, interns, keepExisting: true });
    for (let run = 0; run < 3; run++) {
      const start = performance.now();
      result = plan({ properties, posts, assignments, interns, keepExisting: true });
      took = Math.min(took, performance.now() - start);
    }

    const all = [...result.queues.values()].flatMap((q) => ids(q));
    expect(new Set(all).size).toBe(all.length);
    // Alone it takes well under 200ms; the whole suite at once has pushed it past 250ms.
    expect(took).toBeLessThan(500);
  });

  it('refuses a date that is not yyyy-MM-dd', () => {
    expect(() => plan({ date: '11/2/2026' })).toThrow();
  });
});

describe('held listings in the plan (v5, weekly in v6)', () => {
  it('skips a listing held in a week not over, by anyone, the intern being planned included, as held', () => {
    const properties = ['A', 'B', 'C', 'D', 'E', 'F', 'G'].map((id) => prop(id));
    const result = plan({
      properties,
      interns: ['Jan'],
      // Wednesday of this week, planning next week.
      week: '2026-11-09',
      date: undefined,
      today: '2026-11-04',
      assignments: [
        queuedFor('Bea', 'A', { date: '2026-11-02' }), // Bea's, this week, still open: held
        queuedFor('Jan', 'B', { date: '2026-11-16' }), // Jan's own, the week after: held
        queuedFor('Bea', '', { propertyName: 'listing c', date: '2026-10-20', status: 'To post' as Assignment['status'] }), // missed: free
        queuedFor('Bea', 'D', { date: '2026-11-02', status: 'Posted' }), // released
        queuedFor('Bea', 'E', { date: '2026-11-03', status: 'Pending' }), // released
        queuedFor('Bea', 'G', { date: '2026-10-30' }), // an old daily row of a week that is over: missed, free
      ],
    });

    expect(result.week).toBe('2026-11-09');
    expect(ids(result.queues.get('Jan'))).toEqual(['C', 'D', 'E', 'F', 'G']);
    expect(result.skipped).toEqual([{ reason: 'held', count: 2 }]);
  });

  it('lets go of a held listing once its Friday has passed', () => {
    const properties = [prop('A')];
    const assignments = [queuedFor('Bea', 'A', { date: '2026-11-02' })];
    const at = (today: string) => ids(plan({ properties, assignments, week: '2026-11-09', date: undefined, today }).queues.get('Jan'));

    expect(at('2026-11-06')).toEqual([]);
    expect(at('2026-11-07')).toEqual(['A']);
  });

  it('skips what is already in anyone\'s queue that week, whatever its status, old daily rows included', () => {
    const properties = [prop('A'), prop('B'), prop('C')];
    const result = plan({
      properties,
      interns: ['Jan'],
      assignments: [
        queuedFor('Bea', 'A', { date: '2026-11-04', status: 'Posted' }),
        queuedFor('Mia', 'B', { date: '2026-11-06', status: 'Pending' }),
      ],
    });

    expect(ids(result.queues.get('Jan'))).toEqual(['C']);
    expect(result.skipped).toEqual([{ reason: 'held', count: 2 }]);
  });

  it("frees the planned intern's own rows for the date when they are replaced, not when kept", () => {
    const properties = [prop('A'), prop('B')];
    const assignments = [queuedFor('Jan', 'A')];

    expect(ids(plan({ properties, assignments, perIntern: 2 }).queues.get('Jan'))).toEqual(['A', 'B']);
    const kept = plan({ properties, assignments, perIntern: 2, keepExisting: true });
    expect(ids(kept.queues.get('Jan'))).toEqual(['A', 'B']);
    expect(kept.skipped).toEqual([{ reason: 'held', count: 1 }]);
  });
});

describe('planForIntern (Assign 20)', () => {
  function forIntern(over: Partial<PlanForInternInput>) {
    return planForIntern({
      properties: [],
      posts: [],
      assignments: [],
      intern: 'Jan',
      count: 20,
      date: DATE,
      rules: RULES,
      ...over,
    });
  }

  const properties = [
    prop('c1', { category: 'CONDO' }),
    prop('c2', { category: 'CONDO' }),
    prop('c3', { category: 'CONDO' }),
    prop('w1', { category: 'WAREHOUSE' }),
    prop('w2', { category: 'Warehouse' }),
    prop('l1', { category: 'LOT' }),
  ];
  const posts = [
    posted('c1', '2026-09-01'),
    posted('w1', '2026-08-01'),
    posted('l1', '2026-10-01'),
    posted('c3', '2026-10-30'), // posted days ago: still planned, last (1.1.9)
  ];

  it('puts never posted first, then the longest since posted, with a mix of categories', () => {
    const picked = forIntern({ properties, posts });

    // Categories by their best listing: CONDO (c2, never), WAREHOUSE (w2, never), LOT.
    expect(ids(picked)).toEqual(['c2', 'w2', 'l1', 'c1', 'w1', 'c3']);
    expect(picked[0]).toEqual({ propertyName: 'Listing c2', propertyId: 'c2' });
  });

  it('takes at most count', () => {
    expect(ids(forIntern({ properties, posts, count: 2 }))).toEqual(['c2', 'w2']);
    expect(forIntern({ properties, posts, count: 0 })).toEqual([]);
  });

  it('takes one category alone, in priority order, compared as names are', () => {
    expect(ids(forIntern({ properties, posts, category: 'warehouse' }))).toEqual(['w2', 'w1']);
    expect(ids(forIntern({ properties, posts, category: 'Condo', count: 1 }))).toEqual(['c2']);
  });

  it('skips held listings, the day\'s other queues, its own queue and what is excluded', () => {
    const picked = forIntern({
      properties,
      posts,
      assignments: [
        queuedFor('Bea', 'c2', { date: '2026-11-10' }), // held by Bea, next week
        queuedFor('Mia', 'w2', { date: '2026-11-05', status: 'Posted' }), // in Mia's queue this week
        queuedFor('Jan', 'l1', { status: 'Pending' }), // already in Jan's queue this week
        queuedFor('Bea', 'w1', { date: '2026-10-26' }), // missed last week: free
      ],
      exclude: [{ propertyName: 'Listing c1' }], // on screen, not saved yet
    });
    expect(ids(picked)).toEqual(['w1', 'c3']);
  });

  it('refuses a date that is not yyyy-MM-dd', () => {
    expect(() => forIntern({ date: '11/2/2026' })).toThrow();
    expect(() => forIntern({ date: undefined, week: undefined })).toThrow();
    expect(() => forIntern({ week: DATE, today: 'today' })).toThrow();
  });

  it('fills to the rules\' perWeek when no count is given, and the old perIntern when that is all there is', () => {
    const many = Array.from({ length: 60 }, (_, i) => prop(`M${i}`));
    expect(forIntern({ properties: many, count: undefined })).toHaveLength(40);
    expect(forIntern({ properties: many, count: undefined, rules: { ...RULES, perWeek: 45 } })).toHaveLength(45);
    expect(forIntern({ properties: many, count: undefined, rules: { ...RULES, perIntern: 12 } })).toHaveLength(12);
    expect(forIntern({ properties: many, count: undefined, rules: { ...RULES, perWeek: 5, perIntern: 12 } })).toHaveLength(5);
  });

  it('plans a listing posted days ago for any week (1.1.9): nothing waits between posts', () => {
    const p = [posted('c1', '2026-10-30')];
    const one = [prop('c1')];
    expect(ids(forIntern({ properties: one, posts: p, week: '2026-11-02', date: undefined, today: '2026-11-02' }))).toEqual(['c1']);
    expect(ids(forIntern({ properties: one, posts: p, week: '2026-11-09', date: undefined, today: '2026-11-02' }))).toEqual(['c1']);
  });
});

describe('the week planned (v6)', () => {
  const properties = [prop('A'), prop('B')];

  it.each([
    ['a Monday', '2026-11-02', '2026-11-02'],
    ['a Wednesday', '2026-11-04', '2026-11-02'],
    ['a Saturday: the next week', '2026-11-07', '2026-11-09'],
    ['a Sunday across a month boundary', '2026-11-01', '2026-11-02'],
    ['a Friday across a month boundary', '2026-10-30', '2026-10-26'],
  ])('reads %s, as `week` or as the old `date`, as its week', (_, day, week) => {
    expect(plan({ properties, week: day, date: undefined }).week).toBe(week);
    expect(plan({ properties, date: day }).week).toBe(week);
  });

  it('prefers `week` to `date`', () => {
    expect(plan({ properties, week: '2026-11-09', date: '2026-11-02' }).week).toBe('2026-11-09');
  });

  it('keeps an intern\'s queue for the week, old daily rows of it included, and leaves other weeks\' alone', () => {
    const assignments = [
      queuedFor('Jan', 'A', { date: '2026-11-04' }), // Wednesday's row, from before v6
      queuedFor('Jan', 'B', { date: '2026-11-09' }), // next week: held, not this week's queue
    ];
    const kept = plan({ properties: [...properties, prop('C')], assignments, perWeek: 3, keepExisting: true });
    expect(kept.queues.get('Jan')).toEqual([
      { propertyName: 'Listing A', propertyId: 'A', status: 'Not Shared' },
      { propertyName: 'Listing C', propertyId: 'C' },
    ]);
    expect(kept.shortBy).toBe(1);
  });

  it("aims for perWeek, else the old perIntern, else the rules'", () => {
    const many = Array.from({ length: 60 }, (_, i) => prop(`M${i}`));
    const size = (over: Partial<PlanInput>) => plan({ properties: many, perIntern: undefined, ...over }).queues.get('Jan')?.length;
    expect(size({})).toBe(40);
    expect(size({ perWeek: 7 })).toBe(7);
    expect(size({ perIntern: 9 })).toBe(9);
    expect(size({ perWeek: 7, perIntern: 9 })).toBe(7);
    expect(size({ rules: { ...RULES, perWeek: 11 } })).toBe(11);
  });
});

describe('highlighted listings (1.1.6)', () => {
  const properties = Array.from({ length: 12 }, (_, i) => prop(`P${i}`, { category: `C${i % 3}` }));

  it('gives them out first, one to each intern in turn, even in their cooldown', () => {
    const result = plan({
      properties,
      // P10 was posted yesterday: in its cooldown.
      posts: [posted('P10', '2026-11-01')],
      interns: ['Jan', 'Bea'],
      perIntern: 3,
      highlighted: new Set(['P10', 'P11']),
    });
    const firsts = [ids(result.queues.get('Jan'))[0], ids(result.queues.get('Bea'))[0]];
    expect(firsts.sort()).toEqual(['P10', 'P11']);
  });

  it('plans one posted yesterday that is not highlighted too (1.1.9)', () => {
    const result = plan({ properties, posts: [posted('P10', '2026-11-01')], perIntern: 12 });
    expect(ids(result.queues.get('Jan'))).toContain('P10');
  });

  it('never gives a highlighted listing out twice, nor one that is sold', () => {
    const sold = [...properties, prop('S1', { availability: 'Sold' })];
    const result = plan({ properties: sold, interns: ['Jan', 'Bea', 'Mia'], perIntern: 2, highlighted: new Set(['P5', 'S1']) });
    const all = [...result.queues.values()].flatMap((q) => ids(q));
    expect(all.filter((id) => id === 'P5')).toHaveLength(1);
    expect(all).not.toContain('S1');
  });

  it('leaves a virtual office post out unless it is highlighted (D35)', () => {
    const withVo = [...properties, prop('VO1', { onRequest: true }), prop('VO2', { onRequest: true })];
    const quiet = plan({ properties: withVo, perIntern: 20 });
    expect(ids(quiet.queues.get('Jan'))).not.toContain('VO1');
    expect(quiet.skipped).toEqual([]);
    const asked = plan({ properties: withVo, perIntern: 20, highlighted: new Set(['VO1']) });
    expect(ids(asked.queues.get('Jan'))[0]).toBe('VO1');
    expect(ids(asked.queues.get('Jan'))).not.toContain('VO2');
  });

  it('puts them first in Add for one intern', () => {
    const items = planForIntern({
      properties,
      posts: [posted('P7', '2026-11-01')],
      assignments: [],
      intern: 'Jan',
      count: 4,
      date: DATE,
      rules: RULES,
      highlighted: new Set(['P7', 'P2']),
    });
    expect(ids(items).slice(0, 2).sort()).toEqual(['P2', 'P7']);
    expect(items).toHaveLength(4);
  });
});
