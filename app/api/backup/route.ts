import { ApiError } from "@/lib/http";
import { loadSettings } from "@/lib/page-data";
import { withAuth } from "@/lib/session";
import { getSettings } from "@/lib/settings";
import { sendBackup } from "@/lib/weekly-backup";

export const maxDuration = 60;

/** Emails a copy now, so the person sees at once that it works. */
export const POST = withAuth(async () => {
  const error = await sendBackup((await getSettings()).timezone);
  if (error) throw new ApiError(502, `The copy was not sent: ${error}`);
  return loadSettings();
});
