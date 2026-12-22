import { localNow } from "@/lib/dates";
import { db } from "@/lib/db";
import { toIcs } from "@/lib/ics";
import { withAuth } from "@/lib/session";
import { getSettings } from "@/lib/settings";

/** ?format=json (everything) or ?format=ics (events, opens in any calendar app) */
export const GET = withAuth(async (request) => {
  const settings = await getSettings();
  const format = new URL(request.url).searchParams.get("format") === "ics" ? "ics" : "json";
  const events = await db.event.findMany({
    where: { deletedAt: null },
    include: { category: true, exceptions: true, rules: true },
    orderBy: { startDate: "asc" },
  });
  const name = `monerakho-${localNow(new Date(), settings.timezone).date}.${format}`;
  const headers = { "Content-Disposition": `attachment; filename="${name}"`, "Cache-Control": "no-store" };

  if (format === "ics")
    return new Response(toIcs(events, settings), { headers: { ...headers, "Content-Type": "text/calendar; charset=utf-8" } });

  const notes = await db.note.findMany({ where: { deletedAt: null }, include: { items: { orderBy: { order: "asc" } } } });
  const { id: _, remindersSeenAt: __, updatedAt: ___, ...plain } = settings;
  return new Response(JSON.stringify({ exportedAt: new Date(), settings: plain, events, notes }, null, 2), {
    headers: { ...headers, "Content-Type": "application/json; charset=utf-8" },
  });
});
