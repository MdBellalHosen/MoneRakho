"use client";

import { AnimatePresence, motion, MotionConfig } from "motion/react";
import dynamic from "next/dynamic";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { EventDetailDto } from "@/lib/types";
import type { FormStart } from "./events/event-form";
import { EventSheet } from "./events/event-sheet";

// Not needed for the first view. They load in the background right after it.
const loadForm = () => import("./events/event-form");
const loadSearch = () => import("./search-sheet");
const EventForm = dynamic(() => loadForm().then((m) => m.EventForm), { ssr: false });
const SearchSheet = dynamic(() => loadSearch().then((m) => m.SearchSheet), { ssr: false });

interface Toast {
  id: number;
  text: string;
  tone?: "error";
  action?: { label: string; run: () => void };
}

interface UiContext {
  /** Opens the form for a new event, with some fields already filled */
  newEvent: (start?: FormStart["prefill"]) => void;
  editEvent: (event: EventDetailDto) => void;
  openEvent: (id: string, date: string) => void;
  openSearch: () => void;
  toast: (text: string, options?: Pick<Toast, "tone" | "action">) => void;
}

const Context = createContext<UiContext | null>(null);

export function useUi() {
  const ui = useContext(Context);
  if (!ui) throw new Error("useUi needs UiProvider");
  return ui;
}

export function UiProvider({ children }: { children: ReactNode }) {
  const [form, setForm] = useState<FormStart | null>(null);
  const [event, setEvent] = useState<{ id: string; date: string } | null>(null);
  const [searching, setSearching] = useState(false);
  const [used, setUsed] = useState({ form: false, search: false });
  const [toast, setToast] = useState<Toast | null>(null);
  useEffect(() => {
    const timer = setTimeout(() => void Promise.all([loadForm(), loadSearch()]).catch(() => undefined), 1500);
    return () => clearTimeout(timer);
  }, []);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const counter = useRef(0);

  const showToast = useCallback<UiContext["toast"]>((text, options) => {
    clearTimeout(timer.current);
    counter.current += 1;
    setToast({ id: counter.current, text, ...options });
    timer.current = setTimeout(() => setToast(null), options?.action || text.length > 60 ? 6000 : 3500);
  }, []);

  const value = useMemo<UiContext>(
    () => ({
      newEvent: (prefill) => {
        setSearching(false);
        setEvent(null);
        setUsed((u) => ({ ...u, form: true }));
        setForm({ key: Date.now(), prefill });
      },
      editEvent: (detail) => {
        setEvent(null);
        setUsed((u) => ({ ...u, form: true }));
        setForm({ key: Date.now(), event: detail });
      },
      openEvent: (id, date) => {
        setSearching(false);
        setEvent({ id, date });
      },
      openSearch: () => {
        setUsed((u) => ({ ...u, search: true }));
        setSearching(true);
      },
      toast: showToast,
    }),
    [showToast],
  );

  return (
    <MotionConfig reducedMotion="user">
      <Context.Provider value={value}>
        {children}
        {used.search && <SearchSheet open={searching} onClose={() => setSearching(false)} />}
        <EventSheet target={event} onClose={() => setEvent(null)} />
        {used.form && <EventForm start={form} onClose={() => setForm(null)} />}
        <div
          aria-live="polite"
          className="pointer-events-none fixed inset-x-0 bottom-[calc(5.75rem+env(safe-area-inset-bottom))] z-[70] flex justify-center px-4 lg:bottom-8"
        >
          <AnimatePresence mode="wait">
            {toast && (
              <motion.div
                key={toast.id}
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 8 }}
                transition={{ duration: 0.18 }}
                role={toast.tone === "error" ? "alert" : undefined}
                className="pointer-events-auto flex max-w-md items-center gap-3 rounded-2xl bg-text py-2 pr-2 pl-4 text-bg shadow-xl"
              >
                <p className="py-1.5 text-base leading-snug">{toast.text}</p>
                {toast.action ? (
                  <button
                    type="button"
                    className="min-h-11 shrink-0 rounded-xl px-3 font-semibold underline underline-offset-4"
                    onClick={() => {
                      toast.action?.run();
                      setToast(null);
                    }}
                  >
                    {toast.action.label}
                  </button>
                ) : (
                  <span className="w-1" />
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </Context.Provider>
    </MotionConfig>
  );
}
