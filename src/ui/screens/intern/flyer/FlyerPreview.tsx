import { useMemo } from 'react';
import { flyerContent, LOOKS } from '@/core/flyer';
import type { PropertyDetail } from '@/core/types';
import { FlyerPage, PAGE_H, PAGE_W, type FlyerModel } from './FlyerPages';
import './Flyer.css';

/**
 * The flyer as Make a flyer would open it, small: the Framed look's first
 * page, from the text Copy takes and the folder's first photos. A picture of
 * what the button makes, not a control; the dialog is where it is changed.
 */
export function FlyerPreview({ detail, text, width = 132 }: { readonly detail: PropertyDetail; readonly text: string; readonly width?: number }) {
  const content = useMemo(() => flyerContent(text, detail), [text, detail]);
  const model: FlyerModel = {
    look: 'framed',
    kind: content.kind,
    deal: content.deal,
    title: content.title,
    place: content.place,
    shortPlace: content.place
      ? content.place
          .split(',')
          .map((p) => p.trim())
          .filter(Boolean)
          .slice(-2)
          .join(', ')
      : null,
    size: content.size,
    sizeLabel: content.sizeLabel,
    lease: content.deal !== 'For sale' ? content.lease : null,
    sale: content.deal !== 'For lease' ? content.sale : null,
    highlights: content.highlights.slice(0, LOOKS.framed.highlights),
    numbers: content.numbers,
    email: content.email,
    facebook: content.facebook,
    virtualOffice: content.virtualOffice,
  };
  const photos = detail.photos
    .slice(0, LOOKS.framed.photos)
    .map((p) => p.thumb || p.url)
    .filter(Boolean);
  const scale = width / PAGE_W;
  return (
    <span className="flyer__scaled flyer-preview" style={{ width, height: PAGE_H * scale }} aria-hidden="true">
      <span style={{ transform: `scale(${scale})` }}>
        <FlyerPage model={model} page={{ type: 'cover', photos }} />
      </span>
    </span>
  );
}
