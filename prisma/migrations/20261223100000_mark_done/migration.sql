-- AlterTable
ALTER TABLE "Event" ADD COLUMN     "untilDone" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "Reminder" ADD COLUMN     "followUp" INTEGER;

-- CreateTable
CREATE TABLE "EventDone" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "occurrenceDate" TEXT NOT NULL,
    "doneAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EventDone_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "EventDone_eventId_occurrenceDate_key" ON "EventDone"("eventId", "occurrenceDate");

-- CreateIndex
CREATE UNIQUE INDEX "Reminder_eventId_occurrenceDate_followUp_key" ON "Reminder"("eventId", "occurrenceDate", "followUp");

-- AddForeignKey
ALTER TABLE "EventDone" ADD CONSTRAINT "EventDone_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Supabase opens every table to its public API unless this is on. The app itself is not affected.
ALTER TABLE "EventDone" ENABLE ROW LEVEL SECURITY;
