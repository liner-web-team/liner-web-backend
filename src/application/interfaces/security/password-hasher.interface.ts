// Контракт хеширования и проверки паролей пользователей.

export interface PasswordHasher {
  hash(password: string): Promise<string>;

  verify(
    passwordHash: string,
    password: string,
  ): Promise<boolean>;
}