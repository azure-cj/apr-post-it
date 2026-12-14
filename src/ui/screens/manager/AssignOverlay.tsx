import { useLayoutEffect, useRef, type KeyboardEvent, type ReactNode } from 'react';

/**
 * An agent's queue, over the agents' cards instead of a page of its own (by request,
 * 7 Dec): a centred panel that comes out of the card that was clicked and goes back into
 * it on close.
 * Escape, the ✕ or a click on the dimmed cards closes it; focus stays inside while
 * it is open and goes back to the card after. Nothing moves when Windows' "Animation
 * effects" is off.
 */
export interface AssignOverlayProps {
  /** Whose queue: finds their card to grow from and fold back into. */
  readonly name: string;
  /** Leave: the screen decides (it may ask about unsaved changes first). */
  readonly onClose: () => void;
  /** False while changes wait to be saved: then closing asks first, without the fold. */
  readonly animateClose: boolean;
  /** Opened again in place of itself (a Requeue): the dim behind is already there. */
  readonly reopened?: boolean | undefined;
  /** The queue, given the close to put on its ✕. */
  readonly children: (close: () => void) => ReactNode;
}

const EASE = 'cubic-bezier(0.22, 1, 0.36, 1)';
/** Leaving speeds up as it goes, so it gets out of the way. */
const EASE_AWAY = 'cubic-bezier(0.4, 0, 0.7, 0.2)';
/** Listings: out of the card. */
const OPEN_MS = 380;
/** Then the Queue slides out from behind Listings, starting as Listings settles. */
const SLIDE_DELAY = 240;
const SLIDE_MS = 420;
/** Closing: the Queue slides back in, then Listings folds into the card. */
const SLIDE_BACK_MS = 200;
const FOLD_DELAY = 130;
const CLOSE_MS = 220;
/** What's inside each panel settles in once it has nearly landed. */
const INSIDE_DELAY = 170;
const INSIDE_MS = 260;
const INSIDE_STAGGER = 28;
const INSIDE_MAX = 9;

const reducedMotion = (): boolean => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

/** The agent's card in the grid underneath, if it's on screen. */
function cardOf(name: string): HTMLElement | null {
  const wanted = name.trim().toLowerCase();
  for (const card of Array.from(document.querySelectorAll<HTMLElement>('.assign-pick__card'))) {
    const shown = card.querySelector('.assign-pick__name')?.textContent?.trim().toLowerCase();
    if (shown !== wanted) continue;
    const r = card.getBoundingClientRect();
    const onScreen = r.width > 0 && r.bottom > 0 && r.top < window.innerHeight;
    return onScreen ? card : null;
  }
  return null;
}

/**
 * The first panel shrunk onto the card: moved to the card's centre and scaled evenly toward
 * its size. Only transform and opacity move, so the compositor draws it without laying out
 * or repainting the queue on each frame.
 */
function onCard(piece: HTMLElement, card: HTMLElement | null): string {
  if (!card) return 'translateY(14px) scale(0.96)';
  // Measured where it rests, not part-way through a motion.
  piece.getAnimations().forEach((motion) => motion.cancel());
  const p = piece.getBoundingClientRect();
  const c = card.getBoundingClientRect();
  const dx = c.left + c.width / 2 - (p.left + p.width / 2);
  const dy = c.top + c.height / 2 - (p.top + p.height / 2);
  // Evenly, by area, so words never stretch on the way.
  const scale = Math.min(0.85, Math.max(0.4, Math.sqrt((c.width * c.height) / (p.width * p.height))));
  return `translate(${Math.round(dx)}px, ${Math.round(dy)}px) scale(${scale.toFixed(3)})`;
}

/**
 * A later panel tucked behind the first: moved left until its right edge meets the first
 * panel's, so it slides out to the right (by request, 7 Dec). Stacked (narrow window) it
 * simply rises a little instead. Measure before anything starts moving.
 */
function behind(piece: HTMLElement, lead: HTMLElement): string {
  piece.getAnimations().forEach((motion) => motion.cancel());
  const p = piece.getBoundingClientRect();
  const l = lead.getBoundingClientRect();
  if (p.left < l.right - 1) return 'translateY(-12px)';
  return `translateX(${Math.round(l.right - p.right)}px) scale(0.97)`;
}

/** The panels (Listings and Queue, or the one review panel); the frame itself if none. */
function piecesOf(frame: HTMLElement): HTMLElement[] {
  const pieces = Array.from(frame.querySelectorAll<HTMLElement>('.assign-pane'));
  return pieces.length > 0 ? pieces : [frame];
}

/** The first few things in a panel, top to bottom: its head, the bar, the first rows. */
function insideOf(piece: HTMLElement): HTMLElement[] {
  const found = Array.from(
    piece.querySelectorAll<HTMLElement>(
      '.assign-pane__agent, .card__header, .lib-row, .qgroup__title, .assign-queue > li, .done-row, .assign__empty, .assign__waiting',
    ),
  );
  return found.filter((el) => el.offsetParent !== null).slice(0, INSIDE_MAX);
}

/** What's inside a panel rises into place, top to bottom, starting at `from` ms. */
function rise(piece: HTMLElement, from: number): void {
  insideOf(piece).forEach((el, k) => {
    el.animate(
      [
        { transform: 'translateY(8px)', opacity: 0 },
        { transform: 'none', opacity: 1 },
      ],
      { duration: INSIDE_MS, delay: from + k * INSIDE_STAGGER, easing: EASE, fill: 'backwards' },
    );
  });
}

