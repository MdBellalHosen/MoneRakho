import { passkey } from "@better-auth/passkey";
import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { nextCookies } from "better-auth/next-js";
import { APP_NAME } from "./config";
import { db } from "./db";

// Without its own secret, anyone could forge a login. So stop, except during the build.
const building = process.env.NEXT_PHASE === "phase-production-build";
const secret = process.env.BETTER_AUTH_SECRET || (building ? "only-used-while-building-the-app" : undefined);
if (!secret) throw new Error("BETTER_AUTH_SECRET is missing. See README, section 3.");

const baseURL = process.env.BETTER_AUTH_URL || "http://localhost:3000";

export const auth = betterAuth({
  appName: APP_NAME,
  baseURL,
  secret,
  database: prismaAdapter(db, { provider: "postgresql" }),
  // One admin, created with `npm run admin:create`. Nobody can sign up.
  emailAndPassword: { enabled: true, disableSignUp: true, minPasswordLength: 10 },
  session: { expiresIn: 60 * 60 * 24 * 30, updateAge: 60 * 60 * 24 },
  // Stored in the database, because every request on Vercel may use a new server.
  rateLimit: {
    enabled: process.env.NODE_ENV === "production" || process.env.FORCE_RATE_LIMIT === "1",
    storage: "database",
    window: 60,
    max: 100,
    customRules: { "/sign-in/email": { window: 15 * 60, max: 5 } },
  },
  advanced: { ipAddress: { ipAddressHeaders: ["x-vercel-forwarded-for", "x-forwarded-for"] } },
  plugins: [
    passkey({ rpID: new URL(baseURL).hostname, rpName: APP_NAME, origin: new URL(baseURL).origin }),
    nextCookies(),
  ],
});
