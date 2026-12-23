export const APP_NAME = "MoneRakho";
export const APP_NAME_BN = "মনে রাখো";
export const DEFAULT_TIMEZONE = process.env.APP_TIMEZONE || "Asia/Dhaka";

/** Reminder rows for repeating events are created this many days ahead. */
export const HORIZON_DAYS = 60;
export const MAX_REMINDERS = 5;
/** The longest "days before" allowed. Must stay below HORIZON_DAYS. */
export const MAX_DAYS_BEFORE = 30;

/** "Keep reminding until done" sends one reminder a day for this many days after the event. */
export const FOLLOW_UP_DAYS = 7;

/** Vercel's free plan checks every 15 minutes. After an hour without a check, warn. */
export const STALE_CHECK_MINUTES = 60;