export function AssignOverlay({ name, onClose, animateClose, reopened = false, children }: AssignOverlayProps) {
  const scrimRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const closing = useRef(false);
  const mounted = useRef(true);
  const before = useRef<HTMLElement | null>(null);

  // Open: focus in; Listings comes out of the card, then the Queue slides out of Listings to
  // the right; what's inside each rises into place as it lands.
  useLayoutEffect(() => {
    mounted.current = true;
    const frame = panelRef.current;
    if (!frame) return undefined;
    before.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    (frame.querySelector<HTMLElement>('h1[tabindex="-1"]') ?? frame).focus({ preventScroll: true });
    if (!reducedMotion() && typeof frame.animate === 'function') {
      const [lead, ...rest] = piecesOf(frame);
      if (lead) {
        // Every start measured first, while nothing is moving.
        const fromCard = onCard(lead, cardOf(name));
        const tucked = rest.map((piece) => behind(piece, lead));
        // Reopened at once (a Requeue): the dimmed cards were never uncovered, so they stay dim.
        if (!reopened) {
          scrimRef.current?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: OPEN_MS, easing: EASE });
        }
        lead.animate(
          [
            { transform: fromCard, opacity: 0 },
            { opacity: 1, offset: 0.45 },
            { transform: 'none', opacity: 1 },
          ],
          { duration: OPEN_MS, easing: EASE, fill: 'backwards' },
        );
        rise(lead, INSIDE_DELAY);
        rest.forEach((piece, i) => {
          piece.animate(
            [
              { transform: tucked[i], opacity: 0 },
              { opacity: 1, offset: 0.3 },
              { transform: 'none', opacity: 1 },
            ],
            { duration: SLIDE_MS, delay: SLIDE_DELAY + i * 80, easing: EASE, fill: 'backwards' },
          );
          rise(piece, SLIDE_DELAY + i * 80 + 160);
        });
      }
    }
    return () => {
      mounted.current = false;
      // After the cards underneath are back in reach: then focus returns to the agent's card.
      window.setTimeout(() => {
        // Opened again at once (a Requeue replays the opening): focus stays in the new one.
        if (document.querySelector('.assign-overlay')) return;
        const back = cardOf(name) ?? before.current;
        if (!back?.isConnected) return;
        // Without the focus ring (by request, 7 Dec): it read as a stray edge on the card.
        // It shows again once focus moves on and comes back.
        back.dataset.quietFocus = '';
        back.addEventListener('blur', () => delete back.dataset.quietFocus, { once: true });
        back.focus({ preventScroll: true });
      }, 0);
    };
    // On open only: a new agent is a new overlay (keyed by name).
  }, []);

  const close = () => {
    if (closing.current) return;
    const frame = panelRef.current;
    if (!animateClose || reducedMotion() || !frame || typeof frame.animate !== 'function') {
      onClose();
      return;
    }
    const [lead, ...rest] = piecesOf(frame);
    if (!lead) {
      onClose();
      return;
    }
    closing.current = true;
    // The way in, backwards: the Queue slides back into Listings, then Listings folds into
    // the card. Measured first, while nothing is moving.
    const tucked = rest.map((piece) => behind(piece, lead));
    const toCard = onCard(lead, cardOf(name));
    rest.forEach((piece, i) => {
      piece.animate(
        [
          { transform: 'none', opacity: 1 },
          { opacity: 1, offset: 0.55 },
          { transform: tucked[i], opacity: 0 },
        ],
        { duration: SLIDE_BACK_MS, easing: EASE_AWAY, fill: 'forwards' },
      );
    });
    const foldDelay = rest.length > 0 ? FOLD_DELAY : 0;
    const fold = lead.animate(
      [
        { transform: 'none', opacity: 1 },
        { opacity: 1, offset: 0.35 },
        { transform: toCard, opacity: 0 },
      ],
      { duration: CLOSE_MS, delay: foldDelay, easing: EASE_AWAY, fill: 'forwards' },
    );
    scrimRef.current?.animate([{ opacity: 1 }, { opacity: 0 }], {
      duration: foldDelay + CLOSE_MS,
      easing: EASE,
      fill: 'forwards',
    });
    fold.onfinish = () => {
      onClose();
      // Still here well after (the app kept it open): show it again. Leaving takes a frame or
      // two, so waiting less would flash the panels back before they go.
      window.setTimeout(() => {
        if (!mounted.current) return;
        closing.current = false;
        for (const el of [lead, ...rest, scrimRef.current]) el?.getAnimations().forEach((m) => m.cancel());
      }, 600);
    };
  };

  // Escape closes, unless something inside (a menu, the search, a drag) took it first;
  // Tab goes round inside.
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape' && !event.defaultPrevented) {
      event.preventDefault();
      close();
      return;
    }
    if (event.key !== 'Tab') return;
    const panel = panelRef.current;
    if (!panel) return;
    const stops = Array.from(
      panel.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])'),
    ).filter((el) => el.offsetParent !== null);
    const first = stops[0];
    const last = stops[stops.length - 1];
    if (!first || !last) return;
    if (event.shiftKey && (document.activeElement === first || !panel.contains(document.activeElement))) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  };

  return (
    <div className="assign-overlay" onKeyDown={onKeyDown}>
      <div ref={scrimRef} className="assign-overlay__scrim" aria-hidden="true" onClick={close} />
      <div
        ref={panelRef}
        className="assign-overlay__frame"
        role="dialog"
        aria-modal="true"
        aria-label={`${name}'s queue`}
        tabIndex={-1}
        onClick={(event) => {
          // The clear space between and around the two panels is the dimmed backdrop too.
          const target = event.target as HTMLElement;
          if (!target.closest('.assign-pane, .notice')) close();
        }}
      >
        <div className="assign-overlay__body">
          {children(close)}
        </div>
      </div>
    </div>
  );
}
