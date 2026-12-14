import { normalize } from '@/core/matcher';
import { assignmentPeriod } from '@/core/queues';
import { samePerson } from '@/core/summary';
import type { Assignment, PostLogEntry } from '@/core/types';

/**
 * Only the posts of listings in the poster's own queues (by request, 7 Dec):
 * this week's queue, and any earlier week's, so a listing from a past queue
 * posted late still counts. A post of anything else is left out. A post is a
 * queue's when an Assignments row names the same person, that queue had begun
 * by the post's date, and it is the same listing, as the queue bars match it
 * (summary.lastPostOf): the folder ids agree when both have one, else the names do.
 */
export function queuedPosts(posts: readonly PostLogEntry[], assignments: readonly Assignment[]): PostLogEntry[] {
  const rows = assignments
    .map((row) => ({ row, period: assignmentPeriod(row), name: normalize(row.propertyName) }))
    .filter((r) => r.period !== undefined && r.row.assignedTo.trim() !== '');
  return posts.filter((post) => {
    const title = normalize(post.title);
    const id = post.propertyId.trim();
    return rows.some(({ row, period, name }) => {
      if (!period || post.date < period.start) return false;
      if (!samePerson(row.assignedTo, post.postedBy)) return false;
      const rowId = row.propertyId.trim();
      return id !== '' && rowId !== '' ? id === rowId : title === name;
    });
  });
}
