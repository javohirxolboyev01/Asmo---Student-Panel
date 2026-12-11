-- Staff can delete chat messages: keep each message's ids in the family's
-- Telegram chat so it can be deleted there too. Additive only.
ALTER TABLE "ChatMessage" ADD COLUMN "tgMessageIds" INTEGER[] DEFAULT ARRAY[]::INTEGER[];
