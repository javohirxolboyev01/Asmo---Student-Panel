// src/types/user.ts
export interface User {
  id: string;
  /** Students made from the bot have none (they sign in through Telegram). */
  email: string | null;
  firstName: string;
  lastName: string;
  role: string;
  avatar: string | null;
  phone?: string | null;
}

export interface AuthResponse {
  user: User;
  accessToken: string;
  refreshToken?: string;
}
