import type { Metadata } from "next";
import { RemindersPage } from "@/components/home/reminders-page";

export const metadata: Metadata = { title: "Reminders" };

export default function Page() {
  return <RemindersPage />;
}
