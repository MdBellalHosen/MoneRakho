import { restoreNote } from "@/lib/notes";
import { withAuth } from "@/lib/session";

export const POST = withAuth<{ id: string }>(async (_, { id }) => restoreNote(id));
