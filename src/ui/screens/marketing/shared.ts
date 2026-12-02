/**
 * What every Marketing poster shares: its three sizes, and the office's own
 * photos (the same ones Virtual office uses).
 */

const PICS = import.meta.glob<string>('../../../assets/vo/*.jpg', { eager: true, import: 'default' });

/** The office's photos, by name ("coworking-wide"), in name order. */
export const PHOTOS: readonly { readonly id: string; readonly url: string }[] = Object.keys(PICS)
  .map((path) => ({ id: path.split('/').pop()!.replace('.jpg', ''), url: PICS[path]! }))
  .sort((a, b) => a.id.localeCompare(b.id));

/** A photo's picture, or the first photo's when the name is unknown. */
export const photoUrl = (id: string): string => PHOTOS.find((p) => p.id === id)?.url ?? PHOTOS[0]?.url ?? '';

export type Size = 'feed' | 'square' | 'story';

/** Each size as Facebook takes it. A poster is drawn at this size and scaled to fit, so the PNG is what is on screen. */
export const SIZE: Readonly<Record<Size, { readonly w: number; readonly h: number; readonly label: string }>> = {
  feed: { w: 1080, h: 1350, label: 'Feed post · 1080 × 1350' },
  square: { w: 1080, h: 1080, label: 'Square · 1080 × 1080' },
  story: { w: 1080, h: 1920, label: 'Story · 1080 × 1920' },
};
