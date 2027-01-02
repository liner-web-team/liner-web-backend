import { Writable } from "node:stream";
//Проверяет серверную валидацию и нормализацию данных регистрации.

import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import { asValue } from "awilix";

import { buildApp } from "../../src/app.js";
import { createAuthService } from "../../src/infrastructure/services/auth.service.js";
import { AccountAlreadyExistsError } from "../../src/application/errors/account-already-exists.error.js";
import { AuthError } from "../../src/application/errors/auth.error.js";

import type { AuthRepository } from "../../src/application/interfaces/repositories/auth-repository.interface.js";
import type { PasswordHasher } from "../../src/application/interfaces/security/password-hasher.interface.js";

vi.mock("../../src/config/env.js", async (importOriginal) => {
  const original = await importOriginal<
    typeof import("../../src/config/env.js")
  >();

  return {
    env: {
      ...original.env,
      signupNetworkSecret: "1a".repeat(32),
      corsOrigins: ["http://localhost:5173"],
      authRateLimitStore: "memory",
    },
  };
});

const userId = "test-user";

const validInput = {
  email: "test@example.com",
  password: "TestPassword123!",
  username: "testuser",
  displayName: "Test User",
};

const createAccount = vi.fn<AuthRepository["createAccount"]>();
const hash = vi.fn<PasswordHasher["hash"]>();

const service = createAuthService(
  {
    findByEmail: vi.fn(),
    createAccount,
  },
  {
    createSession: vi.fn(),
    findByTokenHash: vi.fn(),
    rotateSession: vi.fn(),
    isActiveSession: vi.fn(),
    revokeReusedSessionByTokenHash: vi.fn(),
    revokeSessionByTokenHash: vi.fn(),
  },
  {
    hash,
    verify: vi.fn(),
  },
  {
    createAccessToken: vi.fn(),
    verifyAccessToken: vi.fn(),
  },
  {
    generate: vi.fn(),
    hash: vi.fn(),
  },
  () => ({ hashIp: vi.fn(), hashNetwork: () => "ab".repeat(32) }),
);

const app = buildApp();

beforeAll(async () => {
  await app.ready();

  app.diContainer.register({
    authService: asValue(service),
  });
});

beforeEach(() => {
  createAccount.mockReset().mockResolvedValue(userId);
  hash.mockReset().mockResolvedValue("password-hash");
});

afterAll(async () => {
  await app.close();
});

//Отправляет запрос регистрации через HTTP-маршрут.
let testNetwork = 1;

function register(payload: Record<string, unknown>) {
  return app.inject({
    method: "POST",
    url: "/auth/register",
    remoteAddress: `2001:db8:${(testNetwork++).toString(16)}::1`,
    headers: {
      origin: "http://localhost:5173",
    },
    payload,
  });
}

