"use client";

import clsx from "clsx";
import { Check, CircleAlert, CircleSlash } from "lucide-react";
import { useEffect } from "react";
import useSWR, { useSWRConfig } from "swr";
import { fetcher, request } from "@/lib/client/api";
import { useSettings } from "@/lib/client/hooks";
import { shortDate } from "@/lib/dates";
import { describeInstant } from "@/lib/reminders/rules";
import type { ReminderDto } from "@/lib/types";
import { Page } from "../page";
import { Knot } from "../thread";
import { EmptyState, LoadError } from "../ui/controls";
import { useUi } from "../ui-provider";

const VIA: Record<string, string> = { push: "Sent to your phone", email: "Sent by email only", "push+email": "Sent to your phone and email" };

export function RemindersPage() {
  const { data: settings } = useSettings();
  const { data, error, mutate } = useSWR<{ upcoming: ReminderDto[]; past: ReminderDto[] }>("/api/reminders", fetcher);
  const { mutate: mutateAll } = useSWRConfig();

  // Opening this page counts as reading the reminders.
  useEffect(() => {
    void request("/api/reminders", "POST").then(() => {
      void (navigator as { clearAppBadge?: () => Promise<void> }).clearAppBadge?.().catch(() => undefined);
      return mutateAll("/api/home");
    }, () => undefined);
  }, [mutateAll]);

  return (
    <Page title="Reminders" className="max-w-2xl">
      {error && !data ? <LoadError error={error} onRetry={() => void mutate()} /> : !data || !settings ? (
        [0, 1, 2].map((i) => <div key={i} className="skeleton mt-4 h-12 w-full" />)
      ) : (
        <div className="space-y-9">
          <List title="Waiting" items={data.upcoming} timezone={settings.timezone} empty="No reminders are waiting." />
          <List title="Earlier" items={data.past} timezone={settings.timezone} empty="Sent reminders will appear here." />
        </div>
      )}
    </Page>
  );
}

function List({ title, items, timezone, empty }: { title: string; items: ReminderDto[]; timezone: string; empty: string }) {
  const { openEvent } = useUi();
  return (
    <section>
      <h2 className="text-section font-semibold">{title}</h2>
      {items.length === 0 ? <EmptyState title="" text={empty} /> : (
        <ul className="divide-y divide-line">
          {items.map((r) => (
            <li key={r.id}>
              <button type="button" onClick={() => openEvent(r.eventId, r.date)} className="flex min-h-14 w-full items-center gap-3 rounded-xl py-2.5 text-left hover:bg-sunken">
                <StatusIcon status={r.status} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-base font-semibold">{r.eventTitle}</span>
                  <span className="tabular block text-sm text-muted">{describeInstant(new Date(r.at), timezone)}, for {shortDate(r.date)}{r.followUp ? ", if it is not done" : ""}</span>
                  {r.status !== "PENDING" && (
                    <span className={clsx("block text-sm", r.status === "FAILED" ? "text-danger" : "text-muted")}>
                      {r.status === "SENT" ? VIA[r.sentVia ?? ""] ?? "Sent" : r.status === "FAILED" ? `Not delivered. ${r.error ?? ""}` : `Skipped. ${r.error ?? ""}`}
                    </span>
                  )}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function StatusIcon({ status }: { status: ReminderDto["status"] }) {
  if (status === "PENDING" || status === "SENDING") return <Knot className="shrink-0" />;
  const [Icon, color] = status === "SENT" ? [Check, "text-primary"] : status === "FAILED" ? [CircleAlert, "text-danger"] : [CircleSlash, "text-muted"];
  return <Icon aria-hidden className={clsx("size-6 shrink-0", color)} />;
}
