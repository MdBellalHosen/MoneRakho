import Link from "next/link";
import { buttonClass } from "@/components/ui/button";

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col items-start justify-center px-6">
      <h1 className="text-title font-bold">This page does not exist</h1>
      <p className="mt-1 mb-5 text-base text-muted">The link may be old, or the item was deleted.</p>
      <Link href="/" className={buttonClass("primary")}>Go to Home</Link>
    </main>
  );
}
