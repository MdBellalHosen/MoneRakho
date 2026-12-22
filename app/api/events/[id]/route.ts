import { deleteEvent, getEvent, updateEvent } from "@/lib/events";
import { eventPatch, eventScope, localDate } from "@/lib/schemas";
import { withAuth } from "@/lib/session";

type Params = { id: string };

export const GET = withAuth<Params>(async (request, { id }) => {
  const date = localDate.safeParse(new URL(request.url).searchParams.get("date"));
  return getEvent(id, date.success ? date.data : undefined);
});

export const PATCH = withAuth<Params>(async (request, { id }) => {
  const { scope, date, data } = eventPatch.parse(await request.json());
  return updateEvent(id, scope, date, data);
});

/** ?scope=one|future&date=… */
export const DELETE = withAuth<Params>(async (request, { id }) => {
  const query = new URL(request.url).searchParams;
  const undo = await deleteEvent(id, eventScope.parse(query.get("scope")), localDate.parse(query.get("date")));
  return { undo };
});
