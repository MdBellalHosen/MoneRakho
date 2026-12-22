import "dotenv/config";
import { defineConfig } from "prisma/config";

// Migrations use the direct connection. The app itself uses DATABASE_URL (see lib/db.ts).
// The fallback lets `prisma generate` run during install, before any variable is set.
export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  datasource: {
    url: process.env.DIRECT_URL || process.env.DATABASE_URL || "postgresql://localhost:5432/monerakho",
  },
});
