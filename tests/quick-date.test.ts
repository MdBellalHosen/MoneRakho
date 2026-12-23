import { describe, expect, it } from "vitest";
import { readQuickDate } from "@/lib/quick-date";

// Wednesday 23 December 2026, 3:00 PM
const read = (title: string, today = "2026-12-23") => {
  const r = readQuickDate(title, today, "15:00");
  return r && [r.date, r.time, r.rest];
};

describe("dates written in a title", () => {
  it.each([
    ["Kalkeh Taka paboh mosiur er thikah", "2026-12-24", null, "Taka paboh mosiur er thikah"],
    ["Kalke bikal 5 tay dentist", "2026-12-24", "17:00", "Dentist"],
    ["ajke rat 9 tay call", "2026-12-23", "21:00", "Call"],
    ["porshu shokal 10:30 ta meeting", "2026-12-25", "10:30", "Meeting"],
    ["30 tarikh Rafi'r biye", "2026-12-30", null, "Rafi'r biye"],
    ["Bill 5 tarikh e", "2027-01-05", null, "Bill"],
    ["Robibar class test", "2026-12-27", null, "Class test"],
    ["3 din por exam", "2026-12-26", null, "Exam"],
    ["dupur 2 tay lunch kal", "2026-12-24", "14:00", "Lunch"],
  ])("Banglish: %s", (title, date, time, rest) => expect(read(title)).toEqual([date, time, rest]));

  it.each([
    ["আগামীকাল বিকাল ৫টায় ডাক্তার", "2026-12-24", "17:00", "ডাক্তার"],
    ["কালকে সকাল ৯ টা মিটিং", "2026-12-24", "09:00", "মিটিং"],
    ["৩০ তারিখে রাফির বিয়ে", "2026-12-30", null, "রাফির বিয়ে"],
    ["২১ ফেব্রুয়ারি অনুষ্ঠান", "2027-02-21", null, "অনুষ্ঠান"],
    ["শুক্রবার দাওয়াত", "2026-12-25", null, "দাওয়াত"],
    ["পরশু রাত ৮টায় খেলা", "2026-12-25", "20:00", "খেলা"],
  ])("Bangla: %s", (title, date, time, rest) => expect(read(title)).toEqual([date, time, rest]));

  it.each([
    ["Dentist tomorrow at 5pm", "2026-12-24", "17:00", "Dentist"],
    ["Meeting on Sunday at 10:30 am", "2026-12-27", "10:30", "Meeting"],
    ["Rent 1 January", "2027-01-01", null, "Rent"],
    ["Trip March 3, 2028", "2028-03-03", null, "Trip"],
    ["Call 17:45", null, "17:45", "Call"],
    ["Call at 2", "2026-12-24", "14:00", "Call"],
    ["Wednesday report", "2026-12-30", null, "Report"],
    ["Party 29 feb", "2028-02-29", null, "Party"],
  ])("English: %s", (title, date, time, rest) => expect(read(title)).toEqual([date, time, rest]));

  it.each([
    "5 ta boi kinte hobe", "Rafi's birthday", "Kalo jama", "Room 12", "৫টা বই", "Rat 1 ta", "Majid ajad", "2:75 ratio", "99 tarikh", "Maya", "কালো ব্যাগ", "Part 3 of 5", "",
  ])("leaves other text alone: %s", (title) => expect(read(title)).toBeNull());

  it("keeps the 31st in a month that has it", () => expect(read("31 tarikh rent", "2027-02-10")![0]).toBe("2027-03-31"));
  it("can leave an empty title", () => expect(read("Kalke 5pm")).toEqual(["2026-12-24", "17:00", ""]));
});
