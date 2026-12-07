// ошибки сценариев регистрации и аутентификации.

export type AuthErrorCode =
  | "INVALID_CREDENTIALS"
  | "INVALID_ACCESS_TOKEN"
  | "INVALID_PASSWORD"
  | "ACCOUNT_ALREADY_EXISTS";

export class AuthError extends Error {
  constructor(
    message: string,
    public readonly code: AuthErrorCode,
  ) {
    super(message);
    this.name = "AuthError";
  }
}