import { NoteEditor } from "@/components/notes/note-editor";

/** /notes/new is an empty note. It is saved when something is written. */
export default async function Page({ params }: PageProps<"/notes/[id]">) {
  const { id } = await params;
  return <NoteEditor key={id} id={id === "new" ? null : id} />;
}
