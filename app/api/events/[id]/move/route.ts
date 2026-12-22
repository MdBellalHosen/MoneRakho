import { moveEvent } from "@/lib/events";
import { moveInput } from "@/lib/schemas";
import { withAuth } from "@/lib/session";

/** Moves one date of an event, used by dragging in the month view. */
export const POST = withAuth<{ id: string }>(async (request, { id }) => {
  const { date, to } = moveInput.parse(await request.json());
  return moveEvent(id, date, to);
});
