import { createNote, findNotes, toNoteSummary } from "@/lib/notes";
import { notePatch, noteView } from "@/lib/schemas";
import { withAuth } from "@/lib/session";

export const GET = withAuth(async (request) => {
  const query = new URL(request.url).searchParams;
  const view = noteView.catch("active").parse(query.get("view"));
  return (await findNotes({ text: query.get("q")?.trim() || undefined, view })).map(toNoteSummary);
});

export const POST = withAuth(async (request) => createNote(notePatch.parse(await request.json())));
