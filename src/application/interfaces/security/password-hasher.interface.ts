// Контракт хеширования и проверки паролей пользователей.

export interface PasswordHasher {
  hash(password: string): Promise<string>;

  verify(
    passwordHash: string | null,
    password: string,
  ): Promise<boolean>;
}