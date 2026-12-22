import type { Metadata } from "next";
import { EventPage } from "@/components/events/event-page";

export const metadata: Metadata = { title: "Event" };

export default async function Page({ params, searchParams }: PageProps<"/events/[id]">) {
  const [{ id }, { date }] = await Promise.all([params, searchParams]);
  return <EventPage id={id} date={typeof date === "string" ? date : undefined} />;
}
