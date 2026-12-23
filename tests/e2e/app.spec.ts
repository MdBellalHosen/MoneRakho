import { expect, test, type Page } from "@playwright/test";
import pg from "pg";
import { addDays, addMonths, listWeekdays, localNow, monthName, shortDate, weekday, weekdayNames } from "../../lib/dates";
import { ADMIN, CRON_SECRET } from "../../playwright.config";

const today = localNow(new Date(), "Asia/Dhaka").date;
const inDays = (n: number) => addDays(today, n);

test.describe.configure({ mode: "serial" });
let page: Page;

test.beforeAll(async ({ browser }, info) => {
  page = await browser.newPage({ ...info.project.use });
  await page.goto("/calendar");
  await expect(page).toHaveURL(/\/login$/);
  await page.getByLabel("Email").fill(ADMIN.email);
  await page.getByLabel("Password").fill(ADMIN.password);
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page.getByRole("heading", { name: "Next 7 days" })).toBeVisible();
});
test.afterAll(() => page.close());

const newEvent = async () => {
  await page.getByRole("button", { name: "New event" }).filter({ visible: true }).click();
  return page.getByRole("dialog", { name: "New event" });
};

test("saves an event and says when the phone will be notified", async ({}, info) => {
  const form = await newEvent();
  await form.getByRole("button", { name: "Save event" }).click();
  await expect(form.getByText("Add a title")).toBeVisible();
  await form.getByLabel("Title").fill(`বিয়ে ${info.project.name}`);
  await form.getByLabel("Date", { exact: true }).fill(inDays(8));
  await form.getByRole("button", { name: "Save event" }).click();
  await expect(page.getByText(`Saved. You'll be reminded ${shortDate(inDays(6))} and ${shortDate(inDays(7))}, 9:00 AM.`)).toBeVisible();
});

test("warns when every reminder time has passed", async ({}, info) => {
  const form = await newEvent();
  await form.getByLabel("Title").fill(`Late ${info.project.name}`);
  await form.getByLabel("Date", { exact: true }).fill(today);
  await form.getByRole("button", { name: "Save event" }).click();
  await expect(form.getByText("These reminder times have already passed")).toBeVisible();
  await form.getByRole("button", { name: "Save without a reminder" }).click();
  await expect(page.getByText("Saved, without a reminder.")).toBeVisible();
});

test("edits, snoozes, deletes and restores an event", async ({}, info) => {
  const name = `Late ${info.project.name}`;
  await page.goto("/calendar");
  await page.getByRole("button", { name: new RegExp(name) }).last().click();
  const sheet = page.getByRole("dialog");
  await expect(sheet.getByRole("heading", { name })).toBeVisible();
  await sheet.getByRole("button", { name: "Edit" }).click();
  const form = page.getByRole("dialog", { name: "Edit event" });
  await form.getByLabel("Date", { exact: true }).fill(inDays(5));
  await form.getByRole("button", { name: "Save changes" }).click();
  await expect(form).toBeHidden();

  await page.getByRole("radio", { name: "Agenda" }).click();
  await page.getByRole("button", { name: new RegExp(name) }).click();
  await sheet.getByRole("button", { name: "Remind me again" }).click();
  await page.getByRole("menuitem", { name: /Tomorrow morning/ }).click();
  await expect(page.getByText(`You'll be reminded again ${shortDate(inDays(1))}, 9:00 AM.`)).toBeVisible();

  await sheet.getByRole("button", { name: "Delete" }).click();
  await sheet.getByRole("button", { name: "Delete event" }).click();
  await expect(page.getByRole("button", { name: new RegExp(name) })).toHaveCount(0);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByRole("button", { name: new RegExp(name) })).toBeVisible();
});

