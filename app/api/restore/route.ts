import { previewRestore, readCopy, restoreCopy } from "@/lib/backup";
import { withAuth } from "@/lib/session";

export const maxDuration = 60;

/** Body: a file from /api/export?format=json. ?check=1 only says what would be added. */
export const POST = withAuth(async (request) => {
  const copy = readCopy(await request.json());
  return new URL(request.url).searchParams.has("check") ? previewRestore(copy) : restoreCopy(copy);
});
