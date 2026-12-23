import "dotenv/config";
import pg from "pg";

/**
 * Turns on the backup schedule in Supabase: every hour it asks the live site to send due reminders.
 *   npm run setup:backup -- https://your-app.vercel.app
 * Safe to run again, for example after CRON_SECRET or the address changed.
 */

const JOB = "send-reminders-backup";
const SQL = `
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'app_url') || '/api/cron/reminders',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 30000
  );`;

async function main() {
  const site = process.argv.find((a) => a.startsWith("https://"))?.replace(/\/+$/, "");
  if (!site) throw new Error("Add the address of your site: npm run setup:backup -- https://YOUR-APP.vercel.app");
  const secret = process.env.CRON_SECRET;
  const address = process.env.DIRECT_URL;
  if (!secret || !address) throw new Error("CRON_SECRET or DIRECT_URL is missing. Run `npm run setup` first");

  // Only save a secret that the live site accepts.
  const answer = await fetch(`${site}/api/cron/reminders`, { method: "POST", headers: { Authorization: `Bearer ${secret}` } });
  if (answer.status === 401) throw new Error("The site refused CRON_SECRET. It must be the same in .env and on Vercel");
  if (!answer.ok) throw new Error(`The site answered ${answer.status}. Check the address and the deployment`);
  console.log("  OK   The live site accepts the secret");

  const url = new URL(address);
  const local = ["localhost", "127.0.0.1"].includes(url.hostname);
  url.searchParams.delete("sslmode");
  const client = new pg.Client({ connectionString: url.toString(), ssl: local ? false : { rejectUnauthorized: false } });
  await client.connect();
  try {
    await client.query("create extension if not exists pg_cron");
    await client.query("create extension if not exists pg_net with schema extensions");
    console.log("  OK   Supabase extensions are on");

    // Supabase Vault keeps both values encrypted, so the secret is not readable in the job.
    for (const [name, value] of [["app_url", site], ["cron_secret", secret]]) {
      const { rows } = await client.query("select id from vault.secrets where name = $1", [name]);
      if (rows[0]) await client.query("select vault.update_secret($1::uuid, $2)", [rows[0].id, value]);
      else await client.query("select vault.create_secret($1, $2)", [value, name]);
    }
    // The same job name replaces the old job.
    await client.query("select cron.schedule($1, $2, $3)", [JOB, "7 * * * *", SQL]);
    console.log("  OK   Backup schedule is on. It runs every hour at 7 minutes past");

    await client.query(SQL);
    process.stdout.write("  ...  Testing it once now");
    for (let i = 0; i < 20; i++) {
      await new Promise((r) => setTimeout(r, 1500));
      process.stdout.write(".");
      const { rows } = await client.query(`select 1 from "CronRun" where source = 'supabase' and "finishedAt" is not null and "startedAt" > now() - interval '2 minutes'`);
      if (rows.length) {
        console.log("\n  OK   Supabase reached the site\n\nThe backup works.\n");
        return;
      }
    }
    throw new Error("\nThe schedule is saved, but the test did not arrive within 30 seconds. Run this command again in a few minutes");
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  // Database errors can contain the address, with the password in it.
  console.error(` FIX   ${(error as Error).message.replace(/postgres(ql)?:\/\/\S+/g, "(address hidden)")}\n`);
  process.exitCode = 1;
});
