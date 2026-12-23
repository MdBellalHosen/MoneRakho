-- AlterTable
ALTER TABLE "Settings" ADD COLUMN     "backupError" TEXT,
ADD COLUMN     "backupSentAt" TIMESTAMPTZ(3),
ADD COLUMN     "backupTriedAt" TIMESTAMPTZ(3),
ADD COLUMN     "weeklyBackup" BOOLEAN NOT NULL DEFAULT false;
