// Инфраструктурная реализация генерации
// и хеширования refresh-токенов.

import { randomBytes, createHash } from "node:crypto";

import type { RefreshTokenService } from "../../application/interfaces/security/refresh-token-service.interface.js";

export class CryptoRefreshTokenService implements RefreshTokenService {
  generate(): string {
    return randomBytes(32).toString("base64url");
  }

  hash(refreshToken: string): string {
    return createHash("sha256")
      .update(refreshToken)
      .digest("hex");
  }
}