import { deleteNote, getNote, updateNote } from "@/lib/notes";
import { notePatch } from "@/lib/schemas";
import { withAuth } from "@/lib/session";

type Params = { id: string };

export const GET = withAuth<Params>(async (_, { id }) => getNote(id));
export const PATCH = withAuth<Params>(async (request, { id }) => updateNote(id, notePatch.parse(await request.json())));
export const DELETE = withAuth<Params>(async (_, { id }) => deleteNote(id));
