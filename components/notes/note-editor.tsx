"use client";

import clsx from "clsx";
import { Archive, ArchiveRestore, ArrowLeft, CalendarPlus, Check, Pin, Plus, Trash2, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import useSWR from "swr";
import { COLOR_KEYS } from "@/lib/categories";
import { fetcher, messageOf, request } from "@/lib/client/api";
import { useOnline, useRefresh, useToday } from "@/lib/client/hooks";
import { addDays, shortDate } from "@/lib/dates";
import type { NotePatch } from "@/lib/schemas";
import type { CalendarDto, NoteDto } from "@/lib/types";
import { colorVar } from "../category";
import { Button, IconButton } from "../ui/button";
import { Field, Input, LoadError, Select, SwitchRow } from "../ui/controls";
import { useUi } from "../ui-provider";

interface Item {
  key: number;
  text: string;
  done: boolean;
}
interface Draft {
  title: string;
  body: string;
  items: Item[];
  pinned: boolean;
  isPrivate: boolean;
  archived: boolean;
  color: NoteDto["color"];
  tags: string[];
  noteDate: string | null;
  eventId: string | null;
}

let nextKey = 1;
const newItem = (text = "", done = false): Item => ({ key: nextKey++, text, done });
const EMPTY: Draft = { title: "", body: "", items: [], pinned: false, isPrivate: false, archived: false, color: null, tags: [], noteDate: null, eventId: null };

export function NoteEditor({ id }: { id: string | null }) {
  const { data, error, mutate } = useSWR<NoteDto>(id && `/api/notes/${id}`, fetcher, {
    // The editor holds the newest text, so never replace it while the note is open.
    revalidateOnFocus: false, revalidateOnReconnect: false, revalidateIfStale: true,
  });
  if (id && error && !data) return <div className="p-5 sm:p-8"><LoadError error={error} onRetry={() => void mutate()} /></div>;
  if (id && !data) return <div aria-label="Loading" className="space-y-3 p-5 sm:p-8"><div className="skeleton h-9 w-1/2" /><div className="skeleton h-40 w-full" /></div>;
  return <Editor id={id} note={data ?? null} />;
}

function Editor({ id: initialId, note }: { id: string | null; note: NoteDto | null }) {
  const ui = useUi();
  const router = useRouter();
  const online = useOnline();
  const refresh = useRefresh();
  const [draft, setDraft] = useState<Draft>(() => (note ? { ...note, items: note.items.map((i) => newItem(i.text, i.done)) } : EMPTY));
  const [status, setStatus] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [tag, setTag] = useState("");
  const [id, setId] = useState(initialId);

  // Saves run one after another, so an older text can never overwrite a newer one.
  const idRef = useRef(initialId);
  const pending = useRef<Partial<Draft>>({});
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const queue = useRef<Promise<void>>(Promise.resolve());
  const gone = useRef(false);

  const flush = useCallback(() => {
    clearTimeout(timer.current);
    queue.current = queue.current.then(async () => {
      const changes = pending.current;
      if (gone.current || Object.keys(changes).length === 0) return;
      pending.current = {};
      const patch = {
        ...changes,
        ...(changes.items ? { items: changes.items.filter((i) => i.text.trim()).map(({ text, done }) => ({ text, done })) } : {}),
      } as NotePatch;
      try {
        if (idRef.current) await request(`/api/notes/${idRef.current}`, "PATCH", patch);
        else {
          const created = await request<{ id: string }>("/api/notes", "POST", patch);
          idRef.current = created.id;
          setId(created.id);
          window.history.replaceState(null, "", `/notes/${created.id}`);
        }
        setStatus(Object.keys(pending.current).length ? "saving" : "saved");
        await refresh();
      } catch (error) {
        // Keep the changes, newest first, and try again with the next edit or tap.
        pending.current = { ...changes, ...pending.current };
        setStatus("error");
        console.error(error);
      }
    });
    return queue.current;
  }, [refresh]);

  // Save what is left when the note is closed or the app goes to the background.
  useEffect(() => {
    const onHide = () => document.visibilityState === "hidden" && void flush();
    document.addEventListener("visibilitychange", onHide);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      void flush();
    };
  }, [flush]);

  function change(patch: Partial<Draft>) {
    setDraft((d) => ({ ...d, ...patch }));
    pending.current = { ...pending.current, ...patch };
    setStatus("saving");
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), 600);
  }

  async function remove() {
    await flush();
    const target = idRef.current;
    gone.current = true;
    router.push("/notes");
    if (!target) return;
    try {
      await request(`/api/notes/${target}`, "DELETE");
      await refresh();
      ui.toast("Note deleted.", {
        action: {
          label: "Undo",
          run: () => void request(`/api/notes/${target}/restore`, "POST").then(refresh).then(() => ui.toast("Note restored.")).catch((e) => ui.toast(messageOf(e), { tone: "error" })),
        },
      });
    } catch (error) {
      ui.toast(messageOf(error), { tone: "error" });
    }
  }

  /** With `focus`, the cursor moves in the same tap. iPhone hides the keyboard if it moves later. */
  function setItems(items: Item[], focus?: number) {
    if (focus === undefined) return change({ items });
    flushSync(() => change({ items }));
    itemsRef.current?.querySelectorAll<HTMLInputElement>("input[data-item]")[focus]?.focus();
  }
  const itemsRef = useRef<HTMLUListElement>(null);

  function addTag() {
    const value = tag.trim().replace(/^#/, "").toLowerCase();
    setTag("");
    if (value && !draft.tags.includes(value) && draft.tags.length < 10) change({ tags: [...draft.tags, value.slice(0, 30)] });
  }

  return (
    <article className="mx-auto w-full max-w-3xl px-5 pt-3 pb-10 sm:px-8 sm:pt-6">
      {/* On large screens the list next to the note already has the page title. */}
      <h1 className="sr-only lg:hidden">{draft.title || "Note"}</h1>
      <div className="mb-2 flex items-center">
        <Link href="/notes" className="-ml-2 inline-flex min-h-11 items-center gap-1.5 rounded-xl px-2 font-semibold text-primary hover:bg-sunken lg:hidden">
          <ArrowLeft className="size-5" /> Notes
        </Link>
        <p role="status" className={clsx("mr-1 ml-auto text-sm", status === "error" ? "text-danger" : "text-muted")}>
          {!online ? "Offline" : status === "saving" ? "Saving…" : status === "saved" ? "Saved" : status === "error" && (
            <button type="button" className="min-h-11 font-semibold underline underline-offset-4" onClick={() => { setStatus("saving"); void flush(); }}>Not saved. Try again</button>
          )}
        </p>
        <IconButton label={draft.pinned ? "Unpin" : "Pin"} aria-pressed={draft.pinned} disabled={!online} onClick={() => change({ pinned: !draft.pinned })} className={draft.pinned ? "text-primary" : ""}>
          <Pin className={clsx("size-5.5", draft.pinned && "fill-current")} />
        </IconButton>
        <IconButton
          label={draft.archived ? "Take out of the archive" : "Archive"} disabled={!online || (!id && !draft.title && !draft.body)}
          onClick={async () => {
            const archived = !draft.archived;
            change({ archived });
            await flush();
            ui.toast(archived ? "Note archived." : "Note is back in your list.", { action: { label: "Undo", run: () => { change({ archived: !archived }); void flush(); } } });
          }}
        >
          {draft.archived ? <ArchiveRestore className="size-5.5" /> : <Archive className="size-5.5" />}
        </IconButton>
        <IconButton label="Delete note" disabled={!online} onClick={() => void remove()}><Trash2 className="size-5.5" /></IconButton>
      </div>

      <fieldset disabled={!online} className="min-w-0">
        <input
          aria-label="Title" placeholder="Title" maxLength={200} value={draft.title} autoFocus={!initialId}
          onChange={(e) => change({ title: e.target.value })}
          className="w-full bg-transparent text-title font-bold outline-none placeholder:text-muted/70"
        />
        <GrowingText label="Note" value={draft.body} onChange={(body) => change({ body })} />

        <ul ref={itemsRef} className="mt-3">
          <AnimatePresence initial={false}>
            {draft.items.map((item, i) => (
              <motion.li
                key={item.key} initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.16 }}
                className="group flex items-center gap-1"
              >
                <button
                  type="button" role="checkbox" aria-checked={item.done} aria-label={item.text || "New item"}
                  onClick={() => setItems(draft.items.map((x) => (x === item ? { ...x, done: !x.done } : x)))}
                  className="-ml-2.5 flex size-11 shrink-0 items-center justify-center"
                >
                  <span className={clsx("flex size-6 items-center justify-center rounded-full border-2 transition-colors duration-150", item.done ? "border-primary bg-primary text-on-primary" : "border-muted")}>
                    <svg viewBox="0 0 16 16" className="size-4" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                      <motion.path d="M3.5 8.5l3 3 6-7" initial={false} animate={{ pathLength: item.done ? 1 : 0, opacity: item.done ? 1 : 0 }} transition={{ duration: 0.18 }} />
                    </svg>
                  </span>
                </button>
                <input
                  data-item aria-label={`Item ${i + 1}`} value={item.text} maxLength={500} enterKeyHint="next"
                  onChange={(e) => setItems(draft.items.map((x) => (x === item ? { ...x, text: e.target.value } : x)))}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                      e.preventDefault();
                      setItems([...draft.items.slice(0, i + 1), newItem(), ...draft.items.slice(i + 1)], i + 1);
                    } else if (e.key === "Backspace" && item.text === "") {
                      e.preventDefault();
                      setItems(draft.items.filter((x) => x !== item), Math.max(0, i - 1));
                    }
                  }}
                  className={clsx("min-h-11 min-w-0 flex-1 bg-transparent text-base outline-none transition-colors duration-200", item.done && "text-muted line-through")}
                />
                <IconButton label={`Remove ${item.text || "item"}`} className="opacity-60 hover:opacity-100" onClick={() => setItems(draft.items.filter((x) => x !== item))}><X className="size-4.5" /></IconButton>
              </motion.li>
            ))}
          </AnimatePresence>
        </ul>
        <Button variant="plain" className="-ml-3 px-3" onClick={() => { setItems([...draft.items, newItem()], draft.items.length); }}>
          <Plus className="size-5" /> Add checklist item
        </Button>

        <div className="mt-6 space-y-5 border-t border-line pt-5">
          <SwitchRow label="Private" hint="The chat can never read this note." checked={draft.isPrivate} onChange={(isPrivate) => change({ isPrivate })} />
          <div className="flex flex-col gap-4 sm:flex-row">
            <Field label="Show on date" className="flex-1">
              {(p) => <Input {...p} type="date" value={draft.noteDate ?? ""} onChange={(e) => change({ noteDate: e.target.value || null })} className="bg-surface" />}
            </Field>
            <EventLink value={draft.eventId} current={note?.event ?? null} onChange={(eventId) => change({ eventId })} />
          </div>

          <div>
            <p id="note-colour" className="mb-1 text-sm font-medium text-muted">Colour</p>
            <div role="radiogroup" aria-labelledby="note-colour" className="-ml-2 flex flex-wrap">
              {[null, ...COLOR_KEYS].map((key) => (
                <button key={key ?? "none"} type="button" role="radio" aria-checked={draft.color === key} aria-label={key ?? "No colour"} onClick={() => change({ color: key })} className="flex size-11 items-center justify-center">
                  <span className={clsx("flex size-7 items-center justify-center rounded-full", !key && "border-2 border-line")} style={{ background: key ? colorVar(key) : undefined }}>
                    {draft.color === key && <Check className={clsx("size-4", key && "text-surface")} strokeWidth={3} />}
                  </span>
                </button>
              ))}
            </div>
          </div>

          <div>
            {draft.tags.length > 0 && (
              <ul className="mb-2 flex flex-wrap gap-2">
                {draft.tags.map((t) => (
                  <li key={t} className="flex items-center rounded-full bg-sunken pl-3.5 text-base">
                    #{t}
                    <button type="button" aria-label={`Remove tag ${t}`} onClick={() => change({ tags: draft.tags.filter((x) => x !== t) })} className="flex size-10 items-center justify-center text-muted hover:text-text"><X className="size-4" /></button>
                  </li>
                ))}
              </ul>
            )}
            <Field label="Add tag">
              {(p) => (
                <Input {...p} value={tag} maxLength={30} autoCapitalize="none" enterKeyHint="done" className="bg-surface sm:max-w-64"
                  onChange={(e) => setTag(e.target.value)} onBlur={addTag}
                  onKeyDown={(e) => { if (e.key === "Enter" || e.key === ",") { e.preventDefault(); addTag(); } }} />
              )}
            </Field>
          </div>

          <Button
            onClick={async () => {
              await flush();
              ui.newEvent({ title: draft.title.slice(0, 120), description: draft.body.slice(0, 2000), ...(draft.noteDate ? { startDate: draft.noteDate } : {}), noteId: idRef.current ?? undefined });
            }}
            disabled={!id && !draft.title && !draft.body}
          >
            <CalendarPlus className="size-5" /> Turn into event
          </Button>
        </div>
      </fieldset>
    </article>
  );
}

