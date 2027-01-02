// Ошибки сценариев регистрации и аутентификации.

export type AuthErrorCode =
  | "INVALID_CREDENTIALS"
  | "INVALID_ACCESS_TOKEN"
  | "INVALID_REFRESH_TOKEN"
  | "INVALID_PASSWORD"
  | "INVALID_USERNAME"
  | "INVALID_DISPLAY_NAME"
  | "ACCOUNT_ALREADY_EXISTS"
  | "SIGNUP_NETWORK_LIMITED";

export class AuthError extends Error {
  // Создаёт прикладную ошибку авторизации с заданным кодом.
  constructor(
    message: string,
    public readonly code: AuthErrorCode,
  ) {
    super(message);
    this.name = "AuthError";
  }
}