import { createNote, findNotes, toNoteSummary } from "@/lib/notes";
import { notePatch } from "@/lib/schemas";
import { withAuth } from "@/lib/session";

export const GET = withAuth(async (request) => {
  const text = new URL(request.url).searchParams.get("q")?.trim() || undefined;
  return (await findNotes({ text })).map(toNoteSummary);
});

export const POST = withAuth(async (request) => createNote(notePatch.parse(await request.json())));
