// Контракт создания и проверки токенов доступа.

export interface AccessTokenService {
  createAccessToken(userId: string): Promise<{
    accessToken: string;
    accessTokenExpiresAt: string;
  }>;

  verifyAccessToken(accessToken: string): Promise<{
    userId: string;
  }>;
}