describe("POST /auth/register validation", () => {
  it.each([
    "1234567",
    "a".repeat(257),
  ])("rejects invalid password length", async (password) => {
    const response = await register({
      ...validInput,
      password,
    });

    expect(response.statusCode).toBe(400);
    expect(hash).not.toHaveBeenCalled();
    expect(createAccount).not.toHaveBeenCalled();
  });

  it("rejects registration without username", async () => {
    const response = await register({
      email: validInput.email,
      password: validInput.password,
      displayName: validInput.displayName,
    });

    expect(response.statusCode).toBe(400);
    expect(hash).not.toHaveBeenCalled();
    expect(createAccount).not.toHaveBeenCalled();
  });

  it("rejects invalid email", async () => {
    const response = await register({
      ...validInput,
      email: "invalid-email",
    });

    expect(response.statusCode).toBe(400);
    expect(hash).not.toHaveBeenCalled();
    expect(createAccount).not.toHaveBeenCalled();
  });

  it.each([
    "ab",
    "a".repeat(31),
    "alex-123",
    "alex 123",
    "Алексей",
    "   ",
  ])("rejects invalid username: %j", async (username) => {
    const response = await register({
      ...validInput,
      username,
    });

    expect(response.statusCode).toBe(400);
    expect(response.json()).toMatchObject({
      code: "INVALID_USERNAME",
    });

    expect(hash).not.toHaveBeenCalled();
    expect(createAccount).not.toHaveBeenCalled();
  });

  it("rejects whitespace-only display name", async () => {
    const response = await register({
      ...validInput,
      displayName: "   ",
    });

    expect(response.statusCode).toBe(400);
    expect(response.json()).toMatchObject({
      code: "INVALID_DISPLAY_NAME",
    });

    expect(hash).not.toHaveBeenCalled();
    expect(createAccount).not.toHaveBeenCalled();
  });

  it.each([
    "abc",
    "a".repeat(30),
    "alex_123",
  ])("accepts valid username: %s", async (username) => {
    const response = await register({
      ...validInput,
      username,
    });

    expect(response.statusCode).toBe(201);
    expect(response.json()).toEqual({ userId });

    expect(createAccount).toHaveBeenCalledExactlyOnceWith({
      email: validInput.email,
      username,
      displayName: validInput.displayName,
      passwordHash: "password-hash",
      signupNetwork: "ab".repeat(32),
    });
  });

  it("normalizes username and display name", async () => {
    const response = await register({
      ...validInput,
      username: "  Alex_123  ",
      displayName: "  Alex Musiienko  ",
    });

    expect(response.statusCode).toBe(201);

    expect(createAccount).toHaveBeenCalledExactlyOnceWith({
      email: validInput.email,
      username: "alex_123",
      displayName: "Alex Musiienko",
      passwordHash: "password-hash",
      signupNetwork: "ab".repeat(32),
    });
  });

  it("preserves the original password", async () => {
    const password = "  TestPassword123!  ";

    const response = await register({
      ...validInput,
      password,
    });

    expect(response.statusCode).toBe(201);
    expect(hash).toHaveBeenCalledExactlyOnceWith(password);
  });

  it("returns 409 when an account already exists", async () => {
    createAccount.mockRejectedValue(
      new AccountAlreadyExistsError(),
    );

    const response = await register(validInput);

    expect(response.statusCode).toBe(409);
    expect(response.json()).toMatchObject({
      code: "ACCOUNT_ALREADY_EXISTS",
    });
  });

  it.each([
    { password: 12345678 },
    { username: 12345 },
    { displayName: 42 },
    { email: ["test@example.com"] },
    { username: ["testuser"] },
    { displayName: null },
  ])("rejects non-string registration data: %j", async (overrides) => {
    const response = await register({
      ...validInput,
      ...overrides,
    });

    expect(response.statusCode).toBe(400);
    expect(response.json()).toMatchObject({
      code: "INVALID_REGISTRATION_DATA",
    });

    expect(hash).not.toHaveBeenCalled();
    expect(createAccount).not.toHaveBeenCalled();
  });
});

it("returns 429 when the signup network is limited", async () => {
  createAccount.mockRejectedValue(
    new AuthError(
      "Registration is currently unavailable for this network",
      "SIGNUP_NETWORK_LIMITED",
    ),
  );

  const response = await register(validInput);

  expect(response.statusCode).toBe(429);
  expect(response.json()).toMatchObject({
    code: "SIGNUP_NETWORK_LIMITED",
  });
});


describe("Registration log safety", () => {
  it("does not expose credentials in logs when account creation fails", async () => {
    const password = "RegistrationPrivatePassword123!";
    const passwordHash = "private-registration-password-hash";
    const logLines: string[] = [];

    const stream = new Writable({
      write(chunk, _encoding, callback) {
        logLines.push(chunk.toString());
        callback();
      },
    });

    hash.mockResolvedValue(passwordHash);

    createAccount.mockRejectedValue(
      new Error(`Database failure: ${passwordHash}`),
    );

    const loggingApp = buildApp({
      logger: {
        level: "info",
        stream,
      },
    });

    try {
      await loggingApp.ready();

      loggingApp.diContainer.register({
        authService: asValue(service),
      });

      const response = await loggingApp.inject({
        method: "POST",
        url: "/auth/register",
        headers: {
          origin: "http://localhost:5173",
        },
        payload: {
          ...validInput,
          password,
        },
      });

      expect(response.statusCode).toBe(500);
      expect(hash).toHaveBeenCalledExactlyOnceWith(password);
      expect(createAccount).toHaveBeenCalledTimes(1);

      const logs = logLines.join("");

      expect(logs).toContain("Unhandled server error");
      expect(logs).not.toContain(password);
      expect(logs).not.toContain(passwordHash);

      expect(response.body).not.toContain(password);
      expect(response.body).not.toContain(passwordHash);
    } finally {
      await loggingApp.close();
    }
  });
});
