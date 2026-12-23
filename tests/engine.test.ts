import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Needs a separate PostgreSQL database with the migrations applied:
 *   TEST_DATABASE_URL=postgresql://… npm test
 * Every table in it is emptied. Without the variable these tests are skipped.
 */
const url = process.env.TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;

const { db } = await import("@/lib/db");
const events = await import("@/lib/events");
const notes = await import("@/lib/notes");
const { runReminders } = await import("@/lib/reminders/run");
const { runTool } = await import("@/lib/ai/tools");
const { getSettings } = await import("@/lib/settings");
const { sendBackup } = await import("@/lib/weekly-backup");
const { eventInput } = await import("@/lib/schemas");
const { toIcs } = await import("@/lib/ics");
const { exportData, previewRestore, readCopy, restoreCopy } = await import("@/lib/backup");

const at = (iso: string) => new Date(iso);
const dhaka = (date: string, time: string) => new Date(`${date}T${time}:00+06:00`);
const days = (daysBefore: number) => ({ kind: "DAYS" as const, daysBefore });
const input = (more = {}) =>
  eventInput.parse({ title: "Rafi's wedding", startDate: "2026-12-30", allDay: false, startTime: "19:00", reminders: [days(2), days(1)], ...more });

function senders({ push = true, email = true } = {}) {
  return {
    push: vi.fn(async (_content: { title: string; body: string }, _ttl: number) => ({
      accepted: push ? 1 : 0, devices: 1, error: push ? undefined : "Push service answered 500",
    })),
    email: vi.fn(async (_content: { subject: string }) => (email ? null : "Email failed")),
  };
}

