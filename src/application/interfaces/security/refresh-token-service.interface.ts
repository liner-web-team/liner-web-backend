// Контракт генерации и хеширования refresh-токенов.

export interface RefreshTokenService {
  generate(): string;

  hash(refreshToken: string): string;
}