// Реализация хеширования и проверки паролей
// с использованием библиотеки Argon2.

import argon2 from "argon2";

import type { PasswordHasher } from "../../application/interfaces/security/password-hasher.interface.js";

export class Argon2PasswordHasher implements PasswordHasher {
  async hash(password: string): Promise<string> {
    return argon2.hash(password, {
      type: argon2.argon2id,
    });
  }

  //Проверяет пароль с выполнением хеширования даже при отсутствии аккаунта.
  async verify(
    passwordHash: string | null,
    password: string,
  ): Promise<boolean> {
    if (!passwordHash) {
      await this.hash(password);
      return false;
    }

    return argon2.verify(passwordHash, password);
  }
}