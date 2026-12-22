import { describe, expect, it } from "vitest";
import { addDays, addMonths, diffDays, isLocalDate, localNow, monthGrid, relativeDay, shortDate, toInstant } from "@/lib/dates";
import { isOccurrence, nextOccurrence, occurrencesBetween } from "@/lib/recurrence";

describe("dates", () => {
  it("moves across month, year and leap day", () => {
    expect(addDays("2026-12-30", 2)).toBe("2027-01-01");
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
    expect(addMonths("2026-01-31", 1)).toBe("2026-02-28");
    expect(addMonths("2026-01-15", -1)).toBe("2025-12-15");
    expect(diffDays("2026-12-22", "2026-12-30")).toBe(8);
  });
  it("rejects dates that do not exist", () => {
    expect(isLocalDate("2026-02-30")).toBe(false);
    expect(isLocalDate("2026-12-30")).toBe(true);
    expect(isLocalDate("30-12-2026")).toBe(false);
  });
  it("converts Bangladesh time to the exact moment", () => {
    expect(toInstant("2026-12-28", "09:00", "Asia/Dhaka").toISOString()).toBe("2026-12-28T03:00:00.000Z");
    // 00:30 in Dhaka is still the day before in UTC.
    expect(localNow(new Date("2026-12-22T18:30:00Z"), "Asia/Dhaka")).toEqual({ date: "2026-12-23", time: "00:30" });
  });
  it("follows daylight saving in other zones", () => {
    expect(toInstant("2026-07-01", "09:00", "Europe/Berlin").toISOString()).toBe("2026-07-01T07:00:00.000Z");
    expect(toInstant("2026-12-01", "09:00", "Europe/Berlin").toISOString()).toBe("2026-12-01T08:00:00.000Z");
  });
  it("builds a six-week grid from the chosen first day", () => {
    const grid = monthGrid("2026-12-15", 0);
    expect(grid).toHaveLength(42);
    expect(grid[0]).toBe("2026-11-29");
    expect(monthGrid("2026-12-15", 6)[0]).toBe("2026-11-28");
  });
  it("writes dates for people", () => {
    expect(shortDate("2026-12-30")).toBe("Wed 30 Dec");
    expect(relativeDay("2026-12-23", "2026-12-22")).toBe("tomorrow");
    expect(relativeDay("2026-12-30", "2026-12-22")).toBe("in 8 days");
  });
});

describe("repeating events", () => {
  const event = (startDate: string, repeat: "DAILY" | "WEEKLY" | "MONTHLY" | "YEARLY", more = {}) => ({ startDate, repeat, ...more });

  it("uses the last day when a month has no 31st, and returns to the 31st", () => {
    expect(occurrencesBetween(event("2027-01-31", "MONTHLY"), "2027-01-01", "2027-05-31")).toEqual([
      "2027-01-31", "2027-02-28", "2027-03-31", "2027-04-30", "2027-05-31",
    ]);
  });
  it("keeps the 31st after a series was split in February", () => {
    expect(occurrencesBetween(event("2027-02-28", "MONTHLY", { anchorDay: 31 }), "2027-02-01", "2027-03-31")).toEqual(["2027-02-28", "2027-03-31"]);
  });
  it("moves 29 February to the 28th in normal years", () => {
    expect(occurrencesBetween(event("2028-02-29", "YEARLY"), "2028-01-01", "2032-12-31")).toEqual([
      "2028-02-29", "2029-02-28", "2030-02-28", "2031-02-28", "2032-02-29",
    ]);
  });
  it("handles weekly dates when the range starts in the middle", () => {
    expect(occurrencesBetween(event("2026-12-02", "WEEKLY"), "2026-12-20", "2027-01-07")).toEqual(["2026-12-23", "2026-12-30", "2027-01-06"]);
  });
  it("respects the end date and removed dates", () => {
    const daily = event("2026-12-22", "DAILY", { repeatUntil: "2026-12-26", exceptions: ["2026-12-24"] });
    expect(occurrencesBetween(daily, "2026-12-01", "2027-01-31")).toEqual(["2026-12-22", "2026-12-23", "2026-12-25", "2026-12-26"]);
    expect(isOccurrence(daily, "2026-12-24")).toBe(false);
  });
  it("finds the next date, and nothing after the end", () => {
    expect(nextOccurrence(event("2020-03-05", "YEARLY"), "2026-12-22")).toBe("2027-03-05");
    expect(nextOccurrence(event("2026-01-05", "MONTHLY"), "2026-12-22")).toBe("2027-01-05");
    expect(nextOccurrence(event("2026-01-05", "MONTHLY", { repeatUntil: "2026-06-30" }), "2026-12-22")).toBeNull();
    expect(nextOccurrence({ startDate: "2026-12-01", repeat: "NONE" }, "2026-12-22")).toBeNull();
  });
});
