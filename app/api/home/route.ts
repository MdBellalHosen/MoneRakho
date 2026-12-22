import { loadHome } from "@/lib/page-data";
import { withAuth } from "@/lib/session";

export const GET = withAuth(loadHome);
