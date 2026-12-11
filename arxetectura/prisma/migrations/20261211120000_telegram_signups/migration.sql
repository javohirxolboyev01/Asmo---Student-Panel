-- Students register themselves in the bot; a teacher accepts them into a group.
-- Additive only: email becomes optional (students sign in through Telegram) and
-- a table for people who started the bot but are not students yet.
ALTER TABLE "User" ALTER COLUMN "email" DROP NOT NULL;

CREATE TABLE "TelegramSignup" (
    "id" TEXT NOT NULL,
    "telegramId" TEXT NOT NULL,
    "telegramUsername" TEXT,
    "telegramName" TEXT NOT NULL DEFAULT '',
    "firstName" TEXT,
    "lastName" TEXT,
    "phone" TEXT,
    "step" TEXT NOT NULL DEFAULT 'FIRST_NAME',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TelegramSignup_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "TelegramSignup_telegramId_key" ON "TelegramSignup"("telegramId");
CREATE INDEX "TelegramSignup_step_idx" ON "TelegramSignup"("step");
