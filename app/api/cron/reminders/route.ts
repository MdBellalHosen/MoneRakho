import { timingSafeEqual } from "node:crypto";
import { errorResponse } from "@/lib/http";
import { runReminders } from "@/lib/reminders/run";

export const maxDuration = 60;

function allowed(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || secret.length < 16) return false;
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/** Called by Vercel Schedules every 15 minutes, and by Supabase Cron every hour as a backup. */
export async function POST(request: Request) {
  if (!allowed(request)) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const agent = request.headers.get("user-agent") ?? "";
  const source = agent.startsWith("vercel") ? "vercel" : agent.startsWith("pg_net") ? "supabase" : "manual";
  try {
    return Response.json(await runReminders(source));
  } catch (error) {
    return errorResponse(error);
  }
}
