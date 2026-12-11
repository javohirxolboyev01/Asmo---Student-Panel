// src/modules/telegram/telegram.bot.ts — the student bot. A newcomer presses
// /start and the bot asks their first name, last name and phone; they then
// wait on the teacher panel's "Foydalanuvchilar" page until a teacher accepts
// them into a group (telegram.signup.ts), and the bot opens the Mini App.
// A one-time code from a teacher still links an account directly (fallback:
// a student the teacher created by hand, or a new phone / Telegram account).
//
// Production: webhook at {PUBLIC_APP_URL}/api/telegram/webhook (set on start).
// Local dev: long polling only with TELEGRAM_POLLING=1, and only with a
// separate test bot: polling removes the webhook of whatever bot the token is for.
import crypto from "node:crypto";
import { config } from "../../config.js";
import { logger } from "../../lib/logger.js";
import { prisma } from "../../lib/prisma.js";
import { tg } from "./telegram.api.js";
import { looksLikeCode, normalizeCode, redeemLinkCode } from "./telegram.link.js";
import { receiveFromBot } from "../chat/chat.telegram.js";
import { newId } from "../../utils/ids.js";

let botUsername = config.telegram.botUsername;
export const getBotUsername = () => botUsername;

/** Telegram sends this back in a header on every webhook call. */
export const webhookSecret = () =>
  crypto.createHash("sha256").update(`webhook:${config.telegram.botToken}`).digest("hex").slice(0, 48);

const appUrl = () => (config.telegram.publicAppUrl.startsWith("https://") ? config.telegram.publicAppUrl : "");

// style "success" paints the button green (Bot API 9.4+; older apps show the default look).
export const openAppMarkup = () =>
  appUrl()
    ? { inline_keyboard: [[{ text: "🚀 Ilovani ochish", style: "success", web_app: { url: appUrl() } }]] }
    : undefined;

const send = (chatId: number | string, text: string, withAppButton = false) =>
  tg("sendMessage", {
    chat_id: chatId,
    text,
    parse_mode: "HTML",
    ...(withAppButton && openAppMarkup() ? { reply_markup: openAppMarkup() } : {}),
  });

/** A message with a custom keyboard (the phone button) or one that removes it. */
const sendWithKeyboard = (chatId: number, text: string, reply_markup: object) =>
  tg("sendMessage", { chat_id: chatId, text, parse_mode: "HTML", reply_markup });

// The welcome banner (public/bot-banner.jpg). After the first upload Telegram
// gives a file_id, which is reused so the image isn't fetched again each time.
let bannerFileId = "";
const sendWithBanner = async (chatId: number | string, caption: string, withAppButton = false) => {
  const photo = bannerFileId || (appUrl() ? `${appUrl()}/bot-banner.jpg` : "");
  if (!photo) return send(chatId, caption, withAppButton);
  try {
    const sent = await tg<{ photo?: { file_id: string }[] }>("sendPhoto", {
      chat_id: chatId,
      photo,
      caption,
      parse_mode: "HTML",
      ...(withAppButton && openAppMarkup() ? { reply_markup: openAppMarkup() } : {}),
    });
    bannerFileId = sent.photo?.at(-1)?.file_id ?? bannerFileId;
  } catch {
    // Image unreachable (e.g. mid-deploy): the text alone still does the job.
    bannerFileId = "";
    await send(chatId, caption, withAppButton);
  }
};

export const escapeHtml = (s: string) => s.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]!);

// Wrong codes per Telegram user: 8 per 15 minutes (codes are 8 chars of 32 symbols).
const failures = new Map<number, { count: number; resetAt: number }>();
const FAIL_WINDOW = 15 * 60_000;
const tooManyFailures = (userId: number) => {
  const entry = failures.get(userId);
  return !!entry && entry.resetAt > Date.now() && entry.count >= 8;
};
const recordFailure = (userId: number) => {
  const now = Date.now();
  const entry = failures.get(userId);
  if (!entry || entry.resetAt <= now) failures.set(userId, { count: 1, resetAt: now + FAIL_WINDOW });
  else entry.count += 1;
};
setInterval(() => {
  const now = Date.now();
  for (const [k, v] of failures) if (v.resetAt <= now) failures.delete(k);
}, 60_000).unref();

