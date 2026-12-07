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

  async verify(
    passwordHash: string,
    password: string,
  ): Promise<boolean> {
    return argon2.verify(passwordHash, password);
  }
}