// Runs in the page before the app's own code (initScripts in e2e.config.ts). Every page opens at 10:00 on Monday,
// March 9, 2026 in Manila and ticks from there: the same time the server's stand-in keeps (src/server-tests/harness.ts),
// so "today", "this week" and the queue's deadline read the same on every run.
(() => {
  const RealDate = Date;
  const offset = RealDate.parse('2026-03-09T10:00:00+08:00') - RealDate.now();

  class TestDate extends RealDate {
    constructor(...args) {
      if (args.length === 0) super(RealDate.now() + offset);
      else super(...args);
    }

    static now() {
      return RealDate.now() + offset;
    }
  }

  globalThis.Date = TestDate;
})();
