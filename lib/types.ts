import type { ColorKey, IconKey } from "./categories";
import type { RepeatKind } from "./recurrence";
import type { ReminderRuleInput, UndoDelete } from "./schemas";

/** Shapes sent from the API to the browser. */

export interface CategoryDto {
  id: string;
  name: string;
  colorKey: ColorKey;
  icon: IconKey;
}

/** One date of one event. A repeating event produces many of these. */
export interface OccurrenceDto {
  id: string;
  date: string;
  title: string;
  allDay: boolean;
  startTime: string | null;
  endTime: string | null;
  location: string;
  repeat: RepeatKind;
  repeatDays: number[];
  category: CategoryDto | null;
  done: boolean;
  /** Reminds every day after the date until it is done */
  untilDone: boolean;
}

export type ReminderStatusDto = "PENDING" | "SENDING" | "SENT" | "SKIPPED" | "FAILED";

export interface ReminderDto {
  id: string;
  eventId: string;
  eventTitle: string;
  date: string;
  at: string;
  status: ReminderStatusDto;
  isSnooze: boolean;
  /** Days after the event, for "Keep reminding until done" */
  followUp: number | null;
  sentVia: string | null;
  error: string | null;
}

export interface EventDetailDto extends OccurrenceDto {
  description: string;
  startDate: string;
  repeatUntil: string | null;
  isFirst: boolean;
  doneAt: string | null;
  rules: ReminderRuleInput[];
  reminders: ReminderDto[];
  notes: NoteSummaryDto[];
}

export interface NoteSummaryDto {
  id: string;
  title: string;
  preview: string;
  noteDate: string | null;
  pinned: boolean;
  color: ColorKey | null;
  tags: string[];
  isPrivate: boolean;
  archived: boolean;
  itemsDone: number;
  itemsTotal: number;
  updatedAt: string;
}

export interface NoteDto extends NoteSummaryDto {
  body: string;
  eventId: string | null;
  event: { id: string; title: string; date: string } | null;
  items: { text: string; done: boolean }[];
}

export interface SettingsDto {
  timezone: string;
  defaultReminderTime: string;
  defaultReminders: ReminderRuleInput[];
  emailMode: "ALWAYS" | "ON_FAILURE";
  weekStart: 0 | 1 | 6;
  chatCanReadNotes: boolean;
  weeklyBackup: boolean;
  backupSentAt: string | null;
  backupError: string | null;
  categories: CategoryDto[];
  emailReady: boolean;
  pushReady: boolean;
  chatReady: boolean;
}

export interface DeviceDto {
  id: string;
  name: string;
  endpoint: string;
  active: boolean;
  createdAt: string;
}

export interface HealthDto {
  lastCheck: string | null;
  stale: boolean;
  devices: number;
  unread: number;
}

export interface HomeDto {
  today: string;
  next: EventDetailDto | null;
  week: OccurrenceDto[];
  /** Past dates of "until done" events that are still open */
  notDone: OccurrenceDto[];
  pinned: NoteSummaryDto[];
  health: HealthDto;
}

export interface CalendarDto {
  events: OccurrenceDto[];
  notes: { id: string; title: string; date: string }[];
}

export interface DraftEventDto {
  title: string;
  date: string;
  startTime: string | null;
  location: string;
}

export interface ChatMessageDto {
  id: string;
  role: "user" | "assistant";
  content: string;
  events: OccurrenceDto[];
  draft: DraftEventDto | null;
  createdAt: string;
}

export interface DeleteResult {
  undo: UndoDelete;
}

/** What a restore adds, and what was already in the app. */
export interface RestoreDto {
  exportedAt: string;
  events: { add: number; same: number };
  notes: { add: number; same: number };
  categories: number;
}
