/** Names stored in the database. The hex values live in app/globals.css. */
export const COLOR_KEYS = ["green", "pink", "blue", "violet", "red", "amber"] as const;
export type ColorKey = (typeof COLOR_KEYS)[number];

export const ICON_KEYS = [
  "user", "users", "briefcase", "book", "heart", "receipt", "cake", "plane", "home", "star",
] as const;
export type IconKey = (typeof ICON_KEYS)[number];
