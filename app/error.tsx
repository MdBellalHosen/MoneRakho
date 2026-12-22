"use client";

import { useEffect } from "react";
import { Button } from "@/components/ui/button";

export default function ErrorPage({ error, reset }: { error: Error; reset: () => void }) {
  useEffect(() => console.error(error), [error]);
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col items-start justify-center px-6">
      <h1 className="text-title font-bold">This page stopped working</h1>
      <p className="mt-1 mb-5 text-base text-muted">Your saved events and notes are safe.</p>
      <Button variant="primary" onClick={reset}>Try again</Button>
    </main>
  );
}
