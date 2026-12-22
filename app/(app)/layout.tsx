import { Preloaded } from "@/components/preloaded";
import { Shell } from "@/components/shell";
import { loadSettings } from "@/lib/page-data";
import { requireSession } from "@/lib/session";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  await requireSession();
  return (
    <Preloaded data={{ "/api/settings": await loadSettings() }}>
      <Shell>{children}</Shell>
    </Preloaded>
  );
}
