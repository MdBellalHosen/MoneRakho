"use client";

import { messageOf, request } from "@/lib/client/api";
import { useRefresh } from "@/lib/client/hooks";
import { useUi } from "../ui-provider";

/** Marks one date of an event as done, or opens it again. Both can be undone. */
export function useDone() {
  const ui = useUi();
  const refresh = useRefresh();

  return async function setDone(event: { id: string; date: string }, done: boolean) {
    const save = (value: boolean) => request(`/api/events/${event.id}/done`, "POST", { date: event.date, done: value }).then(refresh);
    try {
      await save(done);
      if (!done) return ui.toast("Open again. Reminders that are still ahead are back.");
      ui.toast("Done. No more reminders for this one.", {
        action: { label: "Undo", run: () => void save(false).catch((e) => ui.toast(messageOf(e), { tone: "error" })) },
      });
    } catch (e) {
      ui.toast(messageOf(e), { tone: "error" });
    }
  };
}
