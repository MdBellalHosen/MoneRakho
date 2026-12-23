"use client";

import { Download } from "lucide-react";
import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { messageOf, request } from "@/lib/client/api";
import { useRefresh, useSettings } from "@/lib/client/hooks";
import { displayTime } from "@/lib/dates";
import type { SettingsDto } from "@/lib/types";
import { QUARTER_HOURS, RulesEditor } from "../events/rules-editor";
import { Page } from "../page";
import { buttonClass } from "../ui/button";
import { Field, LoadError, Segmented, Select, SwitchRow } from "../ui/controls";
import { useUi } from "../ui-provider";
import { CategoriesEditor } from "./categories-editor";
import { NotificationSettings } from "./notification-settings";
import { RestoreCopy } from "./restore-copy";
import { SecuritySettings } from "./security-settings";
import { WeeklyBackup } from "./weekly-backup";

export function SettingsPage() {
  const ui = useUi();
  const refresh = useRefresh();
  const { data: settings, error, mutate } = useSettings();
  const ready = Boolean(settings);

  // Links such as /settings#notifications arrive before the sections exist.
  useEffect(() => {
    if (ready && window.location.hash) document.getElementById(window.location.hash.slice(1))?.scrollIntoView();
  }, [ready]);

  if (!settings)
    return (
      <Page title="Settings" className="max-w-2xl">
        {error ? <LoadError error={error} onRetry={() => void mutate()} /> : [0, 1, 2].map((i) => <div key={i} className="skeleton mb-4 h-28 w-full rounded-3xl" />)}
      </Page>
    );

  /** Shows the new value at once, and puts the old one back if saving fails. */
  async function save(patch: Partial<SettingsDto>) {
    try {
      await mutate(request<SettingsDto>("/api/settings", "PATCH", patch), { optimisticData: { ...settings!, ...patch }, rollbackOnError: true, revalidate: false });
      if (patch.defaultReminderTime) await refresh();
    } catch (e) {
      ui.toast(messageOf(e), { tone: "error" });
    }
  }

  return (
    <Page title="Settings" className="max-w-2xl">
      <div className="space-y-9">
        <Section id="notifications" title="Notifications"><NotificationSettings settings={settings} onSave={save} /></Section>

        <Section id="reminders" title="Default reminders" text="New events start with these.">
          <RulesEditor rules={settings.defaultReminders} onChange={(defaultReminders) => void save({ defaultReminders })} defaultTime={settings.defaultReminderTime} timed={false} />
          <Field label="Usual reminder time" className="mt-3" hint="Waiting reminders that use this time move too.">
            {(p) => (
              <Select {...p} value={settings.defaultReminderTime} onChange={(e) => void save({ defaultReminderTime: e.target.value })}>
                {QUARTER_HOURS.map((t) => <option key={t} value={t}>{displayTime(t)}</option>)}
              </Select>
            )}
          </Field>
        </Section>

        <Section id="categories" title="Categories"><CategoriesEditor categories={settings.categories} onChanged={async () => { await mutate(); await refresh(); }} /></Section>

        <Section id="calendar" title="Calendar">
          <p className="mb-2 text-base">The week starts on</p>
          <Segmented label="The week starts on" value={settings.weekStart} onChange={(weekStart) => void save({ weekStart })}
            options={[{ value: 6 as const, label: "Saturday" }, { value: 0 as const, label: "Sunday" }, { value: 1 as const, label: "Monday" }]} />
        </Section>

        <Section id="appearance" title="Appearance"><ThemeChoice /></Section>

        <Section id="chat" title="Chat">
          <SwitchRow
            label="Chat can read my notes" checked={settings.chatCanReadNotes} onChange={(chatCanReadNotes) => void save({ chatCanReadNotes })}
            hint="Notes that match a question are sent to Google's Gemini. On its free plan Google may use them to improve its products. Private notes are never sent."
          />
        </Section>

        <Section id="data" title="Your data" text="The free database keeps no backup, so keep your own. The file is private, because it contains your notes.">
          <WeeklyBackup settings={settings} onChanged={() => mutate()} />
          <div className="flex flex-wrap gap-2 pt-1">
            <a href="/api/export?format=json" download className={buttonClass("soft")}><Download className="size-5" /> Everything (JSON)</a>
            <a href="/api/export?format=ics" download className={buttonClass("soft")}><Download className="size-5" /> Events (.ics)</a>
            <RestoreCopy onRestored={() => void mutate()} />
          </div>
        </Section>

        <Section id="security" title="Security"><SecuritySettings /></Section>
      </div>
    </Page>
  );
}

function Section({ id, title, text, children }: { id: string; title: string; text?: string; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="scroll-mt-6">
      <h2 id={`${id}-title`} className="text-section font-semibold">{title}</h2>
      {text && <p className="text-base text-muted">{text}</p>}
      <div className="mt-3 rounded-3xl bg-surface p-4 sm:p-5">{children}</div>
    </section>
  );
}

type Theme = "light" | "dark" | "system";
const THEME_EVENT = "themechange";
const readTheme = (): Theme => {
  try {
    const value = localStorage.getItem("theme");
    return value === "light" || value === "dark" ? value : "system";
  } catch {
    return "system";
  }
};

function ThemeChoice() {
  const theme = useSyncExternalStore(
    (onChange) => {
      window.addEventListener(THEME_EVENT, onChange);
      return () => window.removeEventListener(THEME_EVENT, onChange);
    },
    readTheme,
    () => "system" as const,
  );
  const [failed, setFailed] = useState(false);
  function choose(next: Theme) {
    try {
      localStorage.setItem("theme", next);
      (window as { __applyTheme?: () => void }).__applyTheme?.();
      window.dispatchEvent(new Event(THEME_EVENT));
    } catch {
      setFailed(true);
    }
  }
  return (
    <>
      <Segmented label="Theme" value={theme} onChange={choose} options={[{ value: "light", label: "Light" }, { value: "dark", label: "Dark" }, { value: "system", label: "Same as phone" }]} />
      {failed && <p className="mt-2 text-sm text-danger">This browser does not allow the app to remember the theme.</p>}
    </>
  );
}
