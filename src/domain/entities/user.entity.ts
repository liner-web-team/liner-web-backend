// Доменная сущность пользователя LINER.

export interface User {
  readonly id: string;
  readonly email: string;
  readonly username: string | null;
  readonly displayName: string | null;
  readonly passwordHash: string | null;
}