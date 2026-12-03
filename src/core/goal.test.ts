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
  it('is 4 posts a day, capped at 6', () => {
    expect([DAILY_GOAL, DAILY_CAP]).toEqual([4, 6]);
    expect([0, 1, 3, 4, 6, 7].map(goalState)).toEqual(['none', 'short', 'short', 'met', 'met', 'over']);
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
    expect(goalSentence(0)).toBe('Post 4 listings today. You can post up to 6.');
    expect(goalSentence(2)).toBe("2 more to reach today's goal.");
    expect(goalSentence(4)).toBe('Goal met. You can post up to 2 more today.');
    expect(goalSentence(6)).toBe("Goal met, and today's cap of 6 reached. That's enough for today.");
    expect(goalSentence(7)).toBe("Past today's cap of 6. Post more only if your admin asks.");
  });
});
