import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient, type Prisma } from "./generated/prisma/client";

function createClient() {
  const raw = process.env.DATABASE_URL;
  if (!raw) throw new Error("DATABASE_URL is missing. See README, section 3.");

  const url = new URL(raw);
  const isLocal = ["localhost", "127.0.0.1", "::1"].includes(url.hostname);
  // `sslmode` in the address would override the ssl option below.
  url.searchParams.delete("sslmode");

  return new PrismaClient({
    adapter: new PrismaPg({
      connectionString: url.toString(),
      max: 5,
      // Always encrypted outside localhost. Set DATABASE_CA_CERT to also verify the server.
      ssl: isLocal
        ? false
        : process.env.DATABASE_CA_CERT
          ? { ca: process.env.DATABASE_CA_CERT }
          : { rejectUnauthorized: false },
    }),
  });
}

const globalForDb = globalThis as unknown as { prisma?: PrismaClient };

/** Created on first use, so a build without DATABASE_URL still works. */
export const db = new Proxy({} as PrismaClient, {
  get(_, key) {
    const client = (globalForDb.prisma ??= createClient());
    const value = Reflect.get(client, key);
    return typeof value === "function" ? value.bind(client) : value;
  },
});

export type Tx = Prisma.TransactionClient;
