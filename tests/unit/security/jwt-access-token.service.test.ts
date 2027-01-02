//Проверки JWT с обязательной привязкой к пользовательской сессии.

import { describe, expect, it } from "vitest";
import { decodeJwt, SignJWT, type JWTPayload } from "jose";
import { JwtAccessTokenService } from "../../../src/infrastructure/security/jwt-access-token.service.js";

const secret = "liner-web-integration-test-secret-32-bytes";
const userId = "a0000000-0000-4000-8000-000000000001";
const sessionId = "b0000000-0000-4000-8000-000000000001";
const service = new JwtAccessTokenService(secret);

//Создаёт подписанный токен с произвольными claims.
function sign(payload: JWTPayload, signingSecret = secret) {
  return new SignJWT(payload)
    .setProtectedHeader({ alg: "HS256" })
    .sign(new TextEncoder().encode(signingSecret));
}

//Формирует действительный набор claims.
function claims(): JWTPayload {
  const now = Math.floor(Date.now() / 1000);
  return { sub: userId, sid: sessionId, iat: now, exp: now + 900 };
}

describe("JwtAccessTokenService", () => {
  it("issues a JWT with user and session IDs and a 15-minute TTL", async () => {
    const result = await service.createAccessToken(userId, sessionId);
    const payload = decodeJwt(result.accessToken);
    expect(payload.sub).toBe(userId);
    expect(payload.sid).toBe(sessionId);
    expect(payload.exp! - payload.iat!).toBe(900);
    expect(result.accessTokenExpiresAt).toBe(new Date(payload.exp! * 1000).toISOString());
    await expect(service.verifyAccessToken(result.accessToken)).resolves.toEqual({
      userId, sessionId,
    });
  });

  it.each(["sub", "sid", "iat", "exp"])("rejects a token without %s", async (key) => {
    const payload = claims();
    delete payload[key];
    await expect(service.verifyAccessToken(await sign(payload)))
      .rejects.toMatchObject({ code: "INVALID_ACCESS_TOKEN" });
  });

  it.each([
    { sub: "invalid-user" },
    { sid: "invalid-session" },
    { sid: 42 },
    { sid: null },
    { sid: "" },
  ])("rejects malformed claims %j", async (patch) => {
    await expect(service.verifyAccessToken(await sign({ ...claims(), ...patch })))
      .rejects.toMatchObject({ code: "INVALID_ACCESS_TOKEN" });
  });

  it("rejects an expired token", async () => {
    const exp = Math.floor(Date.now() / 1000) - 1;
    await expect(service.verifyAccessToken(await sign({ ...claims(), exp, iat: exp - 900 })))
      .rejects.toMatchObject({ code: "INVALID_ACCESS_TOKEN" });
  });

  it("rejects an invalid signature", async () => {
    const token = await sign(claims(), "another-secret-for-negative-signature-test");
    await expect(service.verifyAccessToken(token))
      .rejects.toMatchObject({ code: "INVALID_ACCESS_TOKEN" });
  });

  it("rejects malformed input", async () => {
    await expect(service.verifyAccessToken("invalid-token"))
      .rejects.toMatchObject({ code: "INVALID_ACCESS_TOKEN" });
  });

  it("does not sign a JWT with an invalid user or session ID", async () => {
    await expect(service.createAccessToken("invalid", sessionId)).rejects.toThrow();
    await expect(service.createAccessToken(userId, "invalid")).rejects.toThrow();
  });

  it("rejects a secret shorter than 32 bytes", async () => {
    const insecure = new JwtAccessTokenService("short");
    await expect(insecure.createAccessToken(userId, sessionId)).rejects.toThrow();
    await expect(insecure.verifyAccessToken(await sign(claims()))).rejects.toThrow();
  });
});
