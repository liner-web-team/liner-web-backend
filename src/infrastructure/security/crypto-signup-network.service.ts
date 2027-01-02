//Инфраструктурная реализация сетевой идентификации регистрации.

import { createHmac } from "node:crypto";
import { isIP } from "node:net";
import ipaddr from "ipaddr.js";

import type { SignupNetworkService } from "../../application/interfaces/security/signup-network-service.interface.js";

export class CryptoSignupNetworkService implements SignupNetworkService {
  private readonly secret: Buffer;

  constructor(secretHex: string) {
    if (!/^[0-9a-f]{64}$/i.test(secretHex)) {
      throw new Error(
        "Signup network secret must be a 32-byte hexadecimal key",
      );
    }

    this.secret = Buffer.from(secretHex, "hex");
  }

  //Проверяет и нормализует IP-адрес.
  private parseIp(ip: string) {
    if (isIP(ip) === 0 || ip.includes("%")) {
      throw new Error("Invalid client IP address");
    }

    return ipaddr.process(ip);
  }

  //Вычисляет HMAC с разделением назначений идентификаторов.
  private hash(scope: string, bytes: Buffer): string {
    return createHmac("sha256", this.secret)
      .update(`liner:signup:v1:${scope}:`)
      .update(bytes)
      .digest("hex");
  }

  //Хеширует полный IP-адрес.
  hashIp(ip: string): string {
    const address = this.parseIp(ip);

    return this.hash(
      `ip:${address.kind()}`,
      Buffer.from(address.toByteArray()),
    );
  }

  //Хеширует сетевой префикс IPv4 /24 или IPv6 /56.
  hashNetwork(ip: string): string {
    const address = this.parseIp(ip);
    const family = address.kind();

    const prefixLength = family === "ipv4" ? 24 : 56;
    const bytes = Buffer.from(address.toByteArray());

    bytes.fill(0, prefixLength / 8);

    return this.hash(
      `network:${family}/${prefixLength}`,
      bytes,
    );
  }
}