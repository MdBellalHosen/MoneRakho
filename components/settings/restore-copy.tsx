"use client";

import { Upload } from "lucide-react";
import { useRef, useState, type ChangeEvent } from "react";
import { messageOf, request } from "@/lib/client/api";
import { useRefresh } from "@/lib/client/hooks";
import type { RestoreDto } from "@/lib/types";
import { Button } from "../ui/button";
import { Sheet } from "../ui/sheet";
import { useUi } from "../ui-provider";

/** Vercel accepts requests up to 4.5 MB. */
const MAX_SIZE = 4_000_000;

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
const things = ({ events, notes, categories }: RestoreDto) => {
  const parts = [events.add && plural(events.add, "event"), notes.add && plural(notes.add, "note"), categories && (categories === 1 ? "1 category" : `${categories} categories`)].filter(Boolean);
  return parts.length > 2 ? `${parts[0]}, ${parts[1]} and ${parts[2]}` : parts.join(" and ");
};

/** Choose a file, see what it adds, then restore. Nothing is saved before the second step. */
export function RestoreCopy({ onRestored }: { onRestored: () => void }) {
  const ui = useUi();
  const refresh = useRefresh();
  const input = useRef<HTMLInputElement>(null);
  const [copy, setCopy] = useState<{ data: unknown; found: RestoreDto } | null>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    try {
      await action();
    } catch (e) {
      ui.toast(messageOf(e), { tone: "error" });
    }
    setBusy(false);
  }

  function choose(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    void run(async () => {
      let data: unknown;
      try {
        data = JSON.parse(await file.text());
      } catch {
        throw new Error("This is not a copy from MoneRakho. Choose the .json file you downloaded here");
      }
      if (new Blob([JSON.stringify(data)]).size > MAX_SIZE) throw new Error("This file is too large to restore here. The limit is 4 MB");
      setCopy({ data, found: await request<RestoreDto>("/api/restore?check=1", "POST", data) });
      setOpen(true);
    });
  }

  const restore = () =>
    run(async () => {
      const done = await request<RestoreDto>("/api/restore", "POST", copy!.data);
      setOpen(false);
      ui.toast(things(done) ? `Restored ${things(done)}.` : "Everything was already here.");
      onRestored();
      await refresh();
    });

  const found = copy?.found;
  const adds = found && things(found);
  const same = found ? found.events.same + found.notes.same : 0;
  return (
    <>
      <Button disabled={busy} onClick={() => input.current?.click()}><Upload className="size-5" /> Restore from a copy</Button>
      <input ref={input} type="file" accept=".json,application/json" aria-label="Copy to restore" className="hidden" onChange={choose} />
      <Sheet
        open={open} onClose={() => setOpen(false)} title="Restore from a copy"
        footer={
          <div className="flex justify-end gap-2">
            <Button onClick={() => setOpen(false)}>{adds ? "Cancel" : "Close"}</Button>
            {adds && <Button variant="primary" disabled={busy} onClick={() => void restore()}>Restore</Button>}
          </div>
        }
      >
        {found && (
          <div className="space-y-3 text-base">
            <p className="text-muted">
              Downloaded on {new Date(found.exportedAt).toLocaleString("en-GB", { day: "numeric", month: "long", year: "numeric", hour: "numeric", minute: "2-digit", hour12: true })}
            </p>
            <p className="font-semibold">{adds ? `This adds ${adds}.` : "Everything in this copy is already in the app."}</p>
            {adds && (
              <p>
                {same > 0 && `${same} more ${same === 1 ? "is" : "are"} already here and will not change. `}
                Anything you deleted after this copy comes back. Reminders are set again for dates that are still ahead.
              </p>
            )}
          </div>
        )}
      </Sheet>
    </>
  );
}
