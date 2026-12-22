import { undoDeleteEvent } from "@/lib/events";
import { undoDelete } from "@/lib/schemas";
import { withAuth } from "@/lib/session";

export const POST = withAuth<{ id: string }>(async (request, { id }) =>
  undoDeleteEvent(id, undoDelete.parse(await request.json())),
);
