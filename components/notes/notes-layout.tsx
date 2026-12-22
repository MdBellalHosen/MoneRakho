"use client";

import clsx from "clsx";
import { Plus } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";
import useSWR from "swr";
import { fetcher, messageOf, request } from "@/lib/client/api";
import { useDebounced, useOnline, useRefresh } from "@/lib/client/hooks";
import type { NoteView } from "@/lib/schemas";
import type { NoteSummaryDto } from "@/lib/types";
import { Button, buttonClass } from "../ui/button";
import { EmptyState, Input, LoadError, Segmented } from "../ui/controls";
import { useUi } from "../ui-provider";
import { NoteCard } from "./note-card";

const VIEWS: { value: NoteView; label: string }[] = [
  { value: "active", label: "Notes" }, { value: "archive", label: "Archive" }, { value: "deleted", label: "Deleted" },
];
const EMPTY: Record<NoteView, { title: string; text: string }> = {
  active: { title: "No notes yet", text: "Write down a gift list, a phone number to call back, or anything you do not want to forget." },
  archive: { title: "The archive is empty", text: "Archive a note to put it away without losing it." },
  deleted: { title: "No deleted notes", text: "Deleted notes stay here for 30 days." },
};

/** List and editor side by side on large screens, one at a time on phones. */
export function NotesLayout({ children }: { children: ReactNode }) {
  const path = usePathname();
  const open = path !== "/notes";
  const [text, setText] = useState("");
  const [view, setView] = useState<NoteView>("active");
  const query = useDebounced(text.trim());
  const { data, error, mutate } = useSWR<NoteSummaryDto[]>(`/api/notes?view=${view}${query ? `&q=${encodeURIComponent(query)}` : ""}`, fetcher);
  const pinned = data?.filter((n) => n.pinned) ?? [];
  const rest = data?.filter((n) => !n.pinned) ?? [];
  const cards = (notes: NoteSummaryDto[]) => (
    <div className={clsx("grid gap-3", !open && "sm:grid-cols-2 xl:grid-cols-3")}>
      {notes.map((n) => <NoteCard key={n.id} note={n} active={path === `/notes/${n.id}`} />)}
    </div>
  );

  return (
    <div className="flex flex-1">
      <section
        aria-label="All notes"
        className={clsx("w-full px-5 pt-5 pb-8 sm:px-8 sm:pt-8", open ? "hidden lg:sticky lg:top-0 lg:block lg:h-dvh lg:w-88 lg:shrink-0 lg:overflow-y-auto lg:border-r lg:border-line lg:px-5" : "mx-auto max-w-5xl")}
      >
        <header className="mb-4 flex items-center justify-between gap-3">
          <h1 className="text-title font-bold">Notes</h1>
          <Link href="/notes/new" className={buttonClass("primary")}><Plus className="size-5" /> New note</Link>
        </header>
        <Input type="search" aria-label="Search notes" placeholder="Search notes" value={text} onChange={(e) => setText(e.target.value)} className="mb-3 bg-surface" />
        <Segmented label="Show" value={view} options={VIEWS} onChange={setView} className="mb-5" />
        {error && !data ? <LoadError error={error} onRetry={() => void mutate()} /> : !data ? (
          <div className="grid gap-3">{[0, 1, 2].map((i) => <div key={i} className="skeleton h-24 rounded-2xl" />)}</div>
        ) : data.length === 0 ? (
          query ? <p className="text-base text-muted">No note matches “{query}”.</p> : (
            <EmptyState {...EMPTY[view]} />
          )
        ) : view === "deleted" ? (
          <ul className="divide-y divide-line">{data.map((n) => <DeletedNote key={n.id} note={n} />)}</ul>
        ) : (
          <div className="space-y-6">
            {pinned.length > 0 && <div><h2 className="mb-2 text-sm font-medium text-muted">Pinned</h2>{cards(pinned)}</div>}
            {rest.length > 0 && <div>{pinned.length > 0 && <h2 className="mb-2 text-sm font-medium text-muted">Others</h2>}{cards(rest)}</div>}
          </div>
        )}
      </section>
      {open && <div className="min-w-0 flex-1">{children}</div>}
    </div>
  );
}

function DeletedNote({ note }: { note: NoteSummaryDto }) {
  const ui = useUi();
  const online = useOnline();
  const refresh = useRefresh();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const title = note.title || note.preview || "Untitled note";

  async function run(action: () => Promise<unknown>, done: string) {
    setBusy(true);
    try {
      await action();
      await refresh();
      ui.toast(done);
    } catch (error) {
      ui.toast(messageOf(error), { tone: "error" });
      setBusy(false);
    }
  }

  return (
    <li className="py-3">
      <p className="truncate text-base font-semibold">{title}</p>
      {note.title && note.preview && <p className="truncate text-base text-muted">{note.preview}</p>}
      <div className="mt-2 flex flex-wrap gap-2">
        {confirming ? (
          <>
            <Button variant="danger" disabled={busy || !online} onClick={() => void run(() => request(`/api/notes/${note.id}?forever=1`, "DELETE"), "Note deleted forever.")}>Yes, delete forever</Button>
            <Button variant="plain" onClick={() => setConfirming(false)}>Keep it</Button>
          </>
        ) : (
          <>
            <Button disabled={busy || !online} aria-label={`Restore ${title}`} onClick={() => void run(() => request(`/api/notes/${note.id}/restore`, "POST"), "Note restored.")}>Restore</Button>
            <Button variant="plain" aria-label={`Delete ${title} forever`} onClick={() => setConfirming(true)}>Delete forever</Button>
          </>
        )}
      </div>
    </li>
  );
}
