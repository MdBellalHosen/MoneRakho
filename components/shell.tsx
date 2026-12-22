"use client";

import clsx from "clsx";
import { CalendarDays, House, MessageCircle, Plus, Settings, StickyNote, WifiOff, type LucideIcon } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { APP_NAME } from "@/lib/config";
import { useOnline } from "@/lib/client/hooks";
import { repairPush } from "@/lib/client/push";
import { UiProvider, useUi } from "./ui-provider";

interface Tab {
  href: string;
  label: string;
  icon: LucideIcon;
}
const TABS: Tab[] = [
  { href: "/", label: "Home", icon: House },
  { href: "/calendar", label: "Calendar", icon: CalendarDays },
  { href: "/notes", label: "Notes", icon: StickyNote },
  { href: "/chat", label: "Chat", icon: MessageCircle },
];
const SETTINGS: Tab = { href: "/settings", label: "Settings", icon: Settings };

export function Shell({ children }: { children: ReactNode }) {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    const production = process.env.NODE_ENV === "production";
    void navigator.serviceWorker
      .register(production ? "/sw.js" : "/sw.js?dev", { updateViaCache: "none" })
      .then(() => navigator.serviceWorker.ready)
      .then((registration) => {
        registration.active?.postMessage("warm");
        return repairPush();
      })
      .catch(() => undefined);
  }, []);

  return (
    <UiProvider>
      <div className="flex min-h-dvh">
        <SideNav />
        <div className="flex min-w-0 flex-1 flex-col">
          <OfflineBar />
          <PageFade>{children}</PageFade>
        </div>
        <TabBar />
      </div>
    </UiProvider>
  );
}

/** A short cross-fade when the tab changes. Moving inside one tab does not fade. */
function PageFade({ children }: { children: ReactNode }) {
  const section = usePathname().split("/")[1] || "home";
  return (
    // The first page is visible at once, without waiting for JavaScript.
    <AnimatePresence initial={false}>
      <motion.main
        key={section}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.15 }}
        className="flex w-full min-w-0 flex-1 flex-col pt-safe pb-[calc(5.5rem+env(safe-area-inset-bottom))] sm:pb-0"
      >
        {children}
      </motion.main>
    </AnimatePresence>
  );
}

const isActive = (path: string, href: string) => (href === "/" ? path === "/" || path === "/notifications" : path.startsWith(href));

function TabBar() {
  const path = usePathname();
  const ui = useUi();
  const link = ({ href, label, icon: Icon }: Tab) => {
    const active = isActive(path, href);
    return (
      <Link
        key={href}
        href={href}
        aria-current={active ? "page" : undefined}
        className={clsx(
          "flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-xs font-semibold",
          active ? "text-primary" : "text-muted",
        )}
      >
        <Icon aria-hidden className="size-6" strokeWidth={active ? 2.4 : 1.9} />
        {label}
      </Link>
    );
  };
  return (
    <nav
      aria-label="Main"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface/92 pb-[env(safe-area-inset-bottom)] backdrop-blur-lg sm:hidden"
    >
      <div className="flex items-center px-1">
        {TABS.slice(0, 2).map(link)}
        <div className="flex flex-1 justify-center">
          <button
            type="button"
            aria-label="New event"
            onClick={() => ui.newEvent()}
            className="flex size-13 items-center justify-center rounded-full bg-primary text-on-primary transition-transform duration-150 active:scale-95"
          >
            <Plus className="size-7" strokeWidth={2.4} />
          </button>
        </div>
        {TABS.slice(2).map(link)}
      </div>
    </nav>
  );
}

function SideNav() {
  const path = usePathname();
  const ui = useUi();
  const link = ({ href, label, icon: Icon }: Tab) => {
    const active = isActive(path, href);
    return (
      <Link
        key={href}
        href={href}
        title={label}
        aria-current={active ? "page" : undefined}
        className={clsx(
          "relative flex min-h-12 items-center gap-3 rounded-xl px-3 font-semibold transition-colors max-lg:justify-center",
          active ? "text-primary" : "text-muted hover:text-text",
        )}
      >
        {active && (
          <motion.span
            layoutId="side-active"
            transition={{ type: "spring", stiffness: 500, damping: 42 }}
            className="absolute inset-0 rounded-xl bg-sunken"
          />
        )}
        <Icon aria-hidden className="relative size-5.5 shrink-0" />
        <span className="relative max-lg:sr-only">{label}</span>
      </Link>
    );
  };
  return (
    <nav
      aria-label="Main"
      className="sticky top-0 hidden h-dvh w-20 shrink-0 flex-col gap-1 border-r border-line bg-surface p-3 sm:flex lg:w-60 lg:p-4"
    >
      <Link href="/" className="mb-4 flex min-h-12 items-center gap-2.5 px-1.5 max-lg:justify-center">
        {/* eslint-disable-next-line @next/next/no-img-element -- a small SVG needs no optimisation */}
        <img src="/icons/icon.svg" alt="" className="size-9" />
        <span className="text-lg font-bold max-lg:sr-only">{APP_NAME}</span>
      </Link>
      <button
        type="button"
        onClick={() => ui.newEvent()}
        title="New event"
        className="mb-3 flex min-h-12 items-center justify-center gap-2 rounded-xl bg-primary px-3 font-semibold text-on-primary transition-opacity hover:opacity-90"
      >
        <Plus aria-hidden className="size-5.5" />
        <span className="max-lg:sr-only">New event</span>
      </button>
      {TABS.map(link)}
      <div className="mt-auto">{link(SETTINGS)}</div>
    </nav>
  );
}

function OfflineBar() {
  const online = useOnline();
  return (
    <AnimatePresence initial={false}>
      {!online && (
        <motion.div
          role="status"
          initial={{ height: 0 }}
          animate={{ height: "auto" }}
          exit={{ height: 0 }}
          className="sticky top-0 z-20 overflow-hidden bg-text text-bg"
        >
          <p className="flex items-center justify-center gap-2 px-4 pt-[max(env(safe-area-inset-top),0.5rem)] pb-2 text-sm font-semibold">
            <WifiOff className="size-4" /> Offline. You can read, but not change anything.
          </p>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
