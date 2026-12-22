"use client";

import clsx from "clsx";
import { Plus } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";
import useSWR from "swr";
import { fetcher } from "@/lib/client/api";
import { useDebounced } from "@/lib/client/hooks";
import type { NoteSummaryDto } from "@/lib/types";
import { buttonClass } from "../ui/button";
import { EmptyState, Input, LoadError } from "../ui/controls";
import { NoteCard } from "./note-card";

/** List and editor side by side on large screens, one at a time on phones. */
export function NotesLayout({ children }: { children: ReactNode }) {
  const path = usePathname();
  const open = path !== "/notes";
  const [text, setText] = useState("");
  const query = useDebounced(text.trim());
  const { data, error, mutate } = useSWR<NoteSummaryDto[]>(`/api/notes${query ? `?q=${encodeURIComponent(query)}` : ""}`, fetcher, { keepPreviousData: true });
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
        <Input type="search" aria-label="Search notes" placeholder="Search notes" value={text} onChange={(e) => setText(e.target.value)} className="mb-5 bg-surface" />
        {error && !data ? <LoadError error={error} onRetry={() => void mutate()} /> : !data ? (
          <div className="grid gap-3">{[0, 1, 2].map((i) => <div key={i} className="skeleton h-24 rounded-2xl" />)}</div>
        ) : data.length === 0 ? (
          query ? <p className="text-base text-muted">No note matches “{query}”.</p> : (
            <EmptyState title="No notes yet" text="Write down a gift list, a phone number to call back, or anything you do not want to forget." />
          )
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
