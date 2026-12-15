/**
 * Marketing › Hiring: the intern job posts, one per role, each with its
 * caption and the words its posters use. An admin edits a role once and the
 * caption and every poster follow, as on Virtual office. The HR caption is the
 * one HR posts; the others are written in the same voice.
 */

export type RoleKey = 'marketing' | 'it' | 'hr';

export interface Role {
  readonly key: RoleKey;
  /** On the switch and the posters: "Marketing Interns". */
  title: string;
  /** The caption's first line, and the posters' headline. */
  headline: string;
  /** Who we are looking for. */
  intro: string;
  /** The emoji before the highlight line. */
  emoji: string;
  /** What they get. */
  highlight: string;
  /** What they will do, one per line: three show on the posters. */
  tasks: string;
  /** Its own hashtag, with the shared ones. */
  tag: string;
}

export interface Shared {
  email: string;
  location: string;
  schedule: string;
  closing: string;
  /** What every intern gets, one per line: three show on the posters. */
  perks: string;
  photo: string;
  hashtags: boolean;
  /** Two or more roles in one post (15 Dec): its first line, in capitals. */
  togetherHeadline: string;
  /** Two or more roles: what every intern gets, as a sentence. */
  togetherHighlight: string;
}

export const ROLES: Record<RoleKey, Role> = {
  marketing: {
    key: 'marketing',
    title: 'Marketing Interns',
    headline: 'Launch your marketing career with us!',
    intro: 'Alpha Premier Realty is looking for creative Marketing interns for social media, content creation, graphic design, and advertising!',
    emoji: '📣',
    highlight: 'Create campaigns for real properties, grow your portfolio, learn from a supportive team, and receive a monthly allowance!',
    tasks: 'Social media and content\nGraphic design and video\nAds for real property listings',
    tag: '#MarketingIntern',
  },
  it: {
    key: 'it',
    title: 'IT Interns',
    headline: 'Level up your tech career with us!',
    intro: 'Alpha Premier Realty is looking for IT interns who enjoy building and fixing things: web and app development, IT support, and systems!',
    emoji: '💻',
    highlight: 'Work on real projects, sharpen your tech skills, learn from a supportive team, and receive a monthly allowance!',
    tasks: 'Web and app development\nIT support and systems\nData and automation',
    tag: '#ITIntern',
  },
  hr: {
    key: 'hr',
    title: 'HR Interns',
    headline: 'Start your career journey with us!',
    intro: 'Alpha Premier Realty is looking for passionate interns in Marketing, Advertising, HR, and Office Administration!',
    emoji: '✨',
    highlight: 'Gain hands-on experience, enhance your skills, work with a supportive team, and receive a monthly allowance!',
    tasks: 'Recruitment and onboarding\nEmployee records and files\nOffice administration',
    tag: '#HRIntern',
  },
};

export const SHARED: Shared = {
  email: 'hrjheane@gmail.com',
  location: 'Tektite East Tower, Ortigas Center, Pasig City',
  schedule: 'Monday to Friday, 8:00 AM – 5:00 PM',
  closing: 'Limited slots available. Apply now!',
  perks: 'Hands-on experience\nA supportive team\nMonthly allowance',
  photo: 'coworking-sign',
  hashtags: false,
  togetherHeadline: "We're hiring interns!",
  togetherHighlight: 'Gain hands-on experience, enhance your skills, work with a supportive team, and receive a monthly allowance!',
};

export const ORDER: readonly RoleKey[] = ['marketing', 'it', 'hr'];

export const lines = (text: string, max = 3): string[] =>
  text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .slice(0, max);

/** "Marketing Interns" → "Marketing". */
export const roleName = (role: Role): string => role.title.replace(/\s*interns?\s*$/i, '').trim() || role.title;

/** "a", "a and b", "a, b and c". */
const and = (items: readonly string[]): string =>
  items.length < 2 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;

/** The roles a post is for, in the switch's order: "Marketing Interns", or "Marketing and IT Interns". */
export function rolesTitle(picked: readonly Role[]): string {
  if (picked.length === 1) return picked[0]!.title;
  return `${and(picked.map(roleName))} Interns`;
}

/** A task as it reads mid-sentence: "Ads for listings" → "ads for listings", "IT support" stays. */
const midSentence = (task: string): string => (/^[A-Z][a-z]/.test(task) ? task.charAt(0).toLowerCase() + task.slice(1) : task);

/** One post for two or more roles (15 Dec): who we want, a line of tasks per role, then what every role shares. */
function togetherCaption(picked: readonly Role[], shared: Shared): string {
  const parts = [
    shared.togetherHeadline.toUpperCase(),
    `Alpha Premier Realty is looking for ${and(picked.map(roleName))} interns!`,
    picked
      .map((r) => {
        const name = `${r.emoji} ${roleName(r)}`.trim();
        const tasks = lines(r.tasks).map(midSentence);
        return tasks.length ? `${name}: ${and(tasks)}.` : name;
      })
      .join('\n'),
    shared.togetherHighlight.trim() ? `🎁 ${shared.togetherHighlight}` : '',
    `📩 Send your resume to ${shared.email}`,
    `📍 Office Location: ${shared.location}\n🕑 Work Schedule: ${shared.schedule}`,
    shared.closing,
  ];
  if (shared.hashtags) parts.push(`#WeAreHiring #Internship ${picked.map((r) => r.tag).join(' ')} #OrtigasCenter #AlphaPremierRealty`);
  return parts.filter((p) => p.trim()).join('\n\n');
}

/** The words to post for the roles picked: one role as HR writes it, or two or more in one post. */
export function captionFor(picked: readonly Role[], shared: Shared): string {
  return picked.length === 1 ? caption(picked[0]!, shared) : togetherCaption(picked, shared);
}

/** The words to post, as HR writes them. */
export function caption(role: Role, shared: Shared): string {
  const parts = [
    role.headline.toUpperCase(),
    role.intro,
    `${role.emoji} ${role.highlight}`,
    `📩 Send your resume to ${shared.email}`,
    `📍 Office Location: ${shared.location}\n🕑 Work Schedule: ${shared.schedule}`,
    shared.closing,
  ];
  if (shared.hashtags) parts.push(`#WeAreHiring #Internship ${role.tag} #OrtigasCenter #AlphaPremierRealty`);
  return parts.filter((p) => p.trim()).join('\n\n');
}
