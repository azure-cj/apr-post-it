import './TitleBar.css';

export interface WindowControlsProps {
  /** Shows Restore in place of Maximize. */
  readonly maximized: boolean;
  readonly onMinimize: () => void;
  readonly onToggleMaximize: () => void;
  /** Asks first: the app shows its confirmation. */
  readonly onClose: () => void;
}

export interface NavControlsProps {
  readonly onBack: () => void;
  readonly onForward: () => void;
  readonly canBack: boolean;
  readonly canForward: boolean;
  /** Reads the screen on show again. */
  readonly onRefresh: () => void;
  readonly refreshing?: boolean | undefined;
  /** The app's zoom: − 100% +. Without it, no zoom control. */
  readonly zoom?: ZoomControlProps | undefined;
}

export interface ZoomControlProps {
  readonly level: number;
  readonly zoomIn: () => void;
  readonly zoomOut: () => void;
  readonly reset: () => void;
  readonly canIn: boolean;
  readonly canOut: boolean;
}

export interface TitleBarProps {
  /** Back, forward and refresh, at the strip's left (signed in). */
  readonly nav?: NavControlsProps | null | undefined;
  /**
   * The brand word, for when there is no sidebar to carry it (before sign-in).
   * Where it leads: absent, no brand is drawn.
   */
  readonly brandHref?: string | undefined;
  /**
   * The window's own minimize, maximize and close, drawn because the desktop
   * window has no frame. Absent in a browser. With them the strip is also what
   * the window is dragged by, and double-clicking it maximizes.
   */
  readonly windowControls?: WindowControlsProps | null | undefined;
}

/**
 * The slim strip across the top of the content: the window's drag region and
 * its controls on the desktop, and the brand word before sign-in. Draws
 * nothing when it would hold nothing (signed in, in a browser).
 */
export function TitleBar({ brandHref, windowControls, nav }: TitleBarProps) {
  if (!windowControls && brandHref === undefined && !nav) return null;
  // Tauri drags the window from an element carrying this attribute itself, not
  // from its children, so the brand link and the buttons stay clickable.
  const drag = windowControls ? { 'data-tauri-drag-region': true } : {};
  const classes = ['titlebar', windowControls ? 'titlebar--framed' : '', brandHref !== undefined ? 'titlebar--branded' : '']
    .filter(Boolean)
    .join(' ');

  return (
    <header className={classes} {...drag}>
      {brandHref !== undefined ? (
        <a className="titlebar__brand brand-word" href={brandHref}>
          <span className="brand-word__company">APG</span> <span className="brand-word__product">Post-It</span>
        </a>
      ) : null}
      {nav ? <NavControls {...nav} /> : null}
      {windowControls ? <WindowControls {...windowControls} /> : null}
    </header>
  );
}

/** Back and forward through the screens seen, and Refresh, as a browser has them. */
export function NavControls({ onBack, onForward, canBack, canForward, onRefresh, refreshing = false, zoom }: NavControlsProps) {
  return (
    <div className="nav-controls" role="group" aria-label="Navigation">
      <button type="button" className="nav-controls__button" aria-label="Back" title="Back (Alt+Left)" onClick={onBack} disabled={!canBack}>
        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false">
          <path d="m14.5 6-6 6 6 6" />
        </svg>
      </button>
      <button
        type="button"
        className="nav-controls__button"
        aria-label="Forward"
        title="Forward (Alt+Right)"
        onClick={onForward}
        disabled={!canForward}
      >
        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false">
          <path d="m9.5 6 6 6-6 6" />
        </svg>
      </button>
      <button
        type="button"
        className={`nav-controls__button nav-controls__button--refresh${refreshing ? ' nav-controls__button--busy' : ''}`}
        aria-label={refreshing ? 'Refreshing' : 'Refresh'}
        aria-busy={refreshing || undefined}
        title="Refresh (F5)"
        onClick={() => {
          if (!refreshing) onRefresh();
        }}
      >
        <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" focusable="false">
          <path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3" />
          <path d="M19.5 4.5v4h-4" />
        </svg>
      </button>
      {zoom ? <ZoomControl {...zoom} /> : null}
    </div>
  );
}

/** − 100% +: the app's zoom. The percentage resets it. */
export function ZoomControl({ level, zoomIn, zoomOut, reset, canIn, canOut }: ZoomControlProps) {
  const percent = `${Math.round(level * 100)}%`;
  return (
    <div className="zoom-control" role="group" aria-label="Zoom">
      <button type="button" className="nav-controls__button zoom-control__step" aria-label="Zoom out" title="Zoom out (Ctrl+−)" onClick={zoomOut} disabled={!canOut}>
        <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" focusable="false">
          <path d="M6 12h12" />
        </svg>
      </button>
      <button
        type="button"
        className="zoom-control__level tabular"
        aria-label={`Zoom ${percent}, reset to 100%`}
        title="Reset to 100% (Ctrl+0)"
        onClick={reset}
      >
        {percent}
      </button>
      <button type="button" className="nav-controls__button zoom-control__step" aria-label="Zoom in" title="Zoom in (Ctrl++)" onClick={zoomIn} disabled={!canIn}>
        <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" focusable="false">
          <path d="M6 12h12" />
          <path d="M12 6v12" />
        </svg>
      </button>
    </div>
  );
}

/**
 * Minimize, maximize or restore, and close, at the window's top-right corner
 * as Windows draws them: 46 by 32, glyphs drawn in 10px. Close turns red on
 * hover, as Windows' does, which is danger, not gold.
 */
export function WindowControls({ maximized, onMinimize, onToggleMaximize, onClose }: WindowControlsProps) {
  return (
    <div className="window-controls" role="group" aria-label="Window">
      <button type="button" className="window-controls__button" aria-label="Minimize" title="Minimize" onClick={onMinimize}>
        <svg viewBox="0 0 10 10" width="10" height="10" aria-hidden="true" focusable="false">
          <path d="M0 5.5h10" />
        </svg>
      </button>
      <button
        type="button"
        className="window-controls__button"
        aria-label={maximized ? 'Restore' : 'Maximize'}
        title={maximized ? 'Restore' : 'Maximize'}
        onClick={onToggleMaximize}
      >
        {maximized ? (
          <svg viewBox="0 0 10 10" width="10" height="10" aria-hidden="true" focusable="false">
            <path d="M0.5 2.5h7v7h-7z" />
            <path d="M2.5 2.5v-2h7v7h-2" />
          </svg>
        ) : (
          <svg viewBox="0 0 10 10" width="10" height="10" aria-hidden="true" focusable="false">
            <path d="M0.5 0.5h9v9h-9z" />
          </svg>
        )}
      </button>
      <button
        type="button"
        className="window-controls__button window-controls__button--close"
        aria-label="Close"
        title="Close"
        onClick={onClose}
      >
        <svg viewBox="0 0 10 10" width="10" height="10" aria-hidden="true" focusable="false">
          <path d="M0.5 0.5l9 9M9.5 0.5l-9 9" />
        </svg>
      </button>
    </div>
  );
}
