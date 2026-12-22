import { db } from "@/lib/db";
import { categoryInput } from "@/lib/schemas";
import { withAuth } from "@/lib/session";

export const POST = withAuth(async (request) => {
  const data = categoryInput.parse(await request.json());
  const last = await db.category.aggregate({ _max: { order: true } });
  return db.category.create({ data: { ...data, order: (last._max.order ?? 0) + 1 } });
});
