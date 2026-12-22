import { passkey } from "@better-auth/passkey";
import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { nextCookies } from "better-auth/next-js";
import { APP_NAME } from "./config";
import { db } from "./db";

const baseURL = process.env.BETTER_AUTH_URL || "http://localhost:3000";

export const auth = betterAuth({
  appName: APP_NAME,
  baseURL,
  secret: process.env.BETTER_AUTH_SECRET,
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