function GrowingText({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return (
    // The hidden copy gives the box the height of its text.
    <div className="mt-2 grid text-base leading-relaxed">
      <div aria-hidden className="invisible min-h-24 wrap-anywhere whitespace-pre-wrap [grid-area:1/1]">{value + "\n"}</div>
      <textarea aria-label={label} placeholder="Write something" value={value} onChange={(e) => onChange(e.target.value)} className="resize-none overflow-hidden bg-transparent outline-none [grid-area:1/1]" />
    </div>
  );
}

function EventLink({ value, current, onChange }: { value: string | null; current: NoteDto["event"]; onChange: (id: string | null) => void }) {
  const today = useToday();
  const { data } = useSWR<CalendarDto>(`/api/events?from=${today}&to=${addDays(today, 365)}`, fetcher);
  const options = new Map<string, string>();
  if (current) options.set(current.id, `${current.title}, ${shortDate(current.date)}`);
  for (const e of data?.events ?? []) if (!options.has(e.id)) options.set(e.id, `${e.title}, ${shortDate(e.date)}`);
  return (
    <Field label="Linked event" className="flex-1">
      {(p) => (
        <Select {...p} value={value ?? ""} onChange={(e) => onChange(e.target.value || null)} className="bg-surface">
          <option value="">No event</option>
          {[...options].map(([id, text]) => <option key={id} value={id}>{text}</option>)}
        </Select>
      )}
    </Field>
  );
}
