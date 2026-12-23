import { addDays, addMonths, daysInMonth, isLocalDate, makeDate, parts, startOfMonth, weekday, type LocalDate, type LocalTime } from "./dates";

/**
 * Finds a date and a time written in a title, in Bangla, Banglish or English: "Kalke bikal 5 tay dentist".
 * It only makes a suggestion, so a doubtful word is left alone. No AI and no internet are used.
 */
export interface QuickDate {
  date: LocalDate | null;
  time: LocalTime | null;
  /** The title without the date words */
  rest: string;
}

const MONTHS = [
  "january|jan|জানুয়ারি|জানুয়ারি|জানুয়ারী|জানুয়ারী", "february|feb|ফেব্রুয়ারি|ফেব্রুয়ারি|ফেব্রুয়ারী|ফেব্রুয়ারী", "march|mar|মার্চ", "april|apr|এপ্রিল",
  "may|মে", "june|jun|জুন", "july|jul|জুলাই", "august|aug|আগস্ট|অগাস্ট", "september|sept|sep|সেপ্টেম্বর", "october|oct|অক্টোবর",
  "november|nov|নভেম্বর", "december|dec|ডিসেম্বর",
];
const WEEKDAYS = [
  "sunday|robibar|robi ?bar|রবিবার", "monday|s(?:h)?ombar|সোমবার", "tuesday|mongolbar|মঙ্গলবার", "wednesday|budh?bar|বুধবার",
  "thursday|bri(?:h)?(?:o)?s(?:h)?potibar|বৃহস্পতিবার", "friday|s(?:h)?ukrobar|শুক্রবার", "saturday|s(?:h)?onibar|শনিবার",
];
const MONTH = MONTHS.join("|");
const AM = "s(?:h)?okal|সকাল";
const NOON = "dupur|দুপুর";
const AFTERNOON = "bikal|bikel|বিকাল|বিকেল|s(?:h)?ondh?a|সন্ধ্যা";
const NIGHT = "raa?t|রাত";
const PART = `${AM}|${NOON}|${AFTERNOON}|${NIGHT}`;
const TAY = "tay|টায়|টায়";
/** Case endings such as "robibar e", "30 tarikh er". */
const ENDING = "(?:\\s?(?:e|te|er|এ|তে|এর|ে|ের))?";

const word = (source: string) => new RegExp(`(?<![\\p{L}\\p{M}\\p{N}])(?:(?:on|at|by)\\s)?(?:${source})(?![\\p{L}\\p{M}\\p{N}])`, "iu");
const is = (source: string, text: string) => new RegExp(`^(?:${source})$`, "iu").test(text);

type Rule = [RegExp, (m: RegExpMatchArray, today: LocalDate) => LocalDate | null];

/** The next date with this day number. A month without that day is skipped. */
function nextDay(day: number, today: LocalDate): LocalDate | null {
  if (day < 1 || day > 31) return null;
  for (let i = 0; i < 4; i++) {
    const { year, month } = parts(addMonths(startOfMonth(today), i));
    if (day > daysInMonth(year, month)) continue;
    const date = makeDate(year, month, day);
    if (date >= today) return date;
  }
  return null;
}

function dayAndMonth(day: string, name: string, year: string | undefined, today: LocalDate): LocalDate | null {
  const month = MONTHS.findIndex((m) => is(m, name)) + 1;
  // Without a year, 29 February means the next leap year.
  const years = year ? [Number(year)] : Array.from({ length: 9 }, (_, i) => parts(today).year + i);
  return years.map((y) => makeDate(y, month, Number(day))).find((d) => isLocalDate(d) && (year !== undefined || d >= today)) ?? null;
}

