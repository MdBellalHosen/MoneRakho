import { exportData } from "@/lib/backup";
import { localNow } from "@/lib/dates";
import { toIcs } from "@/lib/ics";
import { withAuth } from "@/lib/session";
import { getSettings } from "@/lib/settings";

/** ?format=json (everything) or ?format=ics (events, opens in any calendar app) */
export const GET = withAuth(async (request) => {
  const settings = await getSettings();
  const format = new URL(request.url).searchParams.get("format") === "ics" ? "ics" : "json";
  const data = await exportData();
  const name = `monerakho-${localNow(new Date(), settings.timezone).date}.${format}`;
  const headers = { "Content-Disposition": `attachment; filename="${name}"`, "Cache-Control": "no-store" };

  return format === "ics"
    ? new Response(toIcs(data.events, settings), { headers: { ...headers, "Content-Type": "text/calendar; charset=utf-8" } })
    : new Response(JSON.stringify(data, null, 2), { headers: { ...headers, "Content-Type": "application/json; charset=utf-8" } });
});
