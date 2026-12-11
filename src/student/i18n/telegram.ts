// Telegram Mini App: the sign-in gate inside Telegram and the login-page notice.
import type { StudentDict } from "./index";

const dict: StudentDict = {
  uz: {
    "tg.gateTitle": "Telegram orqali kirish",
    "tg.signingIn": "Kirilmoqda…",
    "tg.notLinked":
      "Siz hali ro'yxatdan o'tmagansiz. Botga qaytib /start bosing va ism, familiya, telefoningizni yuboring (yoki ustoz bergan kodni yuboring). Keyin ilovani qayta oching.",
    "tg.pending":
      "Ro'yxatdan o'tdingiz ✅ Ustozingiz sizni guruhga qo'shishini kuting — qo'shilgach, botga xabar keladi va ilovani ochishingiz mumkin.",
    "tg.failed": "Kirib bo'lmadi. Internetni tekshirib qayta urinib ko'ring.",
    "tg.signedOut": "Siz hisobdan chiqdingiz.",
    "tg.retry": "Qayta urinish",
    "tg.signIn": "Kirish",
    "tg.backToBot": "Botga qaytish",
    "tg.studentUseBot":
      "O'quvchilar ilovani faqat Telegram bot orqali ochadi. Botga /start bosib ro'yxatdan o'ting — ustozingiz sizni guruhga qo'shgach, ilovani bot ichidan ochasiz.",
    "tg.areYouStudent": "O'quvchimisiz?",
    "tg.openFromBot": "Ilovani Telegram botdan oching",
  },
  ru: {
    "tg.gateTitle": "Вход через Telegram",
    "tg.signingIn": "Входим…",
    "tg.notLinked":
      "Вы ещё не зарегистрированы. Вернитесь в бот, нажмите /start и отправьте имя, фамилию и телефон (или код от преподавателя). Затем откройте приложение снова.",
    "tg.pending":
      "Вы зарегистрированы ✅ Дождитесь, пока преподаватель добавит вас в группу — бот пришлёт сообщение, и приложение откроется.",
    "tg.failed": "Не удалось войти. Проверьте интернет и попробуйте снова.",
    "tg.signedOut": "Вы вышли из аккаунта.",
    "tg.retry": "Повторить",
    "tg.signIn": "Войти",
    "tg.backToBot": "Вернуться в бот",
    "tg.studentUseBot":
      "Ученики открывают приложение только через Telegram-бота. Нажмите /start в боте и зарегистрируйтесь — когда преподаватель добавит вас в группу, откройте приложение в боте.",
    "tg.areYouStudent": "Вы ученик?",
    "tg.openFromBot": "Откройте приложение в Telegram-боте",
  },
  en: {
    "tg.gateTitle": "Sign in with Telegram",
    "tg.signingIn": "Signing in…",
    "tg.notLinked":
      "You haven't signed up yet. Go back to the bot, press /start and send your name, last name and phone (or the code from your teacher), then open the app again.",
    "tg.pending":
      "You're signed up ✅ Wait for your teacher to add you to a group — the bot will message you and the app will open.",
    "tg.failed": "Couldn't sign in. Check your connection and try again.",
    "tg.signedOut": "You've signed out.",
    "tg.retry": "Try again",
    "tg.signIn": "Sign in",
    "tg.backToBot": "Back to the bot",
    "tg.studentUseBot":
      "Students open the app only through the Telegram bot. Press /start in the bot and sign up — once your teacher adds you to a group, open the app inside the bot.",
    "tg.areYouStudent": "A student?",
    "tg.openFromBot": "Open the app from the Telegram bot",
  },
};

export default dict;
