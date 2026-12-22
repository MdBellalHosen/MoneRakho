"use client";

import clsx from "clsx";
import { ArrowUp, CalendarPlus, Check, Trash2 } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import useSWR from "swr";
import type { QuickKind } from "@/lib/ai/chat";
import { fetcher, messageOf, request } from "@/lib/client/api";
import { useOnline, useRefresh, useSettings } from "@/lib/client/hooks";
import { displayTime, shortDate } from "@/lib/dates";
import type { ChatMessageDto, DraftEventDto } from "@/lib/types";
import { EventRow } from "../events/event-row";
import { Button, IconButton } from "../ui/button";
import { LoadError } from "../ui/controls";
import { useUi } from "../ui-provider";

const QUICK: { kind: QuickKind; label: string }[] = [
  { kind: "today", label: "Today" }, { kind: "week", label: "This week" }, { kind: "next", label: "Next event" },
];
const EXAMPLES = ["30 tarikh e ki ache?", "আমার পরের ইভেন্ট কবে?", "How do I turn on notifications?"];

const local = (role: ChatMessageDto["role"], content: string): ChatMessageDto => ({
  id: `local-${crypto.randomUUID()}`, role, content, events: [], draft: null, createdAt: new Date().toISOString(),
});

export function ChatPage() {
  const ui = useUi();
  const online = useOnline();
  const { data: settings } = useSettings();
  const { data: messages, error, mutate } = useSWR<ChatMessageDto[]>("/api/chat", fetcher, { revalidateOnFocus: false });
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<{ text: string; retry: string } | null>(null);
  const [confirming, setConfirming] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  const first = useRef(true);

  useEffect(() => {
    if (!messages) return;
    end.current?.scrollIntoView({ behavior: first.current ? "instant" : "smooth", block: "end" });
    first.current = false;
  }, [messages, busy, problem]);

  const append = (...added: ChatMessageDto[]) => mutate((list) => [...(list ?? []), ...added], { revalidate: false });

  async function ask(question: string) {
    const message = question.trim();
    if (!message || busy) return;
    setText("");
    setProblem(null);
    setBusy(true);
    const mine = local("user", message);
    await append(mine);
    try {
      await append(await request<ChatMessageDto>("/api/chat", "POST", { message }));
    } catch (e) {
      // The question was not saved, so take it back and offer to send it again.
      await mutate((list) => list?.filter((m) => m.id !== mine.id), { revalidate: false });
      setProblem({ text: messageOf(e), retry: message });
    } finally {
      setBusy(false);
    }
  }

  async function quick(kind: QuickKind) {
    setProblem(null);
    setBusy(true);
    try {
      await append(await request<ChatMessageDto>("/api/chat/quick", "POST", { kind }));
    } catch (e) {
      ui.toast(messageOf(e), { tone: "error" });
    } finally {
      setBusy(false);
    }
  }

  async function clear() {
    try {
      await request("/api/chat", "DELETE");
      await mutate([], { revalidate: false });
    } catch (e) {
      ui.toast(messageOf(e), { tone: "error" });
    }
    setConfirming(false);
  }

  const empty = messages?.length === 0 && !busy;

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col px-5 sm:px-8">
      <header className="sticky top-0 z-10 flex items-center justify-between gap-3 bg-bg pt-5 pb-2 sm:pt-8">
        <h1 className="text-title font-bold">Chat</h1>
        {!!messages?.length && (confirming ? (
          <div className="flex items-center gap-1">
            <Button variant="danger" onClick={() => void clear()}>Clear chat</Button>
            <Button variant="plain" onClick={() => setConfirming(false)}>Keep</Button>
          </div>
        ) : (
          <IconButton label="Clear chat" className="-mr-2" onClick={() => setConfirming(true)}><Trash2 className="size-5.5" /></IconButton>
        ))}
      </header>

      <div role="log" aria-label="Messages" className="flex flex-1 flex-col justify-end gap-3 py-4">
        {error && !messages && <LoadError error={error} onRetry={() => void mutate()} />}
        {empty && (
          <div className="my-auto">
            <p className="text-section font-semibold">Ask about your events, notes or this app</p>
            <p className="mt-1 text-base text-muted">Bangla, Banglish or English.</p>
            {settings?.chatReady && (
              <div className="mt-4 flex flex-col items-start gap-2">
                {EXAMPLES.map((q) => (
                  <button key={q} type="button" onClick={() => void ask(q)} className="min-h-11 rounded-2xl bg-surface px-4 py-2 text-left text-base transition-colors hover:bg-sunken">{q}</button>
                ))}
              </div>
            )}
            <p className="mt-5 max-w-prose text-sm text-muted">
              Questions, and the events needed to answer them, go to Google&apos;s Gemini. On its free plan Google may use them to improve its products.{" "}
              {settings?.chatCanReadNotes ? "Private notes are never sent." : "Your notes are not sent."}{" "}
              <Link href="/settings#chat" className="font-semibold text-primary underline underline-offset-4">Change</Link>
            </p>
          </div>
        )}
        {messages?.map((m) => <Message key={m.id} message={m} />)}
        {busy && <Thinking />}
        {problem && (
          <div role="alert" className="rounded-2xl bg-surface p-4">
            <p className="text-base">{problem.text}.</p>
            <Button className="mt-3" onClick={() => void ask(problem.retry)}>Send again</Button>
          </div>
        )}
        <div ref={end} className="scroll-mb-40" />
      </div>

      <div className="sticky bottom-[calc(3.6rem+env(safe-area-inset-bottom))] z-10 -mx-5 bg-bg px-5 pt-1 pb-3 sm:bottom-0 sm:-mx-8 sm:px-8 sm:pb-6">
        <div className="no-scrollbar -mx-5 mb-2.5 flex gap-2 overflow-x-auto px-5 sm:-mx-8 sm:px-8">
          {QUICK.map((q) => (
            <button key={q.kind} type="button" disabled={busy || !online} onClick={() => void quick(q.kind)} className="min-h-11 shrink-0 rounded-full border border-line bg-surface px-4 text-base font-semibold transition-colors hover:bg-sunken disabled:opacity-50">
              {q.label}
            </button>
          ))}
        </div>
        {settings && !settings.chatReady ? (
          <p className="rounded-2xl bg-surface p-4 text-base text-muted">Typed questions need a free Gemini key. Add GEMINI_API_KEY to the project, then deploy again. The buttons above already work.</p>
        ) : (
          <form
            onSubmit={(e) => { e.preventDefault(); void ask(text); }}
            className="flex items-end gap-2 rounded-3xl border border-line bg-surface p-1.5 pl-4 transition-colors focus-within:border-primary"
          >
            <textarea
              aria-label="Your question" placeholder={online ? "Ask a question" : "You are offline"} rows={1} maxLength={1000} value={text} disabled={!online}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void ask(text); } }}
              className="field-sizing-content max-h-36 min-h-11 flex-1 resize-none bg-transparent py-2.5 text-base outline-none"
            />
            <button type="submit" aria-label="Send" disabled={busy || !online || !text.trim()} className="flex size-11 shrink-0 items-center justify-center rounded-full bg-primary text-on-primary transition-opacity disabled:opacity-35">
              <ArrowUp className="size-5.5" strokeWidth={2.5} />
            </button>
          </form>
        )}
      </div>
    </div>
  );
}

