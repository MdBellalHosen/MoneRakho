"use client";

import { Mail } from "lucide-react";
import { useState } from "react";
import { messageOf, request } from "@/lib/client/api";
import { describeInstant } from "@/lib/reminders/rules";
import type { SettingsDto } from "@/lib/types";
import { Button } from "../ui/button";
import { SwitchRow } from "../ui/controls";
import { useUi } from "../ui-provider";

/** The switch for the Sunday copy. Turning it on sends the first one at once. */
export function WeeklyBackup({ settings, onChanged }: { settings: SettingsDto; onChanged: () => Promise<unknown> }) {
  const ui = useUi();
  const [busy, setBusy] = useState(false);

  async function run(action: () => Promise<unknown>, done: string) {
    setBusy(true);
    try {
      await action();
      ui.toast(done);
    } catch (e) {
      ui.toast(messageOf(e), { tone: "error" });
    }
    // Also after an error, because the server keeps the reason.
    await onChanged();
    setBusy(false);
  }

  const sendNow = () => request("/api/backup", "POST");
  const change = (weeklyBackup: boolean) =>
    run(async () => {
      await request("/api/settings", "PATCH", { weeklyBackup });
      if (weeklyBackup) await sendNow();
    }, weeklyBackup ? "Weekly copy is on. The first one is in your email." : "Weekly copy is off.");

  return (
    <div className="mb-3 border-b border-line pb-4">
      <SwitchRow
        label="Email me a copy every Sunday" checked={settings.weeklyBackup} disabled={busy || (!settings.emailReady && !settings.weeklyBackup)} onChange={(on) => void change(on)}
        hint="The file has all your notes, also the private ones. It goes through Resend to your email address."
      />
      {!settings.emailReady && <p className="mt-1 text-sm text-danger">Email is not set up, so no copy can be sent.</p>}
      {settings.weeklyBackup && (
        <div className="mt-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <p className={settings.backupError ? "text-sm text-danger" : "tabular text-sm text-muted"}>
            {settings.backupError
              ? `The last copy was not sent: ${settings.backupError}`
              : settings.backupSentAt
                ? `Last copy: ${describeInstant(new Date(settings.backupSentAt), settings.timezone)}`
                : "No copy was sent yet."}
          </p>
          <Button disabled={busy || !settings.emailReady} onClick={() => void run(sendNow, "Copy sent. Check your email.")}><Mail className="size-5" /> Send one now</Button>
        </div>
      )}
    </div>
  );
}
