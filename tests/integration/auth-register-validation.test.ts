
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

describe("POST /auth/register validation", () => {
  it("rejects password shorter than 8 characters", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/auth/register",
      headers: { origin: "http://localhost:5173" },
      payload: {
        email: "test@example.com",
        password: "1234567",
        username: "testuser",
        displayName: "Test User",
      },
    });

    expect(response.statusCode).toBe(400);
  });

  it("rejects registration without username", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/auth/register",
      headers: { origin: "http://localhost:5173" },
      payload: {
        email: "test@example.com",
        password: "12345678",
        displayName: "Test User",
      },
    });

    expect(response.statusCode).toBe(400);
  });

  it("rejects password longer than 256 characters", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/auth/register",
      headers: { origin: "http://localhost:5173" },
      payload: {
        email: "test@example.com",
        password: "a".repeat(257),
        username: "testuser",
        displayName: "Test User",
      },
    });

    expect(response.statusCode).toBe(400);
  });
});
