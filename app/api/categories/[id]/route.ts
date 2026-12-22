import { db } from "@/lib/db";
import { ApiError } from "@/lib/http";
import { categoryInput } from "@/lib/schemas";
import { withAuth } from "@/lib/session";

type Params = { id: string };

export const PATCH = withAuth<Params>(async (request, { id }) => {
  const { count } = await db.category.updateMany({ where: { id }, data: categoryInput.parse(await request.json()) });
  if (count === 0) throw new ApiError(404, "This category no longer exists");
});

/** Events keep existing, without a category. */
export const DELETE = withAuth<Params>(async (_, { id }) => {
  await db.category.deleteMany({ where: { id } });
});
