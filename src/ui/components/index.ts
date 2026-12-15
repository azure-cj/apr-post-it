/**
 * The component library: the checker's design system as React components.
 * Presentational only: data and callbacks come in as props, and nothing here
 * calls platform(). The rules each one carries are in DESIGN.md §10.
 */
export { Button, type ButtonProps, type ButtonSize, type ButtonVariant } from './Button';
export { Card, type CardProps } from './Card';
export { CheckList, type CheckListProps } from './CheckList';
export { Chip, type ChipProps } from './Chip';
export { CloseButton, type CloseButtonProps } from './CloseButton';
export { EmptyState, type EmptyStateProps } from './EmptyState';
export { FillerRows, type FillerRowsProps } from './FillerRows';
export { Icon, type IconName, type IconProps } from './Icon';
export { MenuButton, type MenuButtonProps } from './MenuButton';
export { Notice, type NoticeProps, type NoticeTone } from './Notice';
export {
  Badge,
  CategoryDot,
  CategoryTag,
  Pill,
  categoryKind,
  categoryLabel,
  type BadgeProps,
  type CategoryKind,
  type CategoryTagProps,
  type PillProps,
  type Tone,
} from './Pill';
export {
  PAGE_SIZE,
  Pagination,
  pageCountOf,
  pageSlots,
  rangeLabel,
  usePaged,
  type PageControl,
  type PageSlot,
  type Paged,
  type PaginationProps,
} from './Pagination';
export { SearchBox, type SearchBoxProps } from './SearchBox';
export { Spinner, type SpinnerProps } from './Spinner';
export { TextInput, type TextInputProps } from './TextInput';
export {
  Toast,
  ToastRegion,
  toastDurations,
  useToasts,
  type ToastItem,
  type ToastProps,
  type ToastTone,
  type Toasts,
} from './Toast';
export {
  Sidebar,
  type SidebarNavItem,
  type SidebarProps,
  type SidebarUser,
} from './Sidebar';
export { NavControls, TitleBar, WindowControls, ZoomControl, type NavControlsProps, type TitleBarProps, type WindowControlsProps, type ZoomControlProps } from './TitleBar';
