import { execFileSync } from "node:child_process";
import { createServer } from "node:http";
import pg from "pg";
import { ADMIN } from "../../playwright.config";

/** Empties the test database, creates the admin and starts a stand-in for Gemini and Resend. */
export default async function setup() {
  const connectionString = process.env.TEST_DATABASE_URL!;
  const client = new pg.Client({ connectionString });
  await client.connect();
  await client.query(`TRUNCATE "Event","Note","Reminder","ReminderRule","EventException","EventDone","ChecklistItem","CronRun","WeeklySummary","ChatMessage","PushDevice","user","rateLimit" CASCADE`);
  await client.query(`UPDATE "Settings" SET "chatCanReadNotes" = false, "emailMode" = 'ALWAYS', "weekStart" = 0, "weeklyBackup" = false, "backupSentAt" = NULL, "backupTriedAt" = NULL, "backupError" = NULL, "defaultReminderTime" = '09:00'`);
  await client.end();
  execFileSync("npx", ["tsx", "scripts/admin-create.ts"], {
    env: { ...process.env, DATABASE_URL: connectionString, ADMIN_EMAIL: ADMIN.email, ADMIN_PASSWORD: ADMIN.password },
  });

  // First answer: ask for a tool. Second answer: repeat what the tool returned.
  let lastEmail = "{}";
  const gemini = createServer((request, response) => {
    let body = "";
    request.on("data", (chunk) => (body += chunk));
    request.on("end", () => {
      if (request.url === "/emails") {
        response.writeHead(200, { "Content-Type": "application/json" });
        if (request.method === "GET") return response.end(lastEmail);
        lastEmail = body;
        return response.end(JSON.stringify({ id: "email_1" }));
      }
      const { input, store } = JSON.parse(body);
      const last = input.at(-1);
      const question = last.type === "user_input" ? last.content[0].text : "";
      if (question.includes("limit")) {
        response.writeHead(429, { "Content-Type": "application/json" });
        return response.end(JSON.stringify({ error: { code: 429, message: "quota" } }));
      }
      const call = (name: string, args: object) => ({ type: "function_call", id: "call_1", name, arguments: args });
      const steps =
        last.type === "function_result"
          ? [{ type: "model_output", content: [{ type: "text", text: `Tool said: ${last.result}` }] }]
          : question.includes("add koro")
            ? [call("draft_event", { title: "Doctor appointment", date: `${new Date().getFullYear() + 1}-01-02`, start_time: "17:00" })]
            : question.includes("note")
              ? [call("search_notes", { text: "" })]
              : [call("get_next_events", { count: 1 })];
      response.writeHead(200, { "Content-Type": "application/json" });
      response.end(JSON.stringify({ id: "i_1", object: "interaction", status: "completed", store, steps }));
    });
  });
  await new Promise<void>((resolve) => gemini.listen(3199, resolve));
  return () => new Promise<void>((resolve) => void gemini.close(() => resolve()));
}
