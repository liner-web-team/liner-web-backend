import { describe, expect, it } from "vitest";
import { createHmac } from "node:crypto";

import { CryptoSignupNetworkService } from "../../../src/infrastructure/security/crypto-signup-network.service.js";

const secret = "1a".repeat(32);
const service = new CryptoSignupNetworkService(secret);

describe("CryptoSignupNetworkService", () => {
  it("calculates the IPv4 /24 network hash", () => {
    const expected = createHmac("sha256", Buffer.from(secret, "hex"))
      .update("liner:signup:v1:network:ipv4/24:")
      .update(Buffer.from([192, 0, 2, 0]))
      .digest("hex");

    expect(service.hashNetwork("192.0.2.75")).toBe(expected);
  });

  it("returns the same hash within one IPv4 /24 network", () => {
    expect(service.hashNetwork("192.0.2.1"))
      .toBe(service.hashNetwork("192.0.2.254"));
  });

  it("returns different hashes for different IPv4 networks", () => {
    expect(service.hashNetwork("192.0.2.1"))
      .not.toBe(service.hashNetwork("192.0.3.1"));
  });

  it("returns the same hash within one IPv6 /56 network", () => {
    expect(service.hashNetwork("2001:db8:abcd:1200::1"))
      .toBe(service.hashNetwork("2001:db8:abcd:12ff::1"));
  });

  it("returns different hashes for different IPv6 networks", () => {
    expect(service.hashNetwork("2001:db8:abcd:12ff::1"))
      .not.toBe(service.hashNetwork("2001:db8:abcd:1300::1"));
  });

  it("normalizes equivalent IPv6 representations", () => {
    expect(service.hashIp("2001:db8::1"))
      .toBe(service.hashIp("2001:0db8:0:0:0:0:0:1"));
  });

  it("normalizes IPv4-mapped IPv6 addresses", () => {
    expect(service.hashIp("::ffff:192.0.2.7"))
      .toBe(service.hashIp("192.0.2.7"));

    expect(service.hashNetwork("::ffff:c000:207"))
      .toBe(service.hashNetwork("192.0.2.7"));
  });

  it("distinguishes individual addresses within one network", () => {
    expect(service.hashIp("192.0.2.1"))
      .not.toBe(service.hashIp("192.0.2.2"));
  });

  it("separates IP and network hashes", () => {
    expect(service.hashIp("192.0.2.0"))
      .not.toBe(service.hashNetwork("192.0.2.0"));
  });

  it("returns a 64-character hexadecimal hash", () => {
    expect(service.hashNetwork("192.0.2.1"))
      .toMatch(/^[a-f0-9]{64}$/);
  });

  it("produces different hashes with different secrets", () => {
    const anotherService = new CryptoSignupNetworkService(
      "2b".repeat(32),
    );

    expect(service.hashNetwork("192.0.2.1"))
      .not.toBe(anotherService.hashNetwork("192.0.2.1"));
  });

  it.each([
    "",
    "invalid-ip",
    "256.0.0.1",
    "192.000.2.1",
    "192.0.2.1/24",
    "192.0.2.1:8080",
    "192.0.2.1, 192.0.2.2",
    "fe80::1%eth0",
  ])("rejects invalid client IP %j", (ip) => {
    expect(() => service.hashIp(ip)).toThrow();
    expect(() => service.hashNetwork(ip)).toThrow();
  });

  it.each([
    "",
    "short",
    "a".repeat(63),
    "g".repeat(64),
  ])("rejects an invalid secret", (invalidSecret) => {
    expect(() =>
      new CryptoSignupNetworkService(invalidSecret),
    ).toThrow();
  });
});