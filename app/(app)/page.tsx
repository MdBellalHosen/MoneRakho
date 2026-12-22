import { HomePage } from "@/components/home/home-page";
import { Preloaded } from "@/components/preloaded";
import { loadHome } from "@/lib/page-data";
import { requireSession } from "@/lib/session";

export default async function Page() {
  // Checked here too: a page can be rendered again without its layout.
  await requireSession();
  return (
    <Preloaded data={{ "/api/home": await loadHome() }}>
      <HomePage />
    </Preloaded>
  );
}
