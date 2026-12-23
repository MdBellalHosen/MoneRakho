"use client";

import { ScanFace } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/controls";
import { authClient } from "@/lib/auth-client";
import { APP_NAME } from "@/lib/config";

export function LoginForm() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  // A full page load, so nothing from before the login stays in memory.
  const enter = () => window.location.assign("/");

  async function logIn(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const { error } = await authClient.signIn.email({ email: email.trim(), password });
    if (!error) return enter();
    setBusy(false);
    setError(
      error.status === 429 ? "Too many tries. Wait 15 minutes, then try again."
        : error.status === 401 ? "The email or password is wrong."
          : error.status === 403 ? "This site is set up for another address. Set BETTER_AUTH_URL to the address you see in the browser, then deploy again."
            : "The server cannot be reached. Try again.",
    );
  }

  async function logInWithPasskey() {
    setBusy(true);
    setError("");
    const result = await authClient.signIn.passkey();
    if (!result?.error) return enter();
    setBusy(false);
    setError("Face ID or passkey did not work. Use your password.");
  }

  return (
    <main className="flex min-h-dvh flex-col justify-center px-6 py-10 sm:items-center">
      <div className="w-full sm:max-w-sm">
        {/* eslint-disable-next-line @next/next/no-img-element -- a small SVG needs no optimisation */}
        <img src="/icons/icon.svg" alt="" className="size-16" />
        <h1 className="mt-5 text-title font-bold">{APP_NAME}</h1>
        <p className="mt-1 text-lg text-muted" lang="bn">মনে রাখার দায়িত্ব আমার।</p>

        <form onSubmit={logIn} className="mt-8 space-y-4" noValidate>
          <Field label="Email">
            {(p) => <Input {...p} className="bg-surface" type="email" name="email" autoComplete="username webauthn" autoCapitalize="none" required value={email} onChange={(e) => setEmail(e.target.value)} />}
          </Field>
          <Field label="Password">
            {(p) => <Input {...p} className="bg-surface" type="password" name="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />}
          </Field>
          {error && <p role="alert" className="text-base text-danger">{error}</p>}
          <Button type="submit" variant="primary" className="w-full" disabled={busy || !email || !password}>{busy ? "Logging in…" : "Log in"}</Button>
          <Button variant="plain" className="w-full" onClick={() => void logInWithPasskey()} disabled={busy}><ScanFace className="size-5" /> Use Face ID or passkey</Button>
        </form>
      </div>
    </main>
  );
}
