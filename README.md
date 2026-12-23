# MoneRakho (মনে রাখো)

A personal calendar that reminds me 1 to 2 days before an event, on my iPhone. It also keeps my notes and has a chat box that answers questions about what I saved.

It is a website that installs on the iPhone home screen and works like an app. One admin, no sign-up, hosted on Vercel.

> **Status: built, not yet live.** All features are written and tested on a computer. Still to do: deploy, add real keys, and test on a real iPhone. The full specification is in [PRD.md](./PRD.md).

## Features

- **Calendar:** month, week, day and agenda views, with repeating events, also on several days a week. Write "Kalke 5 tay dentist" and the date is filled in with one tap
- **Reminders:** iPhone notification 2 days and 1 day before by default, with an email copy. Optional daily reminder until something is done
- **Notes:** checklists, pins, search, and links to dates and events
- **Chat:** ask "30 tarikh e ki ache?" in Bangla, Banglish or English
- **Design:** responsive from 320 px to desktop, light and dark, smooth animation
- **Private:** one admin account

## Stack

Next.js 16 (App Router), TypeScript, Tailwind CSS, Radix UI, Motion, PostgreSQL on Supabase, Prisma, Better Auth, Web Push, Vercel Schedules, Supabase Cron, Resend, Gemini API.

Everything fits in free plans for one person.

## How reminders work

```mermaid
flowchart LR
    A[Save event] --> B[(Reminder rows)]
    C[Vercel Schedule<br/>every 15 min] --> D["/api/cron/reminders"]
    E[Supabase Cron<br/>every hour, backup] --> D
    B --> D
    D --> F[iPhone notification]
    D --> G[Email copy]
```

A reminder set for 9:00 AM normally arrives between 9:00 and 9:15, because Vercel's free plan checks every 15 minutes and may start up to 15 minutes late.

---

## 1. Before you start

You need Node.js 22.12 or newer, Git, and free accounts on:

