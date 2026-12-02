/**
 * The manager's screens: Assign, Tracker, Interns, Records and Settings. Presentational, like
 * the components: rows and callbacks come in as props, and nothing here calls
 * platform() or the backend. The arithmetic is core/summary's.
 */
export { AssignScreen, type AssignScreenProps, type QueueSave } from './AssignScreen';
export { RESULT_LIMIT } from './AssignLibrary';
export { DayPicker, type DayPickerProps, type QuickDay } from './DayPicker';
export { InternsScreen, lastPostWords, monitorWeek, type InternsScreenProps } from './InternsScreen';
export {
  AgentSettingsScreen,
  SETTINGS_TABS,
  SettingsScreen,
  settingsTab,
  type SettingsScreenProps,
  type SettingsTab,
} from './SettingsScreen';
export { DayPosts, LIST_LIMIT, TrackerScreen, type TrackerScreenProps } from './TrackerScreen';
export { GoalBar, GoalList, GoalPill } from './DailyGoal';
export { MyTrackerScreen, type MyTrackerScreenProps } from './MyTrackerScreen';
export { RecordsScreen, type RecordsScreenProps } from './RecordsScreen';
export { FillQueues, type FillQueuesProps } from './FillQueues';
