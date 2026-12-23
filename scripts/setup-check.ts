import "dotenv/config";
import { createECDH } from "node:crypto";
import { existsSync, readdirSync } from "node:fs";
import { GoogleGenAI } from "@google/genai";
import { emailConfigured, sendEmail } from "../lib/email/send";
import { db } from "../lib/db";

/**
 * Checks every key and service and says how to fix what is wrong.
 *   npm run setup:check                                    checks this computer, sends nothing
 *   npm run setup:check -- --email                         also sends a test email
 *   npm run setup:check -- https://your-app.vercel.app     also checks the live site
 * Values of secrets are never printed.
 */

type Result = { ok: boolean; text: string; fix?: string };
const env = process.env;
let failed = 0;

function show(name: string, { ok, text, fix }: Result) {
  if (!ok) failed++;
  console.log(`${ok ? "  OK  " : " FIX  "} ${name}: ${text}${!ok && fix ? `\n        ${fix}` : ""}`);
}

/** Runs one check. An unexpected error counts as a failure, not a crash. */
async function check(name: string, fix: string, run: () => Promise<string> | string) {
  try {
    show(name, { ok: true, text: await run() });
  } catch (error) {
    // Database errors can contain the whole address, with the password in it.
    const text = (error as Error).message.replace(/postgres(ql)?:\/\/\S+/g, "(address hidden)").split("\n").filter(Boolean).at(-1) ?? "failed";
    show(name, { ok: false, text: text.slice(0, 200), fix });
  }
}