// ── Self sign-up: first name → last name → phone → wait for a teacher ──

const NAME_RE = /^\p{L}[\p{L}\p{M}'ʻʼ’`‘\- ]{1,39}$/u;
/** "javohir" → "Javohir"; the rest is kept as typed ("O'g'iloy", "Abdulla-ugli"). */
const tidyName = (raw: string) => {
  const name = raw.replace(/\s+/g, " ").trim();
  return name.charAt(0).toLocaleUpperCase("uz") + name.slice(1);
};
/** Typed phone → "+998901234567"; 9 digits are taken as a local Uzbek number. */
const tidyPhone = (raw: string) => {
  const digits = raw.replace(/\D/g, "");
  if (digits.length === 9) return `+998${digits}`;
  return digits.length >= 10 && digits.length <= 15 ? `+${digits}` : null;
};

const PHONE_KEYBOARD = {
  keyboard: [[{ text: "📱 Raqamimni yuborish", request_contact: true }]],
  resize_keyboard: true,
  one_time_keyboard: true,
  input_field_placeholder: "+998 90 123 45 67",
};
const NO_KEYBOARD = { remove_keyboard: true };

const WELCOME = [
  "👋 <b>Assalomu alaykum!</b>",
  "",
  "Bu — <b>Asmo Learning</b> o'quvchilar ilovasi: darslar, uyga vazifalar, testlar va coinlar bir joyda.",
  "",
  "Ro'yxatdan o'tish 1 daqiqa: ism, familiya va telefon raqamingiz. Keyin ustozingiz sizni guruhingizga qo'shadi.",
  "",
  "🔑 Ustozingiz <b>8 belgili kod</b> bergan bo'lsa, shunchaki kodni yuboring.",
].join("\n");
const ASK_FIRST = "✍️ <b>Ismingizni</b> yozing:";
const ASK_LAST = "✍️ <b>Familiyangizni</b> yozing:";
const ASK_PHONE =
  "📱 <b>Telefon raqamingizni</b> yuboring: pastdagi <b>«📱 Raqamimni yuborish»</b> tugmasini bosing yoki raqamni yozing (masalan, <code>+998 90 123 45 67</code>).";
const BAD_NAME = "😕 Iltimos, faqat harflardan iborat haqiqiy ismingizni yozing (2–40 belgi).";
const BAD_LAST = "😕 Iltimos, faqat harflardan iborat haqiqiy familiyangizni yozing (2–40 belgi).";
const BAD_PHONE = "😕 Raqam noto'g'ri. Pastdagi tugmani bosing yoki raqamni to'liq yozing: <code>+998 90 123 45 67</code>";
const WAITING = [
  "⏳ <b>Ustozingiz hali tasdiqlamadi.</b>",
  "",
  "Ustoz sizni guruhga qo'shishi bilan shu yerga xabar keladi va ilova ochiladi.",
  "",
  "🔑 Ustozingiz kod bergan bo'lsa, kodni yuboring.",
].join("\n");

const findSignup = (telegramId: string) => prisma.telegramSignup.findUnique({ where: { telegramId } });

/** /start for someone who isn't a student: (re)starts the questions, or says they're waiting. */
async function startSignup(chatId: number, from: any) {
  const telegramId = String(from.id);
  const existing = await findSignup(telegramId);
  if (existing?.step === "DONE") return send(chatId, WAITING);
  const telegramName = [from.first_name, from.last_name].filter(Boolean).join(" ").slice(0, 120);
  await prisma.telegramSignup.upsert({
    where: { telegramId },
    update: { step: "FIRST_NAME", telegramUsername: from.username ?? null, telegramName },
    create: { id: newId(), telegramId, telegramUsername: from.username ?? null, telegramName },
  });
  await sendWithBanner(chatId, WELCOME);
  await sendWithKeyboard(chatId, ASK_FIRST, NO_KEYBOARD);
}

/** Everyone who can accept a new student (teachers and admins) gets an in-app notice. */
async function notifyStaff(firstName: string, lastName: string) {
  const staff = await prisma.user.findMany({
    where: { role: { in: ["TEACHER", "ADMIN"] }, status: "ACTIVE" },
    select: { id: true },
  });
  if (!staff.length) return;
  await prisma.notification.createMany({
    data: staff.map((u) => ({
      id: newId(),
      userId: u.id,
      type: "SYSTEM",
      title: "Yangi foydalanuvchi",
      message: `${firstName} ${lastName} botdan ro'yxatdan o'tdi — «Foydalanuvchilar» sahifasida guruhga qo'shing.`,
    })),
  });
}

async function finishSignup(chatId: number, signupId: string, phone: string) {
  const done = await prisma.telegramSignup.update({ where: { id: signupId }, data: { phone, step: "DONE" } });
  await sendWithKeyboard(
    chatId,
    [
      `✅ <b>Rahmat, ${escapeHtml(done.firstName ?? "")}!</b>`,
      "",
      "Ma'lumotlaringiz ustozga yuborildi. Ustoz sizni guruhingizga qo'shishi bilan shu yerga xabar keladi va ilovani ochishingiz mumkin bo'ladi.",
    ].join("\n"),
    NO_KEYBOARD,
  );
  logger.info("Telegram signup completed", { signupId });
  void notifyStaff(done.firstName ?? "", done.lastName ?? "").catch((error) =>
    logger.warn("Signup staff notice failed", { error }),
  );
}

/** One answer to the current question. */
async function answerSignup(chatId: number, signup: { id: string; step: string }, text: string) {
  if (signup.step === "FIRST_NAME" || signup.step === "LAST_NAME") {
    const first = signup.step === "FIRST_NAME";
    if (!NAME_RE.test(text.replace(/\s+/g, " ").trim())) return send(chatId, first ? BAD_NAME : BAD_LAST);
    await prisma.telegramSignup.update({
      where: { id: signup.id },
      data: first ? { firstName: tidyName(text), step: "LAST_NAME" } : { lastName: tidyName(text), step: "PHONE" },
    });
    return first ? send(chatId, ASK_LAST) : sendWithKeyboard(chatId, ASK_PHONE, PHONE_KEYBOARD);
  }
  if (signup.step === "PHONE") {
    const phone = tidyPhone(text);
    if (!phone) return sendWithKeyboard(chatId, BAD_PHONE, PHONE_KEYBOARD);
    return finishSignup(chatId, signup.id, phone);
  }
}

/** The "📱 Raqamimni yuborish" button: only the sender's own number counts. */
async function handleContact(chatId: number, from: any, contact: any) {
  const signup = await findSignup(String(from.id));
  if (!signup) return startSignup(chatId, from);
  if (signup.step === "DONE") return send(chatId, WAITING);
  if (signup.step !== "PHONE") return answerSignup(chatId, signup, ""); // repeats the current question
  if (contact.user_id !== from.id)
    return sendWithKeyboard(chatId, "😕 Iltimos, <b>o'zingizning</b> raqamingizni tugma orqali yuboring.", PHONE_KEYBOARD);
  const phone = tidyPhone(String(contact.phone_number ?? ""));
  if (!phone) return sendWithKeyboard(chatId, BAD_PHONE, PHONE_KEYBOARD);
  return finishSignup(chatId, signup.id, phone);
}

/** After a teacher accepted the sign-up: welcome into the group, with the app button. */
export const sendAccepted = (telegramId: string, firstName: string, groupName: string) =>
  sendWithBanner(
    telegramId,
    [
      `🎉 <b>Tabriklaymiz, ${escapeHtml(firstName)}!</b>`,
      "",
      `Siz <b>«${escapeHtml(groupName)}»</b> guruhiga qo'shildingiz ✅`,
      "",
      "Ilovani istalgan vaqtda oching:",
      "• pastdagi <b>🚀 Ilovani ochish</b> tugmasi",
      "• yoki chat menyusidagi <b>📚 Ilova</b> tugmasi",
      "",
      "💬 Ustozga savolingiz bo'lsa, shu chatga yozing — xabar ustozga boradi.",
    ].join("\n"),
    true,
  );

export const sendRejected = (telegramId: string) =>
  send(
    telegramId,
    "ℹ️ Ro'yxatdan o'tish so'rovingiz ustoz tomonidan bekor qilindi. Xato bo'lsa, ustozingizga murojaat qiling yoki /start bosib qaytadan yuboring.",
  );

const sendLinked = (chatId: number, firstName: string) =>
  sendWithBanner(
    chatId,
    [
      `🎉 <b>Tabriklaymiz, ${escapeHtml(firstName)}!</b>`,
      "",
      "Hisobingiz shu Telegramga ulandi ✅",
      "",
      "Ilovani istalgan vaqtda oching:",
      "• pastdagi <b>🚀 Ilovani ochish</b> tugmasi",
      "• yoki chat menyusidagi <b>📚 Ilova</b> tugmasi",
      "",
      "💬 Ustozga savolingiz bo'lsa, shu chatga yozing — xabar ustozga boradi.",
    ].join("\n"),
    true,
  );

async function handleMessage(message: any) {
  const chatId: number = message.chat?.id;
  const from = message.from;
  if (!from || from.is_bot || message.chat?.type !== "private") return;
  const rawText = typeof message.text === "string" ? message.text.trim() : "";

  // A linked account (the student or a parent on the same Telegram): anything
  // that isn't a command goes to the teacher chat. A valid new link code still
  // re-links (e.g. the teacher made a fresh code for this phone).
  if (!rawText.startsWith("/")) {
    const linked = await prisma.user.findFirst({
      where: { telegramId: String(from.id), role: "STUDENT", status: "ACTIVE" },
      select: { id: true },
    });
    if (linked) {
      const code = normalizeCode(rawText);
      if (rawText && looksLikeCode(code)) {
        const student = await redeemLinkCode(code, { id: from.id, username: from.username });
        if (student) {
          logger.info("Telegram re-linked", { userId: student.id });
          return sendLinked(chatId, student.firstName);
        }
      }
      return receiveFromBot(linked.id, message);
    }
  }

  if (message.contact) return handleContact(chatId, from, message.contact);
  if (typeof message.text !== "string") return;
  const text = rawText;
  const telegramId = String(from.id);

  const isStart = /^\/start(\s|$)/.test(text);
  // "/start CODE" comes from a t.me/<bot>?start=CODE link.
  const payload = isStart ? text.slice(6).trim() : text.startsWith("/") ? "" : text;

  if (!payload) {
    const linked = await prisma.user.findFirst({
      where: { telegramId, role: "STUDENT", status: "ACTIVE" },
      select: { firstName: true },
    });
    if (linked)
      return sendWithBanner(
        chatId,
        `👋 Salom, <b>${escapeHtml(linked.firstName)}</b>!\n\nDarslar, vazifalar va testlaringiz sizni kutmoqda. Ilovani pastdagi tugma orqali oching 👇\n\n💬 Ustozga savol bo'lsa, shu chatga yozing.`,
        true,
      );
    return startSignup(chatId, from);
  }

  const signup = await findSignup(telegramId);
  // Answering a sign-up question (a name, a phone) — unless it is a valid code.
  const answering = !isStart && !!signup && signup.step !== "DONE";
  const code = normalizeCode(payload);

  // Codes are tried first. Every miss counts towards the limit — also in the
  // name questions, so they can't be used to guess codes.
  if (looksLikeCode(code)) {
    if (tooManyFailures(from.id)) {
      if (!answering) return send(chatId, "⏳ Juda ko'p noto'g'ri urinish. 15 daqiqadan keyin qayta urinib ko'ring.");
    } else {
      const student = await redeemLinkCode(code, { id: from.id, username: from.username });
      if (student) {
        failures.delete(from.id);
        logger.info("Telegram linked", { userId: student.id });
        // The phone button may still be showing from the sign-up questions.
        if (signup?.step === "PHONE")
          await sendWithKeyboard(chatId, "🔑 Kod qabul qilindi.", NO_KEYBOARD).catch(() => undefined);
        await sendLinked(chatId, student.firstName);
        if (!appUrl()) logger.warn("PUBLIC_APP_URL is not an https URL; the bot cannot show the Mini App button");
        return;
      }
      recordFailure(from.id);
      if (!answering)
        return send(
          chatId,
          "😕 <b>Kod topilmadi</b>\n\nKod noto'g'ri yoki muddati o'tgan. Tekshirib qayta yuboring yoki ustozingizdan yangi kod so'rang.",
        );
    }
  }

  if (answering) return answerSignup(chatId, signup!, payload);
  if (signup?.step === "DONE") return send(chatId, WAITING);
  return startSignup(chatId, from);
}

/** Handles one Telegram update; never throws (a failing update must not block the others). */
export async function handleUpdate(update: any) {
  try {
    if (update?.message) await handleMessage(update.message);
  } catch (error) {
    logger.error("Telegram update failed", { error });
  }
}

async function configureBot() {
  const me = await tg<{ username: string }>("getMe");
  botUsername = me.username;
  await tg("setMyCommands", { commands: [{ command: "start", description: "🚀 Ilovani ochish / ro'yxatdan o'tish" }] });
  // Shown in an empty chat before "Start", and on the bot's profile.
  await tg("setMyDescription", {
    description:
      "📚 Asmo Learning — o'quvchilar ilovasi.\n\nDarslar, uyga vazifalar, testlar, coinlar va reyting — hammasi Telegram ichida.\n\n▶️ «Start» ni bosing va ro'yxatdan o'ting — ustozingiz sizni guruhingizga qo'shadi.",
  });
  await tg("setMyShortDescription", {
    short_description: "Asmo Learning o'quvchilar ilovasi: darslar, testlar, coinlar va reyting 📚",
  });
  if (appUrl())
    await tg("setChatMenuButton", { menu_button: { type: "web_app", text: "📚 Ilova", web_app: { url: appUrl() } } });
}

/** Starts the bot (webhook or opt-in polling). Returns a stop function. */
export function startTelegramBot(): () => void {
  if (!config.telegram.botToken) return () => undefined;
  const controller = new AbortController();

  (async () => {
    try {
      await configureBot();
      if (appUrl()) {
        await tg("setWebhook", {
          url: `${appUrl()}/api/telegram/webhook`,
          secret_token: webhookSecret(),
          allowed_updates: ["message"],
        });
        logger.info("Telegram bot ready (webhook)", { bot: botUsername });
        return;
      }
      if (process.env.TELEGRAM_POLLING !== "1") {
        logger.warn("Telegram bot: no https PUBLIC_APP_URL and TELEGRAM_POLLING is off; not receiving messages");
        return;
      }
      await tg("deleteWebhook", {});
      logger.info("Telegram bot ready (polling)", { bot: botUsername });
      let offset = 0;
      while (!controller.signal.aborted) {
        try {
          const updates = await tg<any[]>(
            "getUpdates",
            { offset, timeout: 25, allowed_updates: ["message"] },
            controller.signal,
          );
          for (const update of updates) {
            offset = update.update_id + 1;
            await handleUpdate(update);
          }
        } catch (error) {
          if (controller.signal.aborted) break;
          logger.warn("Telegram polling error", { error });
          await new Promise((r) => setTimeout(r, 5000));
        }
      }
    } catch (error) {
      logger.error("Telegram bot setup failed", { error });
    }
  })();

  return () => controller.abort();
}
