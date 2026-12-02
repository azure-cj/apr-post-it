import { describe, expect, it } from 'vitest';
import { DAILY_CAP, DAILY_GOAL, dailyGoals, goalSentence, goalState, postsOn } from './goal';
import type { PostLogEntry } from './types';

const post = (postedBy: string, date: string, status: 'Posted' | 'Pending' = 'Posted'): PostLogEntry => ({
  date,
  time: '09:00',
  type: 'Warehouse',
  title: 'A listing',
  status,
  fbAccount: 'APG Main',
  postLink: '',
  postedBy,
  propertyId: '',
});

const TODAY = '2026-12-02';

describe('the daily goal', () => {
  it('is 6 posts a day, capped at 8', () => {
    expect([DAILY_GOAL, DAILY_CAP]).toEqual([6, 8]);
    expect([0, 1, 5, 6, 8, 9].map(goalState)).toEqual(['none', 'short', 'short', 'met', 'met', 'over']);
  });

  it("counts a person's posts that day, pending ones too, whatever the name's case", () => {
    const posts = [post('Jan', TODAY), post('jan ', TODAY, 'Pending'), post('Jan', '2026-12-01'), post('Mika', TODAY)];
    expect(postsOn(posts, 'Jan', TODAY)).toHaveLength(2);
  });

  it('lists everyone, the furthest from the goal first', () => {
    const posts = [...Array.from({ length: 6 }, () => post('Mika', TODAY)), post('Jan', TODAY), ...Array.from({ length: 9 }, () => post('Bea', TODAY))];
    expect(dailyGoals(['Mika', 'Jan', 'Bea', 'Lea'], posts, TODAY).map((r) => `${r.name} ${r.count} ${r.state}`)).toEqual([
      'Lea 0 none',
      'Jan 1 short',
      'Mika 6 met',
      'Bea 9 over',
    ]);
  });

  it('says what the day asks for now', () => {
    expect(goalSentence(0)).toBe('Post 6 listings today. You can post up to 8.');
    expect(goalSentence(4)).toBe("2 more to reach today's goal.");
    expect(goalSentence(6)).toBe('Goal met. You can post up to 2 more today.');
    expect(goalSentence(8)).toBe("Goal met, and today's cap of 8 reached. That's enough for today.");
    expect(goalSentence(9)).toBe("Past today's cap of 8. Post more only if your admin asks.");
  });
});
