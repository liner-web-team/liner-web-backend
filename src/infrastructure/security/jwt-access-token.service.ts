// Инфраструктурная реализация создания и проверки
// JWT Access Token с использованием библиотеки jose.

import { SignJWT, jwtVerify } from "jose";

import type { AccessTokenService } from "../../application/interfaces/security/access-token-service.interface.js";
import { AuthError } from "../../application/errors/auth.error.js";

const ACCESS_TOKEN_TTL_SECONDS = 15 * 60;

export class JwtAccessTokenService implements AccessTokenService {
  constructor(private readonly jwtSecret: string) {}

  async createAccessToken(userId: string) {
    if (Buffer.byteLength(this.jwtSecret, "utf8") < 32) {
      throw new Error("JWT_SECRET must be at least 32 bytes");
    }

    const secret = new TextEncoder().encode(this.jwtSecret);

    const issuedAt = Math.floor(Date.now() / 1000);
    const expiresAt = issuedAt + ACCESS_TOKEN_TTL_SECONDS;

    const accessToken = await new SignJWT({})
      .setProtectedHeader({ alg: "HS256" })
      .setSubject(userId)
      .setIssuedAt(issuedAt)
      .setExpirationTime(expiresAt)
      .sign(secret);

    return {
      accessToken,
      accessTokenExpiresAt: new Date(
        expiresAt * 1000,
      ).toISOString(),
    };
  }

  async verifyAccessToken(accessToken: string) {
    if (Buffer.byteLength(this.jwtSecret, "utf8") < 32) {
      throw new Error("JWT_SECRET must be at least 32 bytes");
    }

    try {
      const { payload } = await jwtVerify(
        accessToken,
        new TextEncoder().encode(this.jwtSecret),
        { algorithms: ["HS256"] },
      );

      if (!payload.sub) {
        throw new Error("Missing user ID");
      }

      return { userId: payload.sub };
    } catch {
      throw new AuthError(
        "Invalid or expired access token",
        "INVALID_ACCESS_TOKEN",
      );
    }
  }
}