| Service | Used for | What you take from it |
|---|---|---|
| [Supabase](https://supabase.com) | Database and backup scheduler | Two connection strings |
| [Vercel](https://vercel.com) | Hosting and main scheduler | Your live URL |
| [Google AI Studio](https://aistudio.google.com) | Chat | API key |
| [Resend](https://resend.com) | Email copy of reminders | API key |

Create the Resend account with the email address that should receive reminders. Without your own domain, Resend only delivers to that address.

## 2. Run it on your computer

```bash
git clone https://github.com/YOUR-USERNAME/YOUR-REPO.git
cd YOUR-REPO
npm install
npm run setup    # asks a few questions and does the rest
npm run dev
```

`npm run setup` writes `.env` for this computer and `.env.vercel` for Vercel, creates the tables and the admin, and checks everything. You can run it again to change a value. Neither file goes to GitHub.

Open <http://localhost:3000> and log in.

## 3. Environment variables

Put these in `.env` on your computer and in **Vercel → Project → Settings → Environment Variables**.

| Variable | Example or source | Secret |
|---|---|---|
| `DATABASE_URL` | Supabase pooled connection string, used by the app | Yes |
| `DIRECT_URL` | Supabase direct or session connection string, used for migrations | Yes |
| `BETTER_AUTH_SECRET` | From `npm run keys:generate` | Yes |
| `BETTER_AUTH_URL` | `https://YOUR-APP.vercel.app` | No |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY` | From `npm run keys:generate` | No |
| `VAPID_PRIVATE_KEY` | From `npm run keys:generate` | Yes |
| `VAPID_SUBJECT` | `mailto:you@example.com` | No |
| `CRON_SECRET` | From `npm run keys:generate`, at least 16 characters | Yes |
| `RESEND_API_KEY` | Resend dashboard | Yes |
| `EMAIL_FROM` | `onboarding@resend.dev` until you have a domain | No |
| `REMINDER_EMAIL_TO` | Your Resend account email | No |
| `GEMINI_API_KEY` | Google AI Studio | Yes |
| `GEMINI_MODEL` | `gemini-3.5-flash-lite` | No |
| `APP_TIMEZONE` | `Asia/Dhaka` | No |
| `DATABASE_CA_CERT` | Optional. Supabase CA certificate, to also verify the database server. The connection is encrypted either way | No |

- Never commit `.env`. Only `.env.example`, with empty values, goes to GitHub.
- Do not change the VAPID keys after launch. If they change, turn notifications on again on every device.
- If the Gemini model stops working, choose another free model in AI Studio and change `GEMINI_MODEL`.

## 4. Commands

| Command | What it does |
|---|---|
| `npm run dev` | Start on your computer |
| `npm run build` | Production build |
| `npm run lint` | Check code style |
| `npm run typecheck` | Check types |
| `npm test` | Tests for dates and rules. With `TEST_DATABASE_URL` also the sending engine |
| `npm run test:e2e` | Browser tests at phone and desktop size. Needs `npm run build` and `TEST_DATABASE_URL` |
| `npm run db:migrate` | Create and apply migrations during development |
| `npm run db:deploy` | Apply existing migrations to the live database |
| `npm run admin:create` | Create the admin or reset the password |
| `npm run keys:generate` | Print new VAPID keys and secrets |
| `npm run setup` | Guided setup: keys, tables, admin |
| `npm run setup:backup -- https://YOUR-APP.vercel.app` | Turn on the hourly backup schedule in Supabase |
| `npm run setup:check` | Check every key, the database, Gemini, Resend and the live site. Add `-- https://YOUR-APP.vercel.app` for the live site and `--email` for a test email |

`TEST_DATABASE_URL` must be a **separate, empty** PostgreSQL database with the migrations applied. The tests delete everything in it. Never use the live database.

---

## 5. Deploy to Vercel

1. Push the project to GitHub.
2. In Vercel, choose **Add New → Project** and import the repo.
3. Under **Environment Variables**, press **Import .env**, choose `.env.vercel`, and set the environment to **Production**. Then deploy.
4. If the live URL is different from the one you gave in `npm run setup`, correct `BETTER_AUTH_URL`, then deploy again. Login does not work until the address is right.
5. Run `npm run db:deploy` and `npm run admin:create` with the live database in `.env`. If you already did this in section 2 with the same database, skip it.

### After an update

Database changes need no extra step. The build command in `vercel.json` applies new folders in `prisma/migrations` to the live database after a successful production build, just before the new version goes live. If that step fails, the deployment fails and the old version stays online. Preview deployments never change the database.

The old version runs on the new tables for a moment, so a migration may only **add** things. Remove a column one release after the code stopped using it.

### Region

`vercel.json` sets `"regions": ["dub1"]` (Ireland), because the Supabase database is in `eu-west-1`, also Ireland. The app asks the database several times per page, so both must be close together. If you move the database, change this too. Singapore is `sin1`, Mumbai is `bom1`.

### Main schedule

This file is in the repo. Vercel reads it on every production deploy.

`vercel.json`

```json
{
  "$schema": "https://openapi.vercel.sh/vercel.json",
  "regions": ["dub1"],
  "schedules": {
    "send-reminders": {
      "schedule": "*/15 * * * *",
      "timezone": "Asia/Dhaka",
      "path": "/api/cron/reminders",
      "requestMethod": "POST"
    }
  }
}
```

Vercel sends `CRON_SECRET` in the `Authorization` header. Use `schedules`, not the older `crons` setting, which runs only once a day on the free plan.

### Backup schedule

Run this once on your computer, with your live address:

```bash
npm run setup:backup -- https://YOUR-APP.vercel.app
```

It turns on Supabase Cron, saves the address and `CRON_SECRET` encrypted in Supabase Vault, creates an hourly job and tests it. If you change `CRON_SECRET`, change it on Vercel **and** in `.env`, deploy again, then run this again.

---

## 6. Install on iPhone

Needs iOS 16.4 or newer. iOS 18.4 or newer is better.

1. Open your live URL in **Safari**.
2. Tap **Share**, then **Add to Home Screen**, then **Add**.
3. Open the app from the **new icon**, not from Safari.
4. Log in again. The home screen app does not share Safari's login.
5. Go to **Settings → Notifications**, tap **Turn on notifications**, then **Allow**.
6. Tap **Send test notification**, lock the phone and wait for it.
7. If you use Focus or Do Not Disturb, add the app to the allowed apps.

A notification is not an alarm. In silent mode it makes no sound.

## 7. Check that it really works

First let the computer check. Run this with your live address:

```bash
npm run setup:check -- https://YOUR-APP.vercel.app --email
```

It uses the keys in your `.env`, so they must be the same as on Vercel. Then test on the phone. Do this once after every big change:

1. Add an event for **tomorrow**.
2. Add a custom reminder about 20 minutes from now.
3. Lock the phone and wait. The notification and the email should arrive within 15 minutes of the time you chose.
4. Tap it. The event should open.
5. Open **Settings → Notifications** and check that "Last check" is less than 30 minutes old.

## 8. Problems

| Problem | Try this |
|---|---|
| No "Allow" question on iPhone | Open the app from the home screen icon, not Safari |
| I tapped "Don't Allow" | iPhone **Settings → Notifications → MoneRakho → Allow Notifications** |
| The test arrives but reminders do not | Open your project's schedules in the Vercel dashboard. Is `send-reminders` active, and did the last run return 200? |
| Schedule returns 401 | `CRON_SECRET` is missing or was changed without a new deploy |
| Notifications stopped after some weeks | Open the app once so it can register again. If that fails, remove the icon and install again |
| Email does not arrive | `REMINDER_EMAIL_TO` must be your Resend account email. Check spam |
| Chat says the limit is reached | Wait, or use the Today / This week / Next event buttons, which need no AI |
| Database connection error | Supabase may have paused the project. Resume it in the dashboard |
| An event shows on the wrong day | Check that `APP_TIMEZONE` is `Asia/Dhaka` |

---

## Folder structure

```text
├── app/
│   ├── (auth)/login/
│   ├── (app)/                 # home, calendar, events, notes, chat, notifications, settings
│   ├── api/                   # events, notes, push, chat, export, restore, backup, cron/reminders
│   └── manifest.ts            # makes the site installable
├── components/                # ui, calendar, events, notes, chat, home, settings
├── content/help.md            # what the chat knows about using the app
├── lib/
│   ├── dates.ts  recurrence.ts
│   ├── reminders/             # rules, sync (creates rows), run (sends them)
│   ├── client/                # browser helpers
│   ├── push/  email/  ai/
│   ├── auth.ts
│   └── db.ts
├── prisma/                    # schema and migrations
├── public/                    # icons, sw.js
├── scripts/                   # setup, setup:backup, setup:check, admin:create, keys:generate
├── tests/
├── .env.example
├── vercel.json
├── PRD.md
└── README.md
```

## Working on the code

Rules for anyone, or any AI tool, writing code here:

- Read `PRD.md` first. If the code and the PRD disagree, ask.
- Use the newest patch of Next.js 16, because security fixes come out often.
- Never send a reminder without claiming its row first (PRD 6.2). This is what prevents duplicates.
- Add a test for every change to date rules: month end, 29 February, repeat, time zone.
- Every new table needs `ENABLE ROW LEVEL SECURITY` in its migration, like in the first one.
- Keep every secret on the server.

## Privacy

Google may use content sent to the free Gemini tier to improve its products. The chat sends only what a question needs, never reads notes marked **Private**, and cannot read any note until you allow it in Settings. Do not save passwords, PINs or bank details in notes.

## License

Private project. All rights reserved.
