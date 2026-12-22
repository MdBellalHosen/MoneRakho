"use client";

import { BellRing, Share, SquarePlus } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import useSWR from "swr";
import { fetcher, messageOf, request } from "@/lib/client/api";
import { useRefresh } from "@/lib/client/hooks";
import { currentEndpoint, getPushState, turnOffPush, turnOnPush, type PushState } from "@/lib/client/push";
import { describeInstant } from "@/lib/reminders/rules";
import type { DeviceDto, HomeDto, SettingsDto } from "@/lib/types";
import { Button } from "../ui/button";
import { Segmented } from "../ui/controls";
import { useUi } from "../ui-provider";

export function NotificationSettings({ settings, onSave }: { settings: SettingsDto; onSave: (patch: Partial<SettingsDto>) => Promise<void> }) {
  const ui = useUi();
  const refresh = useRefresh();
  const [state, setState] = useState<PushState | null>(null);
  const [endpoint, setEndpoint] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { data: devices, mutate } = useSWR<DeviceDto[]>("/api/push/subscribe", fetcher);
  const { data: home } = useSWR<HomeDto>("/api/home", fetcher);

  const read = useCallback(async () => {
    try {
      const next = await getPushState();
      const current = next === "needs-install" ? null : await currentEndpoint();
      setState(next);
      setEndpoint(current);
    } catch {
      setState("unsupported");
    }
  }, []);
  useEffect(() => {
    // Reads the permission from the browser, which React cannot know while rendering.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void read();
  }, [read]);

  async function run(action: () => Promise<unknown>, done?: string) {
    setBusy(true);
    try {
      await action();
      if (done) ui.toast(done);
    } catch (e) {
      ui.toast(messageOf(e), { tone: "error" });
    }
    await Promise.all([read(), mutate(), refresh()]);
    setBusy(false);
  }

  const lastCheck = home?.health.lastCheck;

  return (
    <div className="space-y-5">
      {!settings.pushReady ? (
        <p className="text-base">Notifications need VAPID keys. Run <code className="rounded bg-sunken px-1.5 py-0.5 text-sm">npm run keys:generate</code>, add the keys to the project, then deploy again.</p>
      ) : state === "needs-install" ? <InstallSteps /> : state === "unsupported" ? (
        <p className="text-base">This browser cannot show notifications. On iPhone you need iOS 16.4 or newer.</p>
      ) : state === "blocked" ? (
        <div className="text-base">
          <p className="font-semibold">Notifications are blocked for this app</p>
          <p className="text-muted">On iPhone: open the Settings app, then Notifications, then MoneRakho, and turn on Allow Notifications. In a browser: use the icon next to the address.</p>
          <Button className="mt-3" onClick={() => void read()}>Check again</Button>
        </div>
      ) : state === "on" ? (
        <div>
          <p className="flex items-center gap-2 text-base font-semibold"><BellRing className="size-5 text-primary" /> Notifications are on for this device</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button variant="primary" disabled={busy} onClick={() => void run(() => request("/api/push/test", "POST"), "Test sent. Lock the phone and wait a few seconds.")}>Send test notification</Button>
            <Button disabled={busy} onClick={() => void run(turnOffPush, "Notifications are off for this device.")}>Turn off</Button>
          </div>
          <p className="mt-3 text-sm text-muted">A notification is not an alarm. It makes no sound in silent mode. If you use Focus, add MoneRakho to the allowed apps.</p>
        </div>
      ) : state === "off" ? (
        <div>
          <p className="text-base font-semibold">Notifications are off for this device</p>
          <Button variant="primary" className="mt-3" disabled={busy} onClick={() => void run(async () => { if ((await turnOnPush()) === "on") ui.toast("Notifications are on. Send a test to be sure."); })}>
            Turn on notifications
          </Button>
        </div>
      ) : <div className="skeleton h-20 w-full" />}

      {!!devices?.length && (
        <div>
          <h3 className="text-sm font-medium text-muted">Devices</h3>
          <ul className="divide-y divide-line">
            {devices.map((d) => (
              <li key={d.id} className="flex min-h-12 items-center justify-between gap-3">
                <span className="min-w-0">
                  <span className="block text-base">{d.name}{d.endpoint === endpoint && " (this one)"}</span>
                  {!d.active && <span className="block text-sm text-danger">Stopped receiving. Open the app on that device to repair it.</span>}
                </span>
                {d.endpoint !== endpoint && (
                  <Button variant="plain" className="-mr-3" disabled={busy} onClick={() => void run(() => request("/api/push/subscribe", "DELETE", { endpoint: d.endpoint }), "Device removed.")}>Remove</Button>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div>
        <h3 className="mb-2 text-sm font-medium text-muted">Email copy</h3>
        <Segmented
          label="Email copy" value={settings.emailMode} onChange={(emailMode) => void onSave({ emailMode })}
          options={[{ value: "ALWAYS", label: "Every reminder" }, { value: "ON_FAILURE", label: "Only if it fails" }]}
        />
        {!settings.emailReady && <p className="mt-2 text-sm text-danger">Email is not set up. Add RESEND_API_KEY and REMINDER_EMAIL_TO to the project.</p>}
      </div>

      {home && <p className="tabular text-sm text-muted">{lastCheck ? `Last check for due reminders: ${describeInstant(new Date(lastCheck), settings.timezone)}` : "The server has not checked for due reminders yet."}</p>}
    </div>
  );
}

function InstallSteps() {
  return (
    <div className="text-base">
      <p className="font-semibold">First, add the app to your Home Screen</p>
      <p className="text-muted">iPhone allows notifications only for apps on the Home Screen.</p>
      <ol className="mt-3 space-y-2.5">
        {[
          <>Open this page in Safari and tap <Share aria-hidden className="mx-0.5 inline size-5 align-text-bottom text-primary" /> <b className="font-semibold">Share</b>.</>,
          <>Tap <SquarePlus aria-hidden className="mx-0.5 inline size-5 align-text-bottom text-primary" /> <b className="font-semibold">Add to Home Screen</b>, then <b className="font-semibold">Add</b>.</>,
          <>Open MoneRakho from the new icon and log in again.</>,
          <>Come back to this page there, and turn on notifications.</>,
        ].map((step, i) => (
          <li key={i} className="flex gap-3">
            <span aria-hidden className="tabular flex size-7 shrink-0 items-center justify-center rounded-full bg-sunken text-sm font-semibold">{i + 1}</span>
            <span className="pt-0.5">{step}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}
