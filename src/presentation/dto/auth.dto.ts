/**
 * HTTP-контракты аутентификации LINER.
 * Определяют структуру данных, возвращаемых
 * клиентскому приложению.
 */

import type { AuthUser } from "../../application/dto/auth.dto.js";

// HTTP-ответ успешной аутентификации.
export interface SessionResponse {
  accessToken: string;
  accessTokenExpiresAt: string;
  user: AuthUser;
}