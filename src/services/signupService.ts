// src/services/signupService.ts — people who signed up in the Telegram bot and
// wait for a teacher to put them into a group ("Foydalanuvchilar").
import { apiDelete, apiGet, apiPost } from "./apiClient";

export interface TelegramSignup {
  id: string;
  firstName: string;
  lastName: string;
  phone: string | null;
  telegramUsername: string | null;
  /** The name on their Telegram profile (often a nickname). */
  telegramName: string;
  createdAt: string;
  completedAt: string;
}

export const signupService = {
  list: async () => (await apiGet<{ signups: TelegramSignup[] }>("/telegram-signups")).signups ?? [],
  get: (id: string) => apiGet<TelegramSignup>(`/telegram-signups/${id}`),
  accept: (id: string, payload: { groupId: string; firstName: string; lastName: string; phone?: string | null }) =>
    apiPost<{ studentId: string }>(`/telegram-signups/${id}/accept`, payload),
  reject: (id: string) => apiDelete(`/telegram-signups/${id}`),
};