function need(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

async function main() {
  console.log("\nKeys");
  const keys = "Run `npm run keys:generate` and copy the lines into .env and Vercel.";
  await check("Login secret", keys, () => {
    need((env.BETTER_AUTH_SECRET ?? "").length >= 32, "BETTER_AUTH_SECRET is missing or too short");
    return "set";
  });
  await check("Scheduler secret", keys, () => {
    need(/^\S{16,}$/.test(env.CRON_SECRET ?? ""), "CRON_SECRET is missing, shorter than 16 characters, or contains a space");
    return "set";
  });
  await check("Notification keys", keys, () => {
    need(env.NEXT_PUBLIC_VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY, "one of the two VAPID keys is missing");
    const pair = createECDH("prime256v1");
    pair.setPrivateKey(Buffer.from(env.VAPID_PRIVATE_KEY, "base64url"));
    need(pair.getPublicKey("base64url") === env.NEXT_PUBLIC_VAPID_PUBLIC_KEY, "the two VAPID keys do not belong together");
    return "the two keys belong together";
  });
  await check("Notification contact", "Set VAPID_SUBJECT to mailto: and your email address.", () => {
    need(/^mailto:[^@\s]+@[^@\s]+\.[^@\s]+$/.test(env.VAPID_SUBJECT ?? "") && !env.VAPID_SUBJECT!.endsWith("@example.com"), "VAPID_SUBJECT is not your address. Apple can refuse notifications without it");
    return "set";
  });
  await check("App address", "Set BETTER_AUTH_URL to the exact address of the site, without a slash at the end.", () => {
    need(env.BETTER_AUTH_URL, "BETTER_AUTH_URL is missing");
    need(!env.BETTER_AUTH_URL.endsWith("/"), "the address ends with a slash");
    return env.BETTER_AUTH_URL;
  });

  console.log("\nDatabase");
  let connected = false;
  await check("Connection", "Copy the pooled connection string from Supabase again, and put your database password in it.", async () => {
    await db.$queryRaw`SELECT 1`;
    connected = true;
    return "works";
  });
  if (connected) {
    await check("Tables", "Run `npm run db:deploy`.", async () => {
      const wanted = readdirSync("prisma/migrations").filter((name) => existsSync(`prisma/migrations/${name}/migration.sql`));
      const done = await db
        .$queryRaw<{ migration_name: string }[]>`SELECT migration_name FROM _prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL`
        .catch(() => []);
      const missing = wanted.filter((name) => !done.some((d) => d.migration_name === name));
      need(missing.length === 0, `${missing.length} of ${wanted.length} database updates are missing`);
      return "up to date";
    });
    await check("Admin", "Run `npm run admin:create`.", async () => {
      const count = await db.user.count();
      need(count === 1, count === 0 ? "there is no admin yet" : `there are ${count} users, but only one is expected`);
      return "created";
    });
  }

  console.log("\nServices");
  await check("Chat (Gemini)", "Check GEMINI_API_KEY and GEMINI_MODEL in Google AI Studio.", async () => {
    need(env.GEMINI_API_KEY, "GEMINI_API_KEY is missing");
    const model = env.GEMINI_MODEL || "gemini-3.5-flash-lite";
    const ai = new GoogleGenAI({ apiKey: env.GEMINI_API_KEY, ...(env.GEMINI_BASE_URL ? { httpOptions: { baseUrl: env.GEMINI_BASE_URL } } : {}) });
    await ai.interactions.create({ model, input: "Reply with OK", store: false }, { timeout_ms: 20_000, retries: { strategy: "none" } });
    return `${model} answers`;
  });
  await check("Email (Resend)", "Check RESEND_API_KEY. REMINDER_EMAIL_TO must be the address of your Resend account.", async () => {
    need(emailConfigured(), "RESEND_API_KEY or REMINDER_EMAIL_TO is missing");
    if (!process.argv.includes("--email")) return "set. Run `npm run setup:check -- --email` to send a test";
    const problem = await sendEmail({
      subject: "Test from MoneRakho", lines: ["Email copies of your reminders will arrive here."], path: "/", button: "Open MoneRakho", key: `setup-${Date.now()}`,
    });
    need(!problem, problem ?? "");
    return "test email sent. Look in spam too";
  });

  const site = (process.argv.find((a) => a.startsWith("https://")) ?? env.BETTER_AUTH_URL ?? "").replace(/\/$/, "");
  if (site.startsWith("https://")) {
    console.log("\nLive site");
    await check("Login page", "Open the deployment log on Vercel.", async () => {
      const { status } = await fetch(`${site}/login`);
      need(status === 200, `${site}/login answered ${status}`);
      return "opens";
    });
    await check("Address on Vercel", `Set BETTER_AUTH_URL to ${site} on Vercel, then deploy again.`, async () => {
      // Signing out without a login changes nothing, but it is refused when the site expects another address.
      const { status } = await fetch(`${site}/api/auth/sign-out`, { method: "POST", headers: { Origin: site, Cookie: "check=1", "Content-Type": "application/json" }, body: "{}" });
      need(status !== 403, "the site expects a different address, so login does not work");
      return "correct";
    });
    await check("Reminder check", "CRON_SECRET must be the same in .env and on Vercel. After a change on Vercel, deploy again.", async () => {
      const response = await fetch(`${site}/api/cron/reminders`, { method: "POST", headers: { Authorization: `Bearer ${env.CRON_SECRET}` } });
      need(response.status === 200, `answered ${response.status}`);
      return "runs";
    });
    if (connected)
      for (const [source, label, fix] of [
        ["vercel", "Main schedule", "It runs every 15 minutes after a production deploy. Wait 30 minutes, then check the schedules of your project on Vercel."],
        ["supabase", "Backup schedule", "It runs every hour at :07. Run the SQL from README section 5 in Supabase."],
      ] as const)
        await check(label, fix, async () => {
          const run = await db.cronRun.findFirst({ where: { source, error: null }, orderBy: { startedAt: "desc" } });
          need(run && Date.now() - run.startedAt.getTime() < 2 * 3_600_000, run ? "has not run for 2 hours" : "has never run");
          return `last run ${Math.round((Date.now() - run.startedAt.getTime()) / 60_000)} minutes ago`;
        });
    if (connected)
      await check("iPhone", "Install the app on the iPhone and turn on notifications. README section 6.", async () => {
        const count = await db.pushDevice.count({ where: { disabledAt: null } });
        need(count > 0, "no device has notifications on");
        return `${count} ${count === 1 ? "device" : "devices"} with notifications on`;
      });
  }

  console.log(failed ? `\n${failed} to fix.\n` : "\nEverything is ready.\n");
  if (!site.startsWith("https://")) console.log("This checked your computer only. For the live site: npm run setup:check -- https://YOUR-APP.vercel.app\n");
  process.exitCode = failed ? 1 : 0;
}

main().finally(() => db.$disconnect().catch(() => undefined));