const DATES: Rule[] = [
  [word(`day after tomorrow|poro?s(?:h)?u(?:\\s?din)?|পরশু(?:\\s?দিন)?`), (_, today) => addDays(today, 2)],
  [word(`(?:in\\s)(\\d{1,3})\\sdays?|(\\d{1,3})\\s?(?:din|দিন)\\s(?:pore?|পরে?)`), (m, today) => addDays(today, Number(m[1] ?? m[2]))],
  [word(`(\\d{1,2})(?:st|nd|rd|th|ই|শে|লা)?\\s(?:of\\s)?(${MONTH})(?:,?\\s(\\d{4}))?${ENDING}`), (m, today) => dayAndMonth(m[1], m[2], m[3], today)],
  [word(`(${MONTH})\\s(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s(\\d{4}))?`), (m, today) => dayAndMonth(m[2], m[1], m[3], today)],
  [word(`(\\d{1,2})\\s?(?:tarikh?|তারিখ)${ENDING}`), (m, today) => nextDay(Number(m[1]), today)],
  [word(`tomorrow|tmrw|agami\\s?kal(?:ke)?h?|kal(?:ker?)?h?|আগামী\\s?কাল(?:কে)?|কাল(?:কে|কের)?`), (_, today) => addDays(today, 1)],
  [word(`today|aa?j(?:ker?)?h?|আজ(?:কে|কের)?`), (_, today) => today],
  ...WEEKDAYS.map((names, i): Rule => [
    word(`(?:next\\s|agami\\s|আগামী\\s)?(?:${names})${ENDING}`),
    (_, today) => addDays(today, (i - weekday(today) + 7) % 7 || 7),
  ]),
];

const clock = (hour: number, minute: string | undefined): LocalTime | null =>
  hour > 23 || Number(minute ?? 0) > 59 ? null : `${String(hour).padStart(2, "0")}:${minute ?? "00"}`;

/** "5 tay" without morning or evening: 7 to 11 is morning, the rest is afternoon. */
const guess = (hour: number) => (hour >= 7 && hour <= 11 ? hour : hour === 12 ? 12 : hour >= 1 && hour <= 6 ? hour + 12 : hour);

function withPart(part: string, hour: number, minute: string | undefined): LocalTime | null {
  if (hour < 1 || hour > 12) return clock(hour, minute);
  if (is(AM, part)) return clock(hour % 12 || 12, minute);
  if (is(NOON, part)) return clock(hour >= 11 ? hour : hour + 12, minute);
  if (is(AFTERNOON, part)) return hour === 12 ? null : clock(hour + 12, minute);
  // "Rat 1 ta" could mean this night or the next one, so do not guess.
  return hour >= 7 && hour <= 11 ? clock(hour + 12, minute) : null;
}

const TIMES: [RegExp, (m: RegExpMatchArray) => LocalTime | null][] = [
  [word(`(\\d{1,2})(?:[:.](\\d{2}))?\\s?(am|pm)`), (m) => (Number(m[1]) < 1 || Number(m[1]) > 12 ? null : clock((Number(m[1]) % 12) + (m[3].toLowerCase() === "pm" ? 12 : 0), m[2]))],
  [word(`(${PART})(?:\\s?(?:e|er|বেলা|ে|ের))?\\s(\\d{1,2})(?::(\\d{2}))?(?:\\s?(?:${TAY}|ta|টা))?`), (m) => withPart(m[1], Number(m[2]), m[3])],
  [word(`(\\d{1,2})(?::(\\d{2}))?\\s?(?:${TAY})`), (m) => clock(guess(Number(m[1])), m[2])],
  [word(`(\\d{1,2}):(\\d{2})`), (m) => clock(m[1].startsWith("0") ? Number(m[1]) : guess(Number(m[1])), m[2])],
  [new RegExp(`(?<![\\p{L}\\p{M}\\p{N}])at\\s(\\d{1,2})(?![\\p{L}\\p{M}\\p{N}:.])`, "iu"), (m) => clock(guess(Number(m[1])), undefined)],
];

export function readQuickDate(title: string, today: LocalDate, now: LocalTime): QuickDate | null {
  // Bangla digits become 0-9. Each is one character, so positions stay the same.
  let text = title.replace(/[০-৯]/g, (d) => String(d.charCodeAt(0) - 0x09e6));
  let rest = title;

  function take<T>(rules: [RegExp, (m: RegExpMatchArray, today: LocalDate) => T | null][]): T | null {
    for (const [pattern, read] of rules) {
      const m = text.match(pattern);
      const value = m && read(m, today);
      if (!m || !value) continue;
      // The same length of spaces keeps `text` and `rest` in step.
      const blank = (s: string) => s.slice(0, m.index) + " ".repeat(m[0].length) + s.slice(m.index! + m[0].length);
      text = blank(text);
      rest = blank(rest);
      return value;
    }
    return null;
  }

  const time = take(TIMES);
  let date = take(DATES);
  if (!date && !time) return null;
  if (!date && time && time <= now) date = addDays(today, 1);

  rest = rest.replace(/\s+/g, " ").replace(/\s+([,.;:])/g, "$1").replace(/^[\s,.;:–-]+|[\s,;:–-]+$/g, "");
  return { date, time, rest: rest.charAt(0).toUpperCase() + rest.slice(1) };
}
