//Инфраструктурная реализация создания и проверки JWT Access Token.

import { SignJWT, jwtVerify } from "jose";

import type { AccessTokenService } from "../../application/interfaces/security/access-token-service.interface.js";
import { AuthError } from "../../application/errors/auth.error.js";

const ACCESS_TOKEN_TTL_SECONDS = 15 * 60;

const UUID_PATTERN =
  /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

export class JwtAccessTokenService implements AccessTokenService {
  constructor(private readonly jwtSecret: string) {}

  //Создаёт JWT с привязкой к пользовательской сессии.
  async createAccessToken(
    userId: string,
    sessionId: string,
  ) {
    if (Buffer.byteLength(this.jwtSecret, "utf8") < 32) {
      throw new Error("JWT_SECRET must be at least 32 bytes");
    }

    if (
      !UUID_PATTERN.test(userId) ||
      !UUID_PATTERN.test(sessionId)
    ) {
      throw new Error("Invalid user or session ID");
    }

    const secret = new TextEncoder().encode(this.jwtSecret);

    const issuedAt = Math.floor(Date.now() / 1000);
    const expiresAt = issuedAt + ACCESS_TOKEN_TTL_SECONDS;

    const accessToken = await new SignJWT({
      sid: sessionId,
    })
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

  //Проверяет подпись, срок действия и идентификаторы JWT.
  async verifyAccessToken(accessToken: string) {
    if (Buffer.byteLength(this.jwtSecret, "utf8") < 32) {
      throw new Error("JWT_SECRET must be at least 32 bytes");
    }

    try {
      const { payload } = await jwtVerify(
        accessToken,
        new TextEncoder().encode(this.jwtSecret),
        {
          algorithms: ["HS256"],
          requiredClaims: ["sub", "sid", "iat", "exp"],
        },
      );

      if (
        typeof payload.sub !== "string" ||
        !UUID_PATTERN.test(payload.sub) ||
        typeof payload.sid !== "string" ||
        !UUID_PATTERN.test(payload.sid)
      ) {
        throw new Error("Invalid user or session ID");
      }

      return {
        userId: payload.sub,
        sessionId: payload.sid,
      };
    } catch {
      throw new AuthError(
        "Invalid or expired access token",
        "INVALID_ACCESS_TOKEN",
      );
    }
  }
}