import { describe, expect, it } from "vitest";
import { buildMessage, describeInstants, planReminders, remindAt } from "@/lib/reminders/rules";
import { eventInput } from "@/lib/schemas";

const clock = { timezone: "Asia/Dhaka", defaultTime: "09:00" };
const days = (daysBefore: number, timeOfDay?: string) => ({ kind: "DAYS" as const, daysBefore, timeOfDay });
const wedding = { title: "Rafi's wedding", allDay: false, startTime: "19:00", location: "Dhanmondi" };

describe("reminder times", () => {
  it("matches the main example: event on 30 December, reminders on the 28th and 29th at 9 AM", () => {
    expect(remindAt(days(2), wedding, "2026-12-30", clock)!.toISOString()).toBe("2026-12-28T03:00:00.000Z");
    expect(remindAt(days(1), wedding, "2026-12-30", clock)!.toISOString()).toBe("2026-12-29T03:00:00.000Z");
  });
  it("counts hours from the start time, and ignores them for all-day events", () => {
    const hour = { kind: "MINUTES" as const, minutesBefore: 60 };
    expect(remindAt(hour, wedding, "2026-12-30", clock)!.toISOString()).toBe("2026-12-30T12:00:00.000Z");
    expect(remindAt(hour, { allDay: true }, "2026-12-30", clock)).toBeNull();
  });
  it("marks reminders that are past or would come after the start", () => {
    const now = new Date("2026-12-29T04:00:00Z"); // 10:00 AM on the 29th
    const plan = planReminders([days(2), days(1), days(0)], { allDay: false, startTime: "08:00" }, "2026-12-30", clock, now);
    expect(plan.map((p) => p.state)).toEqual(["past", "past", "too-late"]);
  });
  it("describes the plan in one line", () => {
    const at = [days(2), days(1)].map((r) => remindAt(r, wedding, "2026-12-30", clock)!);
    expect(describeInstants(at, "Asia/Dhaka")).toBe("Mon 28 Dec and Tue 29 Dec, 9:00 AM");
  });
});

describe("notification text", () => {
  const text = (now: string, event = wedding) => buildMessage(event, "2026-12-30", "Asia/Dhaka", new Date(now));
  it("counts days from the time of sending", () => {
    expect(text("2026-12-28T03:05:00Z")).toEqual({ title: "Rafi's wedding, in 2 days", body: "Wed 30 Dec, 7:00 PM. Dhanmondi" });
    expect(text("2026-12-29T03:05:00Z").title).toBe("Rafi's wedding, tomorrow");
    expect(text("2026-12-30T03:05:00Z").title).toBe("Rafi's wedding, today");
    expect(text("2026-12-30T12:02:00Z").title).toBe("Rafi's wedding, in 1 hour");
  });
  it("keeps Bangla titles", () => {
    expect(text("2026-12-29T03:00:00Z", { ...wedding, title: "রাফির বিয়ে" }).title).toBe("রাফির বিয়ে, tomorrow");
  });
});

describe("event form rules", () => {
  const base = { title: "Test", startDate: "2026-12-30", reminders: [] };
  const error = (more: object) => eventInput.safeParse({ ...base, ...more }).error?.issues[0].message;
  it("explains what is wrong", () => {
    expect(error({ title: "  " })).toBe("Add a title");
    expect(error({ allDay: false })).toBe("Add a start time");
    expect(error({ allDay: false, startTime: "10:00", endTime: "09:00" })).toBe("End time must be after the start time");
    expect(error({ reminders: [{ kind: "MINUTES", minutesBefore: 60 }] })).toBe("Hour reminders need a start time");
    expect(error({ reminders: [days(1), days(1)] })).toBe("Two reminders are the same");
    expect(error({ reminders: [days(1, "09:07")] })).toBe("Use 15-minute steps");
  });
  it("removes line breaks from the title and times from all-day events", () => {
    const e = eventInput.parse({ ...base, title: "A\r\nB", startTime: "10:00" });
    expect(e.title).toBe("A B");
    expect(e.startTime).toBeNull();
  });
});
