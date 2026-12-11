// src/modules/chat/chat.telegram.ts — the Telegram side of the teacher ↔ family
// chat. The student and their parents share the student's linked Telegram
// account, so anything that account writes to the bot (that isn't a command)
// lands in that student's thread in the teacher panel; staff replies are
// delivered back through the bot.
//
// Telegram is the file storage: for photos, voice messages and videos only the
// Telegram file_id is saved; the server fetches the file when someone views it.
import { prisma } from "../../lib/prisma.js";
import { newId } from "../../utils/ids.js";
import { tg, tgUpload } from "../telegram/telegram.api.js";
import { nudgeArchiver } from "./chat.archive.js";

const escapeHtml = (s: string) => s.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]!);

/** Telegram's limits are 4096 (text) and 1024 (caption); keep room for the header line. */
export const MAX_CHAT_TEXT = 3500;
export const MAX_CAPTION = 900;

export type ChatKind = "text" | "photo" | "voice" | "video_note" | "video";

/** What an incoming Telegram message carries, or null when it's a kind we don't take. */
const incomingMedia = (message: any): { kind: ChatKind; fileId: string | null; duration: number | null } | null => {
  if (message.photo?.length) return { kind: "photo", fileId: message.photo.at(-1).file_id, duration: null };
  if (message.voice) return { kind: "voice", fileId: message.voice.file_id, duration: message.voice.duration ?? null };
  if (message.video_note)
    return { kind: "video_note", fileId: message.video_note.file_id, duration: message.video_note.duration ?? null };
  if (message.video) return { kind: "video", fileId: message.video.file_id, duration: message.video.duration ?? null };
  if (typeof message.text === "string") return { kind: "text", fileId: null, duration: null };
  return null;
};

// A short "sent to the teacher" note, at most once per half hour per thread,
// so a family writing several messages in a row isn't answered every time.
const RECEIPT_GAP = 30 * 60_000;

/** Saves a message the student's Telegram account sent to the bot. */
export async function receiveFromBot(studentId: string, message: any) {
  const chatId: number = message.chat.id;
  const media = incomingMedia(message);
  const text = String(message.text ?? message.caption ?? "").trim().slice(0, MAX_CHAT_TEXT);

  if (!media || (media.kind === "text" && !text)) {
    await tg("sendMessage", {
      chat_id: chatId,
      text: "ℹ️ Ustozga <b>matn</b>, <b>rasm</b>, <b>ovozli xabar</b> yoki <b>video</b> yuborish mumkin.",
      parse_mode: "HTML",
    });
    return;
  }

  const recent = await prisma.chatMessage.findFirst({
    where: { studentId, fromStudent: true, createdAt: { gt: new Date(Date.now() - RECEIPT_GAP) } },
    select: { id: true },
  });
  await prisma.chatMessage.create({
    data: {
      id: newId(),
      studentId,
      fromStudent: true,
      kind: media.kind,
      text,
      fileId: media.fileId,
      duration: media.duration,
      tgMessageIds: [message.message_id],
    },
  });
  nudgeArchiver();

  // Quiet receipt on the message itself; older Telegram apps may not support it.
  await tg("setMessageReaction", {
    chat_id: chatId,
    message_id: message.message_id,
    reaction: [{ type: "emoji", emoji: "👌" }],
  }).catch(() => {});
  if (!recent)
    await tg("sendMessage", {
      chat_id: chatId,
      text: "✅ Xabaringiz ustozga yuborildi. Javob shu chatga keladi.",
    });
}

const header = (senderName: string) => `💬 <b>${escapeHtml(senderName)}</b> (ustoz)`;

/**
 * Delivers a staff text reply to the student's Telegram (throws TelegramApiError
 * on failure). Returns the Telegram message ids (kept so it can be deleted).
 */
export async function sendToFamily(telegramId: string, senderName: string, text: string): Promise<number[]> {
  const sent = await tg<{ message_id: number }>("sendMessage", {
    chat_id: telegramId,
    text: `${header(senderName)}:\n\n${escapeHtml(text)}`,
    parse_mode: "HTML",
    link_preview_options: { is_disabled: true },
  });
  return [sent.message_id];
}

export interface OutgoingFile {
  data: Buffer;
  filename: string;
  type: string;
}

/**
 * Delivers a staff photo / voice / round video. Returns the Telegram file_id
 * (what gets saved), the duration Telegram reports and the message ids.
 */
export async function sendMediaToFamily(
  telegramId: string,
  senderName: string,
  kind: Exclude<ChatKind, "text" | "video">,
  file: OutgoingFile,
  caption: string,
): Promise<{ fileId: string; duration: number | null; messageIds: number[] }> {
  const captionHtml = caption ? `${header(senderName)}:\n\n${escapeHtml(caption)}` : header(senderName);
  if (kind === "photo") {
    const sent = await tgUpload<{ message_id: number; photo: { file_id: string }[] }>(
      "sendPhoto",
      { chat_id: telegramId, caption: captionHtml, parse_mode: "HTML" },
      { field: "photo", ...file },
    );
    return { fileId: sent.photo.at(-1)!.file_id, duration: null, messageIds: [sent.message_id] };
  }
  if (kind === "voice") {
    const sent = await tgUpload<{ message_id: number; voice: { file_id: string; duration?: number } }>(
      "sendVoice",
      { chat_id: telegramId, caption: captionHtml, parse_mode: "HTML" },
      { field: "voice", ...file },
    );
    return { fileId: sent.voice.file_id, duration: sent.voice.duration ?? null, messageIds: [sent.message_id] };
  }
  // Round videos can't carry a caption: the sender line goes just before.
  const line = await tg<{ message_id: number }>("sendMessage", {
    chat_id: telegramId,
    text: `${header(senderName)}:`,
    parse_mode: "HTML",
  });
  const sent = await tgUpload<{ message_id: number; video_note: { file_id: string; duration?: number } }>(
    "sendVideoNote",
    { chat_id: telegramId },
    { field: "video_note", ...file },
  );
  return {
    fileId: sent.video_note.file_id,
    duration: sent.video_note.duration ?? null,
    messageIds: [line.message_id, sent.message_id],
  };
}

// Telegram lets a bot delete messages of a private chat (its own and the
// user's) only within 48 hours of sending.
const TG_DELETE_WINDOW = 48 * 60 * 60_000;

/**
 * Removes a chat message from the family's Telegram, if it's still possible.
 * Best effort: true when Telegram confirmed it, false otherwise (too old, the
 * family already deleted it, the bot is blocked…) — never throws.
 */
export async function deleteFromFamily(
  telegramId: string | null,
  message: { tgMessageIds: number[]; createdAt: Date },
): Promise<boolean> {
  if (!telegramId || message.tgMessageIds.length === 0) return false;
  if (Date.now() - message.createdAt.getTime() > TG_DELETE_WINDOW - 60_000) return false;
  try {
    await tg("deleteMessages", { chat_id: telegramId, message_ids: message.tgMessageIds });
    return true;
  } catch {
    return false;
  }
}
