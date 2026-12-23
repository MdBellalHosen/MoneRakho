import "dotenv/config";
import { defineConfig, devices } from "@playwright/test";

/**
 * Runs the production build against an empty test database:
 *   npm run build && TEST_DATABASE_URL=postgresql://… npm run test:e2e
 * Gemini and Resend are replaced by a small local server, so no key and no internet are needed.
 */
if (!process.env.TEST_DATABASE_URL) throw new Error("Set TEST_DATABASE_URL to an empty test database with migrations applied");

export const ADMIN = { email: "admin@example.com", password: "test-password-1" };
export const CRON_SECRET = "e2e-cron-secret-0123456789";
const PORT = 3100;
const url = `http://localhost:${PORT}`;

export default defineConfig({
  testDir: "tests/e2e",
  workers: 1,
  timeout: 45_000,
  reporter: "list",
  globalSetup: "./tests/e2e/setup.ts",
  use: { baseURL: url, timezoneId: "Asia/Dhaka", trace: "retain-on-failure" },
  projects: [
    // Chromium at iPhone size. It checks layout and behaviour, not Safari itself.
    { name: "phone", use: { ...devices["Pixel 7"], viewport: { width: 390, height: 844 } } },
    { name: "desktop", use: { viewport: { width: 1440, height: 900 } } },
  ],
  webServer: {
    command: `npx next start -p ${PORT}`,
    url: `${url}/login`,
    env: {
      DATABASE_URL: process.env.TEST_DATABASE_URL,
      BETTER_AUTH_URL: url,
      BETTER_AUTH_SECRET: "e2e-secret-e2e-secret-e2e-secret-e2e",
      CRON_SECRET,
      GEMINI_API_KEY: "test",
      GEMINI_BASE_URL: "http://localhost:3199",
      RESEND_API_KEY: "test",
      RESEND_BASE_URL: "http://localhost:3199",
      REMINDER_EMAIL_TO: ADMIN.email,
    },
  },
});
