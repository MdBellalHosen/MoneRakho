import clsx from "clsx";
import { Lock, Pin } from "lucide-react";
import Link from "next/link";
import { shortDate } from "@/lib/dates";
import type { NoteSummaryDto } from "@/lib/types";
import { colorVar } from "../category";

export function NoteCard({ note, active }: { note: NoteSummaryDto; active?: boolean }) {
  const meta = [
    note.noteDate && shortDate(note.noteDate),
    note.itemsTotal > 0 && `${note.itemsDone} of ${note.itemsTotal} done`,
    ...note.tags.map((t) => `#${t}`),
  ].filter(Boolean);
  return (
    <Link
      href={`/notes/${note.id}`}
      aria-current={active ? "page" : undefined}
      className={clsx("block min-w-0 rounded-2xl p-4 transition-colors", active ? "outline-2 outline-primary" : "hover:opacity-85")}
      style={{ background: note.color ? `color-mix(in srgb, ${colorVar(note.color)} 13%, var(--surface))` : "var(--surface)" }}
    >
      <span className="flex items-start gap-2">
        <span className="min-w-0 flex-1 text-base leading-snug font-semibold wrap-anywhere">{note.title || "Untitled note"}</span>
        {note.isPrivate && <Lock aria-label="Private" className="mt-0.5 size-4 shrink-0 text-muted" />}
        {note.pinned && <Pin aria-label="Pinned" className="mt-0.5 size-4 shrink-0 fill-current text-muted" />}
      </span>
      {note.preview && <span className="mt-1 line-clamp-3 text-base leading-snug wrap-anywhere text-muted">{note.preview}</span>}
      {meta.length > 0 && <span className="tabular mt-2 block truncate text-sm text-muted">{meta.join(", ")}</span>}
    </Link>
  );
}
