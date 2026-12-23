import { randomBytes } from "node:crypto";
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";
import { parse } from "dotenv";
import { generateVAPIDKeys } from "web-push";

/**
 * Guided setup. Asks a few questions, then writes .env and .env.vercel,
 * creates the tables and the admin, and checks everything.
 * Run it again at any time: Enter keeps the value you already have.
 */

const read = (file: string) => (existsSync(file) ? parse(readFileSync(file)) : {});
const saved: Record<string, string> = read(".env");
const secret = () => randomBytes(32).toString("base64url");

let hidden = false;
const output = new Writable({
  write(chunk, _, done) {
    if (!hidden) process.stdout.write(chunk);
    done();
  },
});
const rl = createInterface({ input: process.stdin, output, terminal: true });

async function ask(question: string, { secret = false } = {}) {
  if (!secret) return (await rl.question(question)).trim();
  process.stdout.write(question);
  hidden = true;
  const answer = (await rl.question("")).trim();
  hidden = false;
  process.stdout.write(answer ? "(received)\n" : "\n");
  return answer;
}

/** Turns the address copied from Supabase, and the password, into the two addresses the app needs. */
export function databaseUrls(address: string, password: string) {
  // The placeholder [YOUR-DATABASE-PASSWORD] is not valid in an address, so take it out first.
  const url = new URL(address.replace(/^["']|["']$/g, "").replace(/:\[[^\]]*\]@/, "@"));
  if (!url.protocol.startsWith("postgres")) throw new Error("not a database address");
  // This also makes characters like @ and # safe.
  if (password) url.password = encodeURIComponent(password);
  if (!url.password) throw new Error("no password");
  const withPort = (port: string) => {
    const copy = new URL(url);
    if (copy.hostname.endsWith(".pooler.supabase.com")) copy.port = port;
    return copy.toString();
  };
  return { DATABASE_URL: withPort("6543"), DIRECT_URL: withPort("5432") };
}

async function askDatabase() {
  if (saved.DATABASE_URL && saved.DIRECT_URL && !/^n/i.test(await ask("   A database is already set. Keep it? (Y/n) ")))
    return { DATABASE_URL: saved.DATABASE_URL, DIRECT_URL: saved.DIRECT_URL };
  for (;;) {
    const address = await ask("   Paste the database address: ");
    const password = await ask("   Database password (you will not see it): ", { secret: true });
    try {
      return databaseUrls(address, password);
    } catch {
      console.log("   That did not work. The address starts with postgresql:// and the password cannot be empty.\n");
    }
  }
}

async function askKey(name: string, question: string) {
  const answer = await ask(`   ${question}${saved[name] ? " (Enter keeps the saved one)" : " (Enter to skip for now)"}: `, { secret: true });
  return answer || saved[name] || "";
}

function write(file: string, values: Record<string, string>) {
  // .env.example gives the order and the comments.
  const template = readFileSync(".env.example", "utf8");
  const text = template.replace(/^([A-Z0-9_]+)=.*$/gm, (line, key: string) => (key in values ? `${key}="${values[key]}"` : line));
  writeFileSync(file, text, { mode: 0o600 });
}

function run(script: string[], env = {}) {
  return spawnSync(process.execPath, script, { stdio: "inherit", env: { ...process.env, ...env } }).status === 0;
}
const tsx = "node_modules/tsx/dist/cli.mjs";

async function main() {
  console.log("\nMoneRakho setup. Passwords and keys stay in files on this computer.\n");

  console.log("1. Database (Supabase)");
  const database = await askDatabase();

  console.log("\n2. Your email. Reminders are copied to it, so use the address of your Resend account");
  let email = "";
  while (!/^[^@\s"]+@[^@\s"]+\.[^@\s"]+$/.test(email)) email = (await ask(`   Email${saved.REMINDER_EMAIL_TO ? ` (Enter keeps ${saved.REMINDER_EMAIL_TO})` : ""}: `)) || saved.REMINDER_EMAIL_TO || "";

  console.log("\n3. Optional keys. Without them only the chat or the email copy is off");
  const gemini = await askKey("GEMINI_API_KEY", "Gemini key, from aistudio.google.com");
  const resend = await askKey("RESEND_API_KEY", "Resend key, from resend.com");

  console.log("\n4. Address of your site on Vercel");
  const oldSite = read(".env.vercel").NEXT_PUBLIC_APP_URL || "https://mone-rakho.vercel.app";
  let site = "";
  while (!/^https:\/\/[^/\s"]+$/.test(site)) {
    const answer = (await ask(`   Address (Enter for ${oldSite}): `)) || oldSite;
    site = `https://${answer.replace(/^https?:\/\//, "").replace(/\/.*$/, "")}`;
  }
  rl.close();

  // New VAPID keys would break every phone that is already connected, so keep old ones.
  const vapid =
    saved.NEXT_PUBLIC_VAPID_PUBLIC_KEY && saved.VAPID_PRIVATE_KEY
      ? { publicKey: saved.NEXT_PUBLIC_VAPID_PUBLIC_KEY, privateKey: saved.VAPID_PRIVATE_KEY }
      : generateVAPIDKeys();

  const values: Record<string, string> = {
    ...saved,
    ...database,
    BETTER_AUTH_SECRET: saved.BETTER_AUTH_SECRET || secret(),
    CRON_SECRET: saved.CRON_SECRET || secret(),
    NEXT_PUBLIC_VAPID_PUBLIC_KEY: vapid.publicKey,
    VAPID_PRIVATE_KEY: vapid.privateKey,
    VAPID_SUBJECT: `mailto:${email}`,
    REMINDER_EMAIL_TO: email,
    GEMINI_API_KEY: gemini,
    RESEND_API_KEY: resend,
    BETTER_AUTH_URL: "http://localhost:3000",
    NEXT_PUBLIC_APP_URL: "http://localhost:3000",
  };
  write(".env", values);
  write(".env.vercel", { ...values, BETTER_AUTH_URL: site, NEXT_PUBLIC_APP_URL: site });
  console.log("\nSaved .env (for this computer) and .env.vercel (for Vercel).\n\n5. Creating the tables");

  if (!run(["node_modules/prisma/build/index.js", "migrate", "deploy"])) {
    console.log("\nThe database did not accept the connection. Check the password, then run `npm run setup` again and answer n at step 1.\n");
    process.exitCode = 1;
    return;
  }
  console.log("\n6. Login for the app. Choose any email and a new password");
  while (!run([tsx, "scripts/admin-create.ts"])) console.log("   Try again.");

  run([tsx, "scripts/setup-check.ts"]);
  console.log("Next: on Vercel, press Import .env and choose the file .env.vercel from this folder.\n");
}

// Tests import databaseUrls without starting the questions.
if (process.argv[1]?.replaceAll("\\", "/").endsWith("scripts/setup.ts")) void main();
else rl.close();
