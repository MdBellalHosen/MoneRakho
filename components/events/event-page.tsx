"use client";

import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { EventDetail } from "./event-detail";

export function EventPage({ id, date }: { id: string; date?: string }) {
  const router = useRouter();
  return (
    <div className="mx-auto w-full max-w-2xl px-5 pt-3 pb-8 sm:px-8 sm:pt-8">
      <Link href="/" className="mb-3 -ml-2 inline-flex min-h-11 items-center gap-1.5 rounded-xl px-2 font-semibold text-primary hover:bg-sunken">
        <ArrowLeft className="size-5" /> Home
      </Link>
      <div className="rounded-3xl bg-surface p-5 sm:p-7">
        <EventDetail id={id} date={date} onGone={() => router.push("/")} />
      </div>
    </div>
  );
}
