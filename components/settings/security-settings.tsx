"use client";

import { ScanFace } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { authClient } from "@/lib/auth-client";
import { Button } from "../ui/button";
import { Field, Input } from "../ui/controls";
import { useUi } from "../ui-provider";

interface Key {
  id: string;
  name?: string;
}

/** Removes private pages kept for offline reading, then opens the login page. */
async function leave() {
  navigator.serviceWorker?.controller?.postMessage("clear");
  if ("caches" in window) for (const name of await caches.keys()) if (name.startsWith("data-")) await caches.delete(name);
  window.location.assign("/login");
}

export function SecuritySettings() {
  const ui = useUi();
  const [keys, setKeys] = useState<Key[]>([]);
  const [changing, setChanging] = useState(false);

  const load = useCallback(async () => {
    const { data } = await authClient.passkey.listUserPasskeys();
    setKeys(data ?? []);
  }, []);
  useEffect(() => {
    // The list comes from the server after the page is shown.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  async function addKey() {
    const result = await authClient.passkey.addPasskey({ name: `Added ${new Date().toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}` });
    if (result?.error) ui.toast("Face ID or passkey was not added.", { tone: "error" });
    else ui.toast("Added. You can use it the next time you log in.");
    await load();
  }

  return (
    <div className="space-y-5">
      <div>
        {keys.length > 0 && (
          <ul className="mb-3 divide-y divide-line">
            {keys.map((k) => (
              <li key={k.id} className="flex min-h-12 items-center justify-between gap-3 text-base">
                <span className="flex items-center gap-2.5"><ScanFace className="size-5 text-muted" /> {k.name || "Passkey"}</span>
                <Button variant="plain" className="-mr-3" onClick={async () => { await authClient.passkey.deletePasskey({ id: k.id }); await load(); }}>Remove</Button>
              </li>
            ))}
          </ul>
        )}
        <Button onClick={() => void addKey()}><ScanFace className="size-5" /> Add Face ID or passkey</Button>
      </div>
      {changing ? <PasswordForm onDone={() => setChanging(false)} /> : <Button onClick={() => setChanging(true)}>Change password</Button>}
      <div className="flex flex-wrap gap-2 border-t border-line pt-5">
        <Button onClick={async () => { await authClient.signOut(); await leave(); }}>Log out</Button>
        <Button variant="danger" onClick={async () => { await authClient.revokeSessions(); await leave(); }}>Log out all devices</Button>
      </div>
    </div>
  );
}

function PasswordForm({ onDone }: { onDone: () => void }) {
  const ui = useUi();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (next.length < 10) return setError("Use at least 10 characters");
    setBusy(true);
    const { error } = await authClient.changePassword({ currentPassword: current, newPassword: next, revokeOtherSessions: true });
    setBusy(false);
    if (error) return setError(error.status === 429 ? "Too many tries. Wait a minute" : "The current password is wrong");
    ui.toast("Password changed. Other devices were logged out.");
    onDone();
  }

  return (
    <form onSubmit={submit} className="space-y-4 rounded-2xl bg-bg p-4">
      <Field label="Current password">{(p) => <Input {...p} type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} className="bg-surface" />}</Field>
      <Field label="New password" hint="10 characters or more" error={error}>{(p) => <Input {...p} type="password" autoComplete="new-password" value={next} onChange={(e) => { setNext(e.target.value); setError(""); }} className="bg-surface" />}</Field>
      <div className="flex gap-2">
        <Button type="submit" variant="primary" disabled={busy || !current || !next}>Change password</Button>
        <Button className="bg-surface" onClick={onDone}>Cancel</Button>
      </div>
    </form>
  );
}