function Message({ message }: { message: ChatMessageDto }) {
  const mine = message.role === "user";
  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2 }} className={clsx("flex flex-col gap-2", mine ? "items-end" : "items-start")}>
      <p className={clsx("max-w-[85%] rounded-3xl px-4 py-2.5 text-base wrap-anywhere whitespace-pre-wrap", mine ? "rounded-br-lg bg-primary text-on-primary" : "rounded-bl-lg bg-surface")}>
        <span className="sr-only">{mine ? "You: " : "Answer: "}</span>{message.content}
      </p>
      {message.events.length > 0 && (
        <div className="w-full max-w-md rounded-3xl bg-surface px-5 py-1.5">
          {message.events.map((e) => <EventRow key={`${e.id}-${e.date}`} event={e} note={shortDate(e.date)} />)}
        </div>
      )}
      {message.draft && <DraftCard draft={message.draft} />}
    </motion.div>
  );
}

/** Nothing is saved until the person taps Add. */
function DraftCard({ draft }: { draft: DraftEventDto }) {
  const ui = useUi();
  const refresh = useRefresh();
  const { data: settings } = useSettings();
  const [state, setState] = useState<"ready" | "busy" | "added">("ready");
  const fields = {
    title: draft.title, startDate: draft.date, location: draft.location, allDay: !draft.startTime, startTime: draft.startTime,
    reminders: settings?.defaultReminders ?? [], categoryId: settings?.categories[0]?.id ?? null,
  };

  async function add() {
    setState("busy");
    try {
      const { id, date } = await request<{ id: string; date: string }>("/api/events", "POST", fields);
      setState("added");
      await refresh();
      ui.toast("Event added.", { action: { label: "Open", run: () => ui.openEvent(id, date) } });
    } catch (e) {
      setState("ready");
      ui.toast(messageOf(e), { tone: "error" });
    }
  }

  return (
    <div className="w-full max-w-md rounded-3xl bg-surface p-5">
      <p className="text-section font-semibold wrap-anywhere">{draft.title}</p>
      <p className="tabular text-base text-muted">{[shortDate(draft.date), draft.startTime ? displayTime(draft.startTime) : "All day", draft.location].filter(Boolean).join(", ")}</p>
      <div className="mt-4 flex gap-2">
        {state === "added" ? (
          <p className="flex min-h-11 items-center gap-2 font-semibold text-primary"><Check className="size-5" /> Added</p>
        ) : (
          <>
            <Button variant="primary" disabled={state === "busy" || !settings} onClick={() => void add()}><CalendarPlus className="size-5" /> Add</Button>
            <Button onClick={() => ui.newEvent(fields)}>Change first</Button>
          </>
        )}
      </div>
    </div>
  );
}

function Thinking() {
  return (
    <div role="status" aria-label="Thinking" className="flex w-fit gap-1.5 rounded-3xl rounded-bl-lg bg-surface px-4 py-4">
      {[0, 1, 2].map((i) => (
        <motion.span key={i} className="size-2 rounded-full bg-muted" animate={{ opacity: [0.3, 1, 0.3], y: [0, -3, 0] }} transition={{ duration: 0.9, repeat: Infinity, delay: i * 0.15 }} />
      ))}
    </div>
  );
}
