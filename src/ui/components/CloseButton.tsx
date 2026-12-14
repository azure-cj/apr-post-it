import { forwardRef, type ButtonHTMLAttributes } from 'react';
import { Icon } from './Icon';
import './CloseButton.css';

/**
 * The one ✕ that closes something: an overlay, a dialog, a side panel, the tour, a toast
 * (by request, 7 Dec: every close looks and moves the same). A 36 px square with a 20 px
 * cross, muted until hovered; then a gold edge, a soft gold fill, and the cross turns a
 * quarter. Not for removing a row or clearing a search: those keep their own ✕.
 */
export interface CloseButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children' | 'type'> {
  /** What it closes, said to screen readers, e.g. "Close the tour". */
  readonly label: string;
}

export const CloseButton = forwardRef<HTMLButtonElement, CloseButtonProps>(function CloseButton(
  { label, className, title, ...rest },
  ref,
) {
  return (
    <button
      {...rest}
      ref={ref}
      type="button"
      className={['close-button', className].filter(Boolean).join(' ')}
      aria-label={label}
      title={title ?? 'Close'}
    >
      <Icon name="close" size={20} />
    </button>
  );
});
