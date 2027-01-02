// Контракт репозитория для сценариев регистрации
// и аутентификации пользователя.

import type { User } from "../../../domain/entities/user.entity.js";

export type AuthAccountRecord = Pick<User, "id" | "passwordHash">;

export interface AuthRepository {
  findByEmail(email: string): Promise<AuthAccountRecord | null>;
  createAccount(input: CreateAuthAccountInput): Promise<string>;
}

export interface CreateAuthAccountInput {
  email: string;
  username: string;
  displayName: string;
  passwordHash: string;
  signupNetwork: string;
}