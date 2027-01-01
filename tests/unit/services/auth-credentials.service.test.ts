//Проверяет безопасность обработки учётных данных.

import { beforeAll, describe, expect, it, vi } from "vitest";

import { createAuthService } from "../../../src/infrastructure/services/auth.service.js";
import { Argon2PasswordHasher } from "../../../src/infrastructure/security/argon2-password-hasher.js";
import type { AuthRepository } from "../../../src/application/interfaces/repositories/auth-repository.interface.js";

const userId = "test-user";
const email = "user@example.com";
const validPassword = "ValidPassword123!";

let passwordHash: string;

beforeAll(async () => {
  passwordHash = await new Argon2PasswordHasher().hash(validPassword);
});

//Создаёт сервис с изолированными зависимостями.
function setup() {
  const repository = {
    findByEmail: vi.fn<AuthRepository["findByEmail"]>(),
    createAccount: vi.fn(),
  };

  const sessions = {
    createSession: vi.fn(),
    findByTokenHash: vi.fn(),
    rotateSession: vi.fn(),
    isActiveSession: vi.fn(),
    revokeReusedSessionByTokenHash: vi.fn(),
    revokeSessionByTokenHash: vi.fn(),
  };

  const access = {
    createAccessToken: vi.fn(),
    verifyAccessToken: vi.fn(),
  };

  const refresh = {
    generate: vi.fn(),
    hash: vi.fn(),
  };

  const hasher = new Argon2PasswordHasher();

  const hashSpy = vi.spyOn(hasher, "hash");
  const verifySpy = vi.spyOn(hasher, "verify");

  const service = createAuthService(
    repository,
    sessions,
    hasher,
    access,
    refresh,
    () => ({ hashIp: vi.fn(), hashNetwork: () => "ab".repeat(32) }),
  );

  return {
    service,
    repository,
    sessions,
    access,
    refresh,
    hashSpy,
    verifySpy,
  };
}

describe("AuthService credential security", () => {
  it.each([
    "unknown account",
    "missing password",
    "invalid password",
  ] as const)(
    "rejects credentials safely: %s",
    async (scenario) => {
      const {
        service,
        repository,
        sessions,
        access,
        refresh,
        hashSpy,
        verifySpy,
      } = setup();

      const password = "WrongPassword123!";

      repository.findByEmail.mockResolvedValue(
        scenario === "unknown account"
          ? null
          : {
              id: userId,
              passwordHash:
                scenario === "missing password"
                  ? null
                  : passwordHash,
            },
      );

      await expect(
        service.login({ email, password }),
      ).rejects.toMatchObject({
        code: "INVALID_CREDENTIALS",
        message: "Invalid email or password",
      });

      expect(verifySpy).toHaveBeenCalledExactlyOnceWith(
        scenario === "invalid password" ? passwordHash : null,
        password,
      );

      if (scenario !== "invalid password") {
        expect(hashSpy).toHaveBeenCalledExactlyOnceWith(password);
      }

      expect(sessions.createSession).not.toHaveBeenCalled();
      expect(access.createAccessToken).not.toHaveBeenCalled();
      expect(refresh.generate).not.toHaveBeenCalled();
    },
  );

  it("accepts valid credentials", async () => {
    const { service, repository } = setup();

    repository.findByEmail.mockResolvedValue({
      id: userId,
      passwordHash,
    });

    await expect(
      service.validateCredentials({
        email,
        password: validPassword,
      }),
    ).resolves.toEqual({ userId });
  });
});