import { buildApp } from "./app.js";
import { env } from "./config/env.js";

const app = buildApp(
  {
    logger: true,
    trustProxy: env.trustedProxies.length > 0
      ? env.trustedProxies
      : false,
  },
  {
    enableDatabase: true,
  },
);

async function startServer() {
  try {
    await app.ready();

    // Проверяем конфигурацию сервиса защиты регистрации.
    app.diContainer.resolve("signupNetworkService");

    await app.listen({
      port: env.port,
      host: env.host,
    });
  } catch (error) {
    app.log.error(error);
    process.exit(1);
  }
}

void startServer();
