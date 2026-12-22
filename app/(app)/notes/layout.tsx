import type { Metadata } from "next";
import { NotesLayout } from "@/components/notes/notes-layout";

export const metadata: Metadata = { title: "Notes" };

export default function Layout({ children }: { children: React.ReactNode }) {
  return <NotesLayout>{children}</NotesLayout>;
}
