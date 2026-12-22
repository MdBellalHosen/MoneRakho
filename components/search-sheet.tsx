"use client";

import { useState } from "react";
import useSWR from "swr";
import { fetcher } from "@/lib/client/api";
import { useDebounced } from "@/lib/client/hooks";
import { shortDate, parts } from "@/lib/dates";
import type { NoteSummaryDto, OccurrenceDto } from "@/lib/types";
import { NoteRow } from "./events/day-list";
import { EventRow } from "./events/event-row";
import { Input, LoadError } from "./ui/controls";
import { Sheet } from "./ui/sheet";

export function SearchSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [text, setText] = useState("");
  const query = useDebounced(text.trim());
  const url = open && query ? encodeURIComponent(query) : null;
  const events = useSWR<OccurrenceDto[]>(url && `/api/events?q=${url}`, fetcher, { keepPreviousData: true });
  const notes = useSWR<NoteSummaryDto[]>(url && `/api/notes?q=${url}`, fetcher, { keepPreviousData: true });
  const error = events.error ?? notes.error;
  const nothing = query && events.data?.length === 0 && notes.data?.length === 0;

  return (
    <Sheet open={open} onClose={onClose} title="Search">
      <Input
        autoFocus type="search" aria-label="Search events and notes" placeholder="Search events and notes"
        value={text} onChange={(e) => setText(e.target.value)}
      />
      <div className="mt-4 min-h-48" aria-live="polite">
        {error && <LoadError error={error} onRetry={() => { void events.mutate(); void notes.mutate(); }} />}
        {nothing && <p className="text-base text-muted">Nothing matches “{query}”.</p>}
        {query && !!events.data?.length && (
          <section>
            <h2 className="text-sm font-medium text-muted">Events</h2>
            {events.data.map((e) => <EventRow key={e.id} event={e} note={`${shortDate(e.date)} ${parts(e.date).year}`} />)}
          </section>
        )}
        {query && !!notes.data?.length && (
          <section className="mt-4" onClick={onClose}>
            <h2 className="text-sm font-medium text-muted">Notes</h2>
            {notes.data.map((n) => <NoteRow key={n.id} note={{ id: n.id, title: n.title || n.preview }} />)}
          </section>
        )}
      </div>
    </Sheet>
  );
}
