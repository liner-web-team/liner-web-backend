//Фабрика HTTP-клиента для официального SoundCloud API.

import axios from "axios";
import type { AxiosInstance } from "axios";

//Контракт функции получения токена SoundCloud.
type GetAccessToken = () => Promise<string>;

//Создаёт авторизованный HTTP-клиент SoundCloud.
export function createSoundCloudClient(
  getAccessToken: GetAccessToken,
): AxiosInstance {
  const client = axios.create({
    baseURL: "https://api.soundcloud.com",
    timeout: 10_000,
    maxRedirects: 0,
    headers: {
      Accept: "application/json",
    },
  });

  //Добавляет актуальный токен к каждому запросу.
  client.interceptors.request.use(async (config) => {
    const url = new URL(
      config.url ?? "",
      config.baseURL,
    );

    if (url.origin !== "https://api.soundcloud.com") {
      throw new Error("Invalid SoundCloud API origin");
    }

    const accessToken = await getAccessToken();

    if (!accessToken.trim()) {
      throw new Error("SoundCloud access token is required");
    }

    config.headers.set(
      "Authorization",
      `OAuth ${accessToken}`,
    );

    return config;
  });

  return client;
}