describe.skipIf(!url)("reminder engine", () => {
  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: dhaka("2026-12-22", "12:00") });
    await db.$executeRawUnsafe(
      `TRUNCATE "Event","Note","Reminder","ReminderRule","EventException","EventDone","ChecklistItem","CronRun","WeeklySummary","ChatMessage","PushDevice" CASCADE`,
    );
    await db.settings.update({
      where: { id: 1 }, data: { emailMode: "ALWAYS", chatCanReadNotes: false, defaultReminderTime: "09:00", remindersSeenAt: at("2026-01-01"),
        weeklyBackup: false, backupSentAt: null, backupTriedAt: null, backupError: null },
    });
  });
  afterAll(() => db.$disconnect());

  const pending = async (id: string) =>
    (await db.reminder.findMany({ where: { eventId: id, status: "PENDING" }, orderBy: { remindAt: "asc" } })).map((r) => r.remindAt.toISOString());
  const status = async () => (await db.reminder.findMany({ orderBy: { remindAt: "asc" } })).map((r) => r.status);

  it("sends the main example: 28 and 29 December at 9:00 AM", async () => {
    await events.createEvent(input());
    const s = senders();

    await runReminders("test", dhaka("2026-12-28", "08:59"), s);
    expect(s.push).not.toHaveBeenCalled();

    await runReminders("test", dhaka("2026-12-28", "09:00"), s);
    await runReminders("test", dhaka("2026-12-28", "09:15"), s);
    expect(s.push).toHaveBeenCalledTimes(1);
    expect(s.push.mock.calls[0][0]).toMatchObject({ title: "Rafi's wedding, in 2 days", body: "Wed 30 Dec, 7:00 PM" });

    await runReminders("test", dhaka("2026-12-29", "09:02"), s);
    expect(s.push).toHaveBeenCalledTimes(2);
    expect(s.push.mock.calls[1][0].title).toBe("Rafi's wedding, tomorrow");
    expect(s.email).toHaveBeenCalledTimes(2);
    expect(await status()).toEqual(["SENT", "SENT"]);
  });

  it("sends once when many schedulers run at the same moment", async () => {
    for (let i = 0; i < 20; i++) await events.createEvent(input({ title: `Event ${i}`, reminders: [days(2)] }));
    const s = senders();
    await Promise.all(Array.from({ length: 6 }, () => runReminders("test", dhaka("2026-12-28", "09:00"), s)));
    expect(s.push).toHaveBeenCalledTimes(20);
    expect(new Set(s.push.mock.calls.map(([c]) => c.title)).size).toBe(20);
  });

  it("tries again on the next check when push and email both fail", async () => {
    await events.createEvent(input({ reminders: [days(1)] }));
    await runReminders("test", dhaka("2026-12-29", "09:00"), senders({ push: false, email: false }));
    const [row] = await db.reminder.findMany();
    expect(row).toMatchObject({ status: "PENDING", attempts: 1 });
    expect(row.lastError).toContain("Push service answered 500");

    await runReminders("test", dhaka("2026-12-29", "09:15"), senders({ push: false }));
    expect(await db.reminder.findFirst()).toMatchObject({ status: "SENT", sentVia: "email" });
  });

  it("marks a reminder failed when nothing worked before the event", async () => {
    await events.createEvent(input({ reminders: [days(1)] }));
    await runReminders("test", dhaka("2026-12-29", "09:00"), senders({ push: false, email: false }));
    await runReminders("test", dhaka("2026-12-30", "19:00"), senders());
    expect(await status()).toEqual(["FAILED"]);
  });

  it("sends late after an outage, once, with the right number of days", async () => {
    await events.createEvent(input());
    const s = senders();
    await runReminders("test", dhaka("2026-12-29", "15:00"), s);
    expect(s.push).toHaveBeenCalledTimes(1);
    expect(s.push.mock.calls[0][0].title).toBe("Rafi's wedding, tomorrow");
    expect(await status()).toEqual(["SKIPPED", "SENT"]);
  });

  it("never sends after the event", async () => {
    await events.createEvent(input());
    const s = senders();
    await runReminders("test", dhaka("2026-12-30", "20:00"), s);
    expect(s.push).not.toHaveBeenCalled();
    expect(await status()).toEqual(["SKIPPED", "SKIPPED"]);
  });

  it("sends email only on failure when that is chosen", async () => {
    await db.settings.update({ where: { id: 1 }, data: { emailMode: "ON_FAILURE" } });
    await events.createEvent(input());
    const good = senders();
    await runReminders("test", dhaka("2026-12-28", "09:00"), good);
    expect(good.email).not.toHaveBeenCalled();
    const bad = senders({ push: false });
    await runReminders("test", dhaka("2026-12-29", "09:00"), bad);
    expect(bad.email).toHaveBeenCalledTimes(1);
  });

  it("frees a reminder when the server died while sending", async () => {
    await events.createEvent(input({ reminders: [days(1)] }));
    await db.reminder.updateMany({ data: { status: "SENDING", claimedAt: dhaka("2026-12-29", "09:00") } });
    const s = senders();
    await runReminders("test", dhaka("2026-12-29", "09:05"), s);
    expect(s.push).not.toHaveBeenCalled();
    await runReminders("test", dhaka("2026-12-29", "09:15"), s);
    expect(s.push).toHaveBeenCalledTimes(1);
  });

  it("moves reminders with the event, and removes them on delete", async () => {
    const { id } = await events.createEvent(input());
    await events.updateEvent(id, "future", "2026-12-30", input({ startDate: "2027-01-05" }));
    expect(await pending(id)).toEqual(["2027-01-03T03:00:00.000Z", "2027-01-04T03:00:00.000Z"]);
    const undo = await events.deleteEvent(id, "future", "2027-01-05");
    expect(await pending(id)).toEqual([]);
    await events.undoDeleteEvent(id, undo);
    expect(await pending(id)).toHaveLength(2);
  });

  it("keeps a reminder that is due when the event is edited in the same minute", async () => {
    const { id } = await events.createEvent(input());
    vi.setSystemTime(dhaka("2026-12-28", "09:05"));
    await events.updateEvent(id, "future", "2026-12-30", input({ location: "Gulshan" }));
    const s = senders();
    await runReminders("test", dhaka("2026-12-28", "09:10"), s);
    expect(s.push.mock.calls[0][0].body).toContain("Gulshan");
  });

  it("does not repeat a sent reminder after an edit", async () => {
    const { id } = await events.createEvent(input());
    const s = senders();
    await runReminders("test", dhaka("2026-12-28", "09:00"), s);
    vi.setSystemTime(dhaka("2026-12-28", "10:00"));
    await events.updateEvent(id, "future", "2026-12-30", input({ title: "New title" }));
    await runReminders("test", dhaka("2026-12-28", "10:15"), s);
    expect(s.push).toHaveBeenCalledTimes(1);
    expect(await pending(id)).toEqual(["2026-12-29T03:00:00.000Z"]);
  });

  it("creates reminders far ahead for one-time events, and extends repeating ones", async () => {
    const far = await events.createEvent(input({ startDate: "2027-11-20", reminders: [days(1)] }));
    expect(await pending(far.id)).toEqual(["2027-11-19T03:00:00.000Z"]);

    const bill = await events.createEvent(input({ title: "Internet bill", startDate: "2027-01-05", repeat: "MONTHLY", reminders: [days(1)] }));
    const before = (await pending(bill.id)).length;
    await runReminders("test", dhaka("2027-06-01", "09:00"), senders());
    await runReminders("test", dhaka("2027-06-01", "09:15"), senders());
    const after = await db.reminder.findMany({ where: { eventId: bill.id } });
    expect(after.length).toBeGreaterThan(before);
    expect(new Set(after.map((r) => r.occurrenceDate)).size).toBe(after.length);
  });

  it("changes one date, or all future dates, of a repeating event", async () => {
    const weekly = input({ title: "Class", startDate: "2026-12-23", repeat: "WEEKLY", reminders: [days(1)] });
    const { id } = await events.createEvent(weekly);
    await events.updateEvent(id, "one", "2026-12-30", input({ title: "Class moved", startDate: "2026-12-31", reminders: [days(1)] }));
    await events.updateEvent(id, "future", "2027-01-13", { ...weekly, title: "New class", startDate: "2027-01-13" });
    const list = await events.listOccurrences("2026-12-22", "2027-01-31");
    expect(list.map((o) => `${o.date} ${o.title}`)).toEqual([
      "2026-12-23 Class", "2026-12-31 Class moved", "2027-01-06 Class", "2027-01-13 New class", "2027-01-20 New class", "2027-01-27 New class",
    ]);
    const undo = await events.deleteEvent(id, "one", "2027-01-06");
    expect((await events.listOccurrences("2027-01-06", "2027-01-06"))).toHaveLength(0);
    await events.undoDeleteEvent(id, undo);
    expect((await events.listOccurrences("2027-01-06", "2027-01-06"))).toHaveLength(1);
  });

  it("sends one weekly summary on Sunday, also in an empty week", async () => {
    const s = senders();
    await runReminders("test", dhaka("2026-12-27", "08:45"), s);
    expect(s.push).not.toHaveBeenCalled();
    await Promise.all([1, 2, 3].map(() => runReminders("test", dhaka("2026-12-27", "09:00"), s)));
    await runReminders("test", dhaka("2026-12-27", "18:00"), s);
    expect(s.push).toHaveBeenCalledTimes(1);
    expect(s.push.mock.calls[0][0].title).toBe("No events this week");
    await events.createEvent(input({ startDate: "2027-01-05" }));
    await runReminders("test", dhaka("2027-01-03", "09:00"), s);
    expect(s.push.mock.calls.at(-1)![0].title).toBe("1 event this week");
  });

  it("moves a dragged event with its reminders, and only one date of a repeating event", async () => {
    const { id } = await events.createEvent(input());
    expect(await events.moveEvent(id, "2026-12-30", "2027-01-08")).toEqual({ id, date: "2027-01-08", split: false });
    expect(await pending(id)).toEqual(["2027-01-06T03:00:00.000Z", "2027-01-07T03:00:00.000Z"]);

    const weekly = await events.createEvent(input({ title: "Class", startDate: "2026-12-23", repeat: "WEEKLY", reminders: [days(1)] }));
    const moved = await events.moveEvent(weekly.id, "2026-12-30", "2026-12-31");
    expect(moved.split).toBe(true);
    const list = (await events.listOccurrences("2026-12-22", "2027-01-06")).filter((o) => o.title === "Class");
    expect(list.map((o) => o.date)).toEqual(["2026-12-23", "2026-12-31", "2027-01-06"]);
    expect(await pending(moved.id)).toEqual(["2026-12-30T03:00:00.000Z"]);
  });

  it("reminds about a backup on the first Sunday of the month only", async () => {
    const s = senders();
    await runReminders("test", dhaka("2026-12-27", "09:00"), s);
    await runReminders("test", dhaka("2027-01-03", "09:00"), s);
    expect(s.push.mock.calls.map(([c]) => c.body.includes("Monthly backup"))).toEqual([false, true]);
  });

  it("keeps archived and deleted notes out of every list, and restores them", async () => {
    const { id } = await notes.createNote({ title: "Old list", noteDate: "2026-12-24" });
    const titles = async (view: "active" | "archive" | "deleted") => (await notes.findNotes({ view })).map((n) => n.title);
    await notes.updateNote(id, { archived: true });
    expect([await titles("active"), await titles("archive")]).toEqual([[], ["Old list"]]);
    await expect(notes.deleteNoteForever(id)).rejects.toThrow("no longer exists");
    await notes.updateNote(id, { archived: false });
    await notes.deleteNote(id);
    expect([await titles("active"), await titles("deleted")]).toEqual([[], ["Old list"]]);
    await notes.restoreNote(id);
    expect(await titles("active")).toEqual(["Old list"]);
    await notes.deleteNote(id);
    await notes.deleteNoteForever(id);
    expect(await titles("deleted")).toEqual([]);
  });

  it("chat tools never return private notes, or any note while access is off", async () => {
    await notes.createNote({ title: "Gift list", items: [{ text: "Watch", done: false }] });
    await notes.createNote({ title: "Diary", body: "secret words", isPrivate: true });
    const run = async (text: string) => {
      const ctx = { settings: await getSettings(), today: "2026-12-22", events: [], draft: null, noteIds: [] };
      return JSON.stringify(await runTool("search_notes", { text }, ctx));
    };
    expect(await run("Gift")).toContain("Note access is off");
    await db.settings.update({ where: { id: 1 }, data: { chatCanReadNotes: true } });
    expect(await run("Gift")).toContain("Watch");
    expect(await run("Diary")).toContain("No matching note is available");
    expect(await run("")).not.toContain("secret");
  });

  it("chat tools find events and prepare a draft without saving", async () => {
    await events.createEvent(input());
    const ctx = { settings: await getSettings(), today: "2026-12-22", events: [], draft: null, noteIds: [] };
    expect(JSON.stringify(await runTool("find_events", { from: "2026-12-30", to: "2026-12-30" }, ctx))).toContain("7:00 PM");
    expect(JSON.stringify(await runTool("find_events", { from: "2026-12-25", to: "2026-12-25" }, ctx))).toContain("Nothing is saved");
    await runTool("draft_event", { title: "Doctor", date: "2027-01-02", start_time: "17:00" }, ctx);
    expect(ctx.draft).toMatchObject({ title: "Doctor", date: "2027-01-02", startTime: "17:00" });
    expect(await db.event.count()).toBe(1);
  });

  // ───────────── Export and restore ─────────────

  /** The file as it is on disk: dates are text, and nothing is typed. */
  const download = async () => JSON.parse(JSON.stringify(await exportData()));
  const wipe = () => db.$executeRawUnsafe(`TRUNCATE "Event","Note","Reminder","ReminderRule","EventException","EventDone","ChecklistItem" CASCADE`);
  const withoutIds = (file: { events: { rules: object[]; exceptions: object[] }[]; notes: { items: object[] }[] }) =>
    JSON.parse(JSON.stringify({ events: file.events, notes: file.notes }, (key, value) => (key === "updatedAt" ? undefined : value)), (_, value) => {
      if (value?.kind || value?.occurrenceDate || value?.noteId) delete value.id;
      return value;
    });

  it("brings everything back after the database was lost", async () => {
    const wedding = await events.createEvent(input({ categoryId: "cat_bills", description: "উপহার নিতে হবে" }));
    const bill = await events.createEvent(input({ title: "Bill", startDate: "2026-10-31", allDay: true, startTime: null, repeat: "MONTHLY", reminders: [days(1), { ...days(3), timeOfDay: "18:30" }] }));
    await events.deleteEvent(bill.id, "one", "2026-11-30");
    const { id: noteId } = await notes.createNote({ title: "Gift list", eventId: wedding.id, isPrivate: true, tags: ["gift"], items: [{ text: "শাড়ি", done: true }, { text: "Card", done: false }] });
    await notes.createNote({ title: "Old", archived: true });
    const [file, before, billBefore] = [await download(), await pending(wedding.id), await pending(bill.id)];

    await wipe();
    expect(await previewRestore(readCopy(file))).toMatchObject({ events: { add: 2, same: 0 }, notes: { add: 2, same: 0 }, categories: 0 });
    expect(await db.event.count()).toBe(0);

    await restoreCopy(readCopy(file));
    expect(withoutIds(await download())).toEqual(withoutIds(file));
    expect(await pending(wedding.id)).toEqual(before);
    expect(await pending(bill.id)).toEqual(billBefore);
    expect(billBefore.length).toBeGreaterThan(0);
    expect(await notes.getNote(noteId)).toMatchObject({ isPrivate: true, eventId: wedding.id, items: [{ text: "শাড়ি", done: true }, { text: "Card", done: false }] });
  });

  it("restores twice at the same time without copies, and never changes what is here", async () => {
    const kept = await events.createEvent(input());
    const gone = await events.createEvent(input({ title: "Deleted by mistake" }));
    const { id: noteId } = await notes.createNote({ title: "List", items: [{ text: "Milk", done: false }] });
    const linked = await notes.createNote({ title: "Still here", eventId: gone.id });
    const file = await download();

    await events.updateEvent(kept.id, "future", "2026-12-30", input({ title: "New title" }));
    await events.deleteEvent(gone.id, "future", "2026-12-30");
    await notes.deleteNote(noteId);

    const results = await Promise.all([restoreCopy(readCopy(file)), restoreCopy(readCopy(file))]);
    expect(results.map((r) => r.events.add).sort()).toEqual([0, 1]);
    expect((await db.event.findMany({ where: { deletedAt: null }, orderBy: { title: "asc" } })).map((e) => e.title)).toEqual(["Deleted by mistake", "New title"]);
    expect(await db.reminderRule.count({ where: { eventId: gone.id } })).toBe(2);
    expect(await pending(gone.id)).toHaveLength(2);
    expect((await notes.getNote(noteId)).items).toEqual([{ text: "Milk", done: false }]);
    expect((await notes.getNote(linked.id)).eventId).toBe(gone.id);
  });

  it("does not send old reminders after a restore", async () => {
    await events.createEvent(input());
    const file = await download();
    await wipe();
    const later = dhaka("2026-12-28", "12:00");
    vi.setSystemTime(later);
    await restoreCopy(readCopy(file), later);
    const s = senders();
    await runReminders("test", later, s);
    expect(s.push).not.toHaveBeenCalled();
    await runReminders("test", dhaka("2026-12-29", "09:00"), s);
    expect(s.push).toHaveBeenCalledTimes(1);
  });

  it("keeps the category when its id changed, and adds one that is missing", async () => {
    await events.createEvent(input({ categoryId: "cat_bills" }));
    const file = await download();
    await wipe();
    file.categories = undefined;
    file.events[0].category = { ...file.events[0].category, id: "other_id", name: "bills" };
    file.events.push({ ...file.events[0], id: "second", category: { id: "cat_travel_x", name: "Travel X", colorKey: "nope", icon: "nope", order: 0 } });
    expect((await restoreCopy(readCopy(file))).categories).toBe(1);
    expect((await db.event.findMany({ orderBy: { id: "desc" } })).map((e) => e.categoryId).sort()).toEqual(["cat_bills", "cat_travel_x"]);
    await db.event.deleteMany();
    await db.category.delete({ where: { id: "cat_travel_x" } });
  });

  it("refuses a wrong or damaged file, and saves nothing", async () => {
    await events.createEvent(input());
    const file = await download();
    await wipe();
    for (const wrong of [null, [], {}, { events: [], notes: [] }, "x"]) expect(() => readCopy(wrong)).toThrow("not a copy from MoneRakho");
    const damaged = structuredClone(file);
    damaged.events[0].startDate = "2026-02-31";
    expect(() => readCopy(damaged)).toThrow(/^Event 1 in this file is damaged: Choose a date that exists/);
    const odd = structuredClone(file);
    odd.events[0].id = "../../x";
    expect(() => readCopy(odd)).toThrow("Event 1 in this file is damaged");
    expect(await db.event.count()).toBe(0);
  });

  it("restores a large copy", async () => {
    await events.createEvent(input());
    const file = await download();
    await wipe();
    file.events = Array.from({ length: 2000 }, (_, i) => ({ ...file.events[0], id: `e${i}` }));
    file.notes = Array.from({ length: 2000 }, (_, i) => ({ id: `n${i}`, title: `Note ${i}`, body: "", pinned: false, tags: [], isPrivate: false, eventId: `e${i}`, createdAt: file.exportedAt, updatedAt: file.exportedAt, items: [{ text: "a", done: false }] }));
    const started = performance.now();
    await restoreCopy(readCopy(file));
    expect(performance.now() - started).toBeLessThan(15_000);
    expect([await db.event.count(), await db.note.count(), await db.checklistItem.count()]).toEqual([2000, 2000, 2000]);
    expect(await db.reminder.count()).toBe(4000);
  }, 30_000);

  // ───────────── Weekly copy by email ─────────────

  type Mail = { subject: string; key: string; attachment?: { filename: string; text: string } };
  const copies = (s: ReturnType<typeof senders>) => s.email.mock.calls.map(([mail]) => mail as Mail).filter((mail) => mail.attachment);
  const turnOn = (more = {}) => db.settings.update({ where: { id: 1 }, data: { weeklyBackup: true, ...more } });
  const run = (now: Date, s: ReturnType<typeof senders>) => (vi.setSystemTime(now), runReminders("test", now, s));

  it("emails one copy every Sunday, and the file restores everything", async () => {
    const wedding = await events.createEvent(input());
    await notes.createNote({ title: "গোপন", isPrivate: true });
    await turnOn({ backupSentAt: dhaka("2026-12-23", "15:00") });
    const s = senders();

    await run(dhaka("2026-12-27", "08:45"), s);
    expect(copies(s)).toHaveLength(0);
    // Both schedulers at the same moment, then again later.
    await Promise.all([run(dhaka("2026-12-27", "09:00"), s), run(dhaka("2026-12-27", "09:00"), s)]);
    await run(dhaka("2026-12-27", "10:15"), s);
    await run(dhaka("2027-01-02", "23:45"), s);
    expect(copies(s)).toHaveLength(1);
    expect(copies(s)[0]).toMatchObject({ subject: "Your weekly MoneRakho copy", attachment: { filename: "monerakho-2026-12-27.json" } });
    await run(dhaka("2027-01-03", "09:00"), s);
    expect(copies(s)).toHaveLength(2);

    await wipe();
    await restoreCopy(readCopy(JSON.parse(copies(s)[0].attachment!.text)));
    expect((await events.getEvent(wedding.id)).title).toBe("Rafi's wedding");
    expect((await notes.findNotes()).map((n) => [n.title, n.isPrivate])).toEqual([["গোপন", true]]);
  });

  it("tries a failed copy again every hour, keeps the reason, and does not repeat the summary", async () => {
    await turnOn({ backupSentAt: dhaka("2026-12-20", "09:00") });
    const down = senders({ email: false });
    await run(dhaka("2026-12-27", "09:00"), down);
    await run(dhaka("2026-12-27", "09:15"), down);
    expect(copies(down)).toHaveLength(1);
    expect((await getSettings()).backupError).toBe("Email failed");

    const up = senders();
    await run(dhaka("2026-12-27", "10:00"), up);
    expect(copies(up)).toHaveLength(1);
    expect(up.push).not.toHaveBeenCalled();
    expect(await getSettings()).toMatchObject({ backupError: null, backupSentAt: dhaka("2026-12-27", "10:00") });
    // Every try has its own key, because Resend refuses a used key with a changed file.
    expect(copies(up)[0].key).not.toBe(copies(down)[0].key);
  });

  it("sends no copy while it is off, and asks for a manual one only then", async () => {
    const s = senders();
    await run(dhaka("2027-01-03", "09:00"), s);
    expect(copies(s)).toHaveLength(0);
    expect(s.push.mock.calls[0][0].body).toContain("Monthly backup");

    await db.weeklySummary.deleteMany();
    await turnOn({ backupSentAt: dhaka("2026-12-27", "09:00") });
    const on = senders();
    await run(dhaka("2027-01-03", "09:00"), on);
    expect(on.push.mock.calls[0][0].body).not.toContain("Monthly backup");
  });

  it("can send a copy at once, and then waits until Sunday", async () => {
    await turnOn();
    const s = senders();
    const now = dhaka("2026-12-23", "15:00");
    vi.setSystemTime(now);
    expect(await sendBackup("Asia/Dhaka", now, s.email)).toBeNull();
    await run(dhaka("2026-12-24", "09:00"), s);
    expect(copies(s)).toHaveLength(1);
  });

  // ───────────── Done, and reminding until done ─────────────

  const chase = (more = {}) => input({ title: "Collect money", allDay: true, startTime: null, reminders: [days(0)], untilDone: true, ...more });
  const titles = (s: ReturnType<typeof senders>) => s.push.mock.calls.map(([m]) => m.title);

  it("stops the reminders of a done event, and brings them back when it is opened again", async () => {
    const { id } = await events.createEvent(input());
    const before = await pending(id);
    await events.setDone(id, "2026-12-30", true);
    await events.setDone(id, "2026-12-30", true);
    expect(await pending(id)).toEqual([]);
    expect(await events.getEvent(id)).toMatchObject({ done: true, doneAt: expect.any(String) });
    expect(await events.nextEvents(3)).toEqual([]);
    await events.setDone(id, "2026-12-30", false);
    expect(await pending(id)).toEqual(before);
    await expect(events.setDone(id, "2026-12-31", true)).rejects.toThrow("no longer exists");
  });

  it("reminds every day after the date until it is done", async () => {
    const { id } = await events.createEvent(chase());
    const s = senders();
    await run(dhaka("2026-12-30", "09:00"), s);
    await Promise.all([run(dhaka("2026-12-31", "09:00"), s), run(dhaka("2026-12-31", "09:00"), s)]);
    await run(dhaka("2027-01-01", "09:15"), s);
    expect(titles(s)).toEqual(["Collect money, today", "Not done yet: Collect money", "Not done yet: Collect money"]);
    expect(s.push.mock.calls[1][0].body).toBe("It was yesterday, Wed 30 Dec. Open it and tap Mark as done.");
    expect(s.push.mock.calls[2][0].body).toContain("It was 2 days ago");
    expect((await events.notDoneEvents("2027-01-01")).map((e) => [e.title, e.date])).toEqual([["Collect money", "2026-12-30"]]);

    await events.setDone(id, "2026-12-30", true);
    await run(dhaka("2027-01-02", "09:00"), s);
    expect(s.push.mock.calls.filter(([m]) => m.title.includes("Collect"))).toHaveLength(3);
    expect(await events.notDoneEvents("2027-01-02")).toEqual([]);
  });

  it("stops by itself after 7 days, and says so", async () => {
    await events.createEvent(chase({ reminders: [] }));
    const s = senders();
    for (let day = 1; day <= 12; day++) await run(dhaka(`2027-01-${String(day).padStart(2, "0")}`, "09:00"), s);
    const chasing = s.push.mock.calls.filter(([m]) => m.title.startsWith("Not done yet"));
    // 31 December was missed, because nothing ran that day.
    expect(chasing).toHaveLength(6);
    expect(chasing.at(-1)![0].body).toContain("This is the last reminder.");
    expect(chasing.slice(0, -1).some(([m]) => m.body.includes("last reminder"))).toBe(false);
  });

  it("chases a repeating event only until its next date", async () => {
    const { id } = await events.createEvent(chase({ title: "Weekly", startDate: "2026-12-24", repeat: "WEEKLY", reminders: [] }));
    const daily = await events.createEvent(chase({ title: "Daily", startDate: "2026-12-24", repeat: "DAILY", reminders: [] }));
    const first = (await db.reminder.findMany({ where: { eventId: id, occurrenceDate: "2026-12-24" }, orderBy: { remindAt: "asc" } })).map((r) => r.followUp);
    expect(first).toEqual([1, 2, 3, 4, 5, 6]);
    expect(await db.reminder.count({ where: { eventId: daily.id } })).toBe(0);

    await events.setDone(id, "2026-12-24", true);
    expect(await db.reminder.count({ where: { eventId: id, occurrenceDate: "2026-12-24" } })).toBe(0);
    expect(await db.reminder.count({ where: { eventId: id, occurrenceDate: "2026-12-31" } })).toBe(6);
    expect((await events.nextEvents(9)).find((e) => e.id === id)?.date).toBe("2026-12-31");
  });

  it("keeps done and the switch through edits, moves and an export", async () => {
    const weekly = await events.createEvent(chase({ startDate: "2026-12-24", repeat: "WEEKLY" }));
    await events.setDone(weekly.id, "2026-12-24", true);
    await events.setDone(weekly.id, "2027-01-07", true);
    const split = await events.updateEvent(weekly.id, "future", "2026-12-31", chase({ title: "New", startDate: "2026-12-31", repeat: "WEEKLY" }));
    expect((await events.getEvent(weekly.id, "2026-12-24")).done).toBe(true);
    expect((await events.getEvent(split.id, "2027-01-07")).done).toBe(true);
    const moved = await events.moveEvent(split.id, "2027-01-14", "2027-01-15");
    expect(await events.getEvent(moved.id)).toMatchObject({ untilDone: true, done: false });

    const file = await download();
    await wipe();
    await restoreCopy(readCopy(file));
    expect(withoutIds(await download())).toEqual(withoutIds(file));
    expect((await events.getEvent(split.id, "2027-01-07")).done).toBe(true);
    // Copies made before this feature have neither field.
    for (const e of file.events) { delete e.done; delete e.untilDone; }
    await wipe();
    await restoreCopy(readCopy(file));
    expect((await events.getEvent(weekly.id)).untilDone).toBe(false);
  });

  it("repeats a weekly event on several weekdays, with reminders for each", async () => {
    // 28 December 2026 is a Monday.
    const { id } = await events.createEvent(input({ startDate: "2026-12-28", repeat: "WEEKLY", repeatDays: [3], reminders: [days(1)] }));
    const dates = (await events.listOccurrences("2026-12-28", "2027-01-10")).map((o) => o.date);
    expect(dates).toEqual(["2026-12-28", "2026-12-30", "2027-01-04", "2027-01-06"]);
    expect((await pending(id)).slice(0, 2)).toEqual(["2026-12-27T03:00:00.000Z", "2026-12-29T03:00:00.000Z"]);
    expect((await events.getEvent(id, "2026-12-30")).repeatDays).toEqual([1, 3]);
    const saved = await db.event.findMany({ include: { category: true, exceptions: true, rules: true } });
    expect(toIcs(saved, await getSettings())).toContain("RRULE:FREQ=WEEKLY;BYDAY=MO,WE");
  });

  it("keeps only real weekday lists", () => {
    const week = { startDate: "2026-12-28", repeat: "WEEKLY" as const };
    expect(input({ ...week, repeatDays: [1] }).repeatDays).toEqual([]);
    expect(input({ ...week, repeatDays: [5, 0, 5] }).repeatDays).toEqual([0, 1, 5]);
    expect(input({ repeat: "DAILY" as const, repeatDays: [5] }).repeatDays).toEqual([]);
  });
});

