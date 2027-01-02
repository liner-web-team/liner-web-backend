
import { afterAll, describe, expect, it, vi } from "vitest";
import { buildApp } from "../../src/app.js";

vi.mock("../../src/config/env.js", async (importOriginal) => {
  const original = await importOriginal<typeof import("../../src/config/env.js")>();
  return { env: { ...original.env, corsOrigins: ["http://localhost:5173"] } };
});

const app = buildApp();

afterAll(async () => {
  await app.close();
});

describe("POST /auth/login validation", () => {
  it("rejects invalid email", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/auth/login",
      headers: { origin: "http://localhost:5173" },
      payload: {
        email: "invalid-email",
        password: "TestPassword123!",
      },
    });

    expect(response.statusCode).toBe(400);
  });

  it("rejects missing password", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/auth/login",
      headers: { origin: "http://localhost:5173" },
      payload: {
        email: "user@example.com",
      },
    });

    expect(response.statusCode).toBe(400);
  });
});