test("keeps reminding until something is done, and shows it on Home", async ({}, info) => {
  const title = `Taka ${info.project.name}`;
  await page.goto("/");
  const form = await newEvent();
  await form.getByLabel("Title").fill(title);
  await form.getByLabel("Date", { exact: true }).fill(inDays(-1));
  await form.getByRole("switch", { name: /Keep reminding until done/ }).click();
  await expect(form.getByText("This date has passed. You'll be reminded every day until it is done.")).toBeVisible();
  await form.getByRole("button", { name: "Save event" }).click();
  await expect(page.getByText("Saved. You'll be reminded every day after the date until it is done.")).toBeVisible();

  const done = page.getByRole("button", { name: `Done: ${title}` });
  await expect(page.getByRole("heading", { name: "Not done yet" })).toBeVisible();
  await done.click();
  await expect(done).toBeHidden();
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(done).toBeVisible();

  await page.getByRole("button", { name: new RegExp(`^${title}`) }).click();
  const sheet = page.getByRole("dialog", { name: "Event" });
  await expect(sheet.getByText(/^Until it is done, you'll be reminded every day until/)).toBeVisible();
  await sheet.getByRole("button", { name: "Mark as done" }).click();
  await expect(sheet.getByText(/^Done (Mon|Tue|Wed|Thu|Fri|Sat|Sun) /)).toBeVisible();
  await expect(sheet.getByRole("button", { name: "Remind me again" })).toBeHidden();
  await sheet.getByRole("button", { name: "Close" }).click();
  await expect(done).toBeHidden();
});

test("reads the date from the title, and takes a chosen snooze time", async ({}, info) => {
  await page.goto("/");
  const form = await newEvent();
  await form.getByLabel("Title").fill(`3 din por bikal 5 tay dentist ${info.project.name}`);
  await form.getByRole("button", { name: `Set ${shortDate(inDays(3))}, 5:00 PM` }).click();
  const name = `Dentist ${info.project.name}`;
  await expect(form.getByLabel("Title")).toHaveValue(name);
  await expect(form.getByLabel("Date", { exact: true })).toHaveValue(inDays(3));
  await expect(form.getByLabel("Starts")).toHaveValue("17:00");
  await form.getByRole("button", { name: "Save event" }).click();
  await expect(form).toBeHidden();

  await page.getByRole("button", { name: new RegExp(name) }).filter({ visible: true }).first().click();
  const sheet = page.getByRole("dialog");
  await sheet.getByRole("button", { name: "Remind me again" }).click();
  await page.getByRole("menuitem", { name: "Choose date and time" }).click();
  await sheet.getByLabel("Remind me on").fill(inDays(1));
  await sheet.getByLabel("At", { exact: true }).selectOption("08:30");
  await sheet.getByRole("button", { name: "Set reminder" }).click();
  await expect(page.getByText(`You'll be reminded again ${shortDate(inDays(1))}, 8:30 AM.`)).toBeVisible();
});

test("repeats a weekly event on several days", async ({}, info) => {
  await page.goto("/");
  const form = await newEvent();
  const name = `Class ${info.project.name}`;
  await form.getByLabel("Title").fill(name);
  await form.getByLabel("Date", { exact: true }).fill(inDays(3));
  await form.getByRole("button", { name: "Add repeat, place or details" }).click();
  await form.getByLabel("Repeat").selectOption("WEEKLY");
  const other = weekdayNames(0)[weekday(inDays(5))];
  await form.getByRole("button", { name: other }).click();
  await expect(form.getByRole("button", { name: other })).toHaveAttribute("aria-pressed", "true");
  await form.getByRole("button", { name: "Save event" }).click();
  await expect(form).toBeHidden();

  await page.getByRole("button", { name: new RegExp(name) }).filter({ visible: true }).first().click();
  await expect(page.getByRole("dialog").getByText(listWeekdays([weekday(inDays(3)), weekday(inDays(5))].sort()), { exact: false })).toBeVisible();
  await page.keyboard.press("Escape");
});

test("moves between months, and shows every view without sideways scrolling", async ({}, info) => {
  await page.goto("/calendar");
  const next = addMonths(today, 1);
  if (info.project.name === "desktop") await page.getByRole("button", { name: "Next", exact: true }).click();
  else {
    const box = (await page.locator("[data-current]").boundingBox())!;
    await page.mouse.move(box.x + 300, box.y + 100);
    await page.mouse.down();
    await page.mouse.move(box.x + 40, box.y + 104, { steps: 12 });
    await page.mouse.up();
  }
  await expect(page.getByRole("button", { name: new RegExp(`^${monthName(next)}`) })).toBeVisible();
  await page.getByRole("button", { name: "Today", exact: true }).click();
  for (const view of ["Week", "Day", "Agenda", "Month"]) {
    await page.getByRole("radio", { name: view }).click();
    await page.waitForTimeout(250);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  }
});

test("saves a note while typing, and finds it again", async ({}, info) => {
  const title = `Gift list ${info.project.name}`;
  await page.goto("/notes/new");
  await page.getByLabel("Title").fill(title);
  await page.getByRole("button", { name: "Add checklist item" }).click();
  await page.keyboard.type("Watch");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Flowers");
  await page.getByRole("checkbox", { name: "Watch" }).click();
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await expect(page).toHaveURL(/\/notes\/c\w+/);
  await page.reload();
  await expect(page.getByLabel("Item 2")).toHaveValue("Flowers");
  await expect(page.getByRole("checkbox", { name: "Watch" })).toBeChecked();
  await page.goto("/notes");
  await page.getByLabel("Search notes").fill("flowers");
  await expect(page.getByRole("link", { name: new RegExp(title) })).toBeVisible();
});

test("archives a note, and brings a deleted note back", async ({}, info) => {
  const title = `Gift list ${info.project.name}`;
  const card = page.getByRole("link", { name: new RegExp(title) });
  await page.goto("/notes");
  await card.click();
  await page.getByRole("button", { name: "Archive", exact: true }).click();
  await expect(page.getByText("Note archived.")).toBeVisible();
  await page.goto("/notes");
  await expect(page.getByLabel("Search notes")).toBeVisible();
  await page.getByRole("radio", { name: "Archive" }).click();
  await card.click();
  await page.getByRole("button", { name: "Take out of the archive" }).click();
  await expect(page.getByText("Note is back in your list.")).toBeVisible();
  await page.getByRole("button", { name: "Delete note" }).click();
  await page.getByRole("radio", { name: "Deleted" }).click();
  await page.getByRole("button", { name: `Restore ${title}` }).click();
  await page.getByRole("radio", { name: "Notes" }).click();
  await expect(card).toBeVisible();
});

test("drags an event to another date with the mouse, and undoes it", async ({}, info) => {
  test.skip(info.project.name !== "desktop", "Dragging needs a mouse");
  await page.goto("/calendar");
  const day = (date: string) => page.locator(`[data-current] [data-date="${date}"]`);
  // Both dates are inside the six weeks on the screen.
  const [from, to] = [inDays(8), inDays(9)];
  if (!(await day(from).count()) || !(await day(to).count())) await page.getByRole("button", { name: "Next", exact: true }).click();
  await day(from).getByText("বিয়ে desktop").hover();
  await page.mouse.down();
  await day(to).hover();
  await page.mouse.up();
  await expect(page.getByText(`Moved to ${shortDate(to)}. Its reminders moved too.`)).toBeVisible();
  await expect(day(to).getByText("বিয়ে desktop")).toBeVisible();
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(day(from).getByText("বিয়ে desktop")).toBeVisible();
});

test("answers in the chat, adds an event only after a tap, and explains the limit", async () => {
  await page.goto("/chat");
  await page.getByRole("button", { name: "Next event" }).click();
  await expect(page.getByText("Your next event:").last()).toBeVisible();
  const ask = async (text: string) => {
    await page.getByLabel("Your question").fill(text);
    await page.getByRole("button", { name: "Send", exact: true }).click();
  };
  await ask("Amar porer event kobe?");
  await expect(page.getByText(/Tool said: .*event_id/).last()).toBeVisible();
  await ask("show my note");
  await expect(page.getByText(/Note access is off/).last()).toBeVisible();
  await ask("2 January doctor appointment add koro");
  await page.getByRole("button", { name: "Add", exact: true }).last().click();
  await expect(page.getByText("Event added.")).toBeVisible();
  await ask("limit");
  await expect(page.getByText(/free AI limit is reached/)).toBeVisible();
});

test("keeps strangers out", async ({ playwright, baseURL }) => {
  const stranger = await playwright.request.newContext({ baseURL });
  for (const path of ["home", "events?q=a", "notes", "settings", "chat", "reminders", "export", "push/subscribe"])
    expect((await stranger.get(`/api/${path}`)).status(), path).toBe(401);
  expect((await stranger.post("/api/events", { data: {} })).status()).toBe(401);
  const signUp = await stranger.post("/api/auth/sign-up/email", { data: { email: "x@example.com", password: "long-password-1", name: "x" } });
  expect(signUp.ok()).toBe(false);
  expect((await stranger.post("/api/cron/reminders")).status()).toBe(401);
  expect((await stranger.post("/api/cron/reminders", { headers: { Authorization: `Bearer ${CRON_SECRET}` } })).status()).toBe(200);
  expect((await stranger.post("/api/restore", { data: {} })).status()).toBe(401);
  expect((await stranger.post("/api/backup")).status()).toBe(401);
  // Another website cannot use the open login.
  const crossSite = await page.request.post("/api/chat/quick", { data: { kind: "today" }, headers: { Origin: "https://evil.example" } });
  expect(crossSite.status()).toBe(403);
});

test("an old tab cannot delete a new login, and using the app extends it", async ({ playwright, baseURL }) => {
  const client = new pg.Client({ connectionString: process.env.TEST_DATABASE_URL });
  await client.connect();
  const other = await playwright.request.newContext({ baseURL, extraHTTPHeaders: { Origin: baseURL! } });
  await other.post("/api/auth/sign-in/email", { data: ADMIN });
  const { rows } = await client.query(`SELECT "id" FROM "session" ORDER BY "createdAt" DESC LIMIT 1`);

  const fresh = await other.get("/api/settings");
  expect([fresh.status(), fresh.headers()["set-cookie"]]).toEqual([200, undefined]);
  await client.query(`UPDATE "session" SET "expiresAt" = now() + interval '20 days' WHERE "id" = $1`, [rows[0].id]);
  // Opening a page must leave the extension to the API, which can also renew the cookie.
  await other.get("/");
  expect((await other.get("/api/settings")).headers()["set-cookie"]).toContain("session_token=");

  await client.query(`DELETE FROM "session" WHERE "id" = $1`, [rows[0].id]);
  const old = await other.get("/api/settings");
  expect([old.status(), old.headers()["set-cookie"]]).toEqual([401, undefined]);
  await client.end();
});

test("downloads a full export", async () => {
  const json = await (await page.request.get("/api/export?format=json")).json();
  expect(json.events.length).toBeGreaterThan(0);
  expect(json.notes.length).toBeGreaterThan(0);
  const ics = await (await page.request.get("/api/export?format=ics")).text();
  expect(ics).toContain("BEGIN:VEVENT");
  expect(ics).toContain("SUMMARY:বিয়ে");
});

test("restores a deleted event from a copy, and refuses another file", async ({}, info) => {
  const title = `Copy ${info.project.name}`;
  const { id } = await (await page.request.post("/api/events", { data: { title, startDate: inDays(12), reminders: [{ kind: "DAYS", daysBefore: 1 }] } })).json();
  const file = await (await page.request.get("/api/export?format=json")).body();
  await page.request.delete(`/api/events/${id}?scope=future&date=${inDays(12)}`);

  await page.goto("/settings");
  const input = page.getByLabel("Copy to restore");
  await input.setInputFiles({ name: "notes.json", mimeType: "application/json", buffer: Buffer.from("{}") });
  await expect(page.getByText(/not a copy from MoneRakho/)).toBeVisible();

  await input.setInputFiles({ name: "copy.json", mimeType: "application/json", buffer: file });
  const sheet = page.getByRole("dialog", { name: "Restore from a copy" });
  await expect(sheet.getByText("This adds 1 event.")).toBeVisible();
  await sheet.getByRole("button", { name: "Restore" }).click();
  await expect(page.getByText("Restored 1 event.")).toBeVisible();
  expect((await page.request.get(`/api/events/${id}`)).status()).toBe(200);

  await input.setInputFiles({ name: "copy.json", mimeType: "application/json", buffer: file });
  await expect(sheet.getByText("Everything in this copy is already in the app.")).toBeVisible();
  await sheet.getByRole("button", { name: "Close" }).last().click();
});

test("emails a weekly copy, starting at once, and the file can be restored", async () => {
  await page.goto("/settings");
  const toggle = page.getByRole("switch", { name: /Email me a copy every Sunday/ });
  await expect(toggle).not.toBeChecked();
  await toggle.click();
  await expect(page.getByText("Weekly copy is on. The first one is in your email.")).toBeVisible();
  await expect(toggle).toBeChecked();
  await expect(page.getByText(/^Last copy:/)).toBeVisible();

  const mail = await (await page.request.get("http://localhost:3199/emails")).json();
  expect(mail).toMatchObject({ to: ADMIN.email, subject: "Your weekly MoneRakho copy", attachments: [{ filename: `monerakho-${today}.json` }] });
  const file = Buffer.from(mail.attachments[0].content, "base64");
  expect(JSON.parse(file.toString()).events.length).toBeGreaterThan(0);
  await page.getByLabel("Copy to restore").setInputFiles({ name: "mail.json", mimeType: "application/json", buffer: file });
  const sheet = page.getByRole("dialog", { name: "Restore from a copy" });
  await expect(sheet.getByText("Everything in this copy is already in the app.")).toBeVisible();
  await sheet.getByRole("button", { name: "Close" }).last().click();

  await toggle.click();
  await expect(page.getByText("Weekly copy is off.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Send one now" })).toBeHidden();
});

test("stays readable offline", async () => {
  await page.goto("/calendar");
  await page.waitForFunction(() => navigator.serviceWorker.controller);
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Next 7 days" })).toBeVisible();
  await page.waitForTimeout(800);
  await page.context().setOffline(true);
  await page.reload();
  await expect(page.getByText(/Offline\. You can read/)).toBeVisible();
  await expect(page.getByRole("region", { name: "Next event" })).toBeVisible();
  await page.context().setOffline(false);
});

test("logs out and removes private pages from the device", async () => {
  await page.goto("/settings");
  await page.getByRole("button", { name: "Log out", exact: true }).click();
  await expect(page).toHaveURL(/\/login$/);
  expect(await page.evaluate(() => caches.keys())).not.toContain("data-v1");
});
