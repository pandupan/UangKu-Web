import { categoryKindSchema, createCategorySchema } from "@/lib/api-types";
import { categoriesQuery, createCategory } from "@/lib/categories";
import { readAll } from "@/lib/d1";
import { json, readJsonBody } from "@/lib/http";
import { userRoute } from "@/lib/user-route";

export const GET = userRoute(({ db, searchParams, timing, user }) => {
  const kind = categoryKindSchema
    .nullable()
    .parse(searchParams.get("kind") || null);
  return timing.measure("db", () =>
    readAll(db, { categories: categoriesQuery(db, user.id, kind) })
  );
});

export const POST = userRoute(async ({ db, request, user }) => {
  const input = createCategorySchema.parse(await readJsonBody(request));
  return json({ category: await createCategory(db, user.id, input) }, 201);
});
