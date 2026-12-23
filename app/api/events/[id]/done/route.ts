import { setDone } from "@/lib/events";
import { doneInput } from "@/lib/schemas";
import { withAuth } from "@/lib/session";

/** Marks one date of an event as done, or opens it again. */
export const POST = withAuth<{ id: string }>(async (request, { id }) => {
  const { date, done } = doneInput.parse(await request.json());
  await setDone(id, date, done);
});
