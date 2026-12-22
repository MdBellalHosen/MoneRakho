import type { Metadata } from "next";
import { NotesLayout } from "@/components/notes/notes-layout";
import { Preloaded } from "@/components/preloaded";
import { findNotes, toNoteSummary } from "@/lib/notes";
import { requireSession } from "@/lib/session";

export const metadata: Metadata = { title: "Notes" };

export default async function Layout({ children }: { children: React.ReactNode }) {
  await requireSession();
  return (
    <Preloaded data={{ "/api/notes?view=active": (await findNotes()).map(toNoteSummary) }}>
      <NotesLayout>{children}</NotesLayout>
    </Preloaded>
  );
}
