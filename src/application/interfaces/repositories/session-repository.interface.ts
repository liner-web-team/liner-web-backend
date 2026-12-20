// Контракт репозитория пользовательских сессий.

export interface CreateSessionInput {
  userId: string;
  tokenHash: string;
  expiresAt: Date;
}

export interface SessionRecord {
  id: string;
  userId: string;
  tokenHash: string;
  createdAt: Date;
  expiresAt: Date;
  revokedAt: Date | null;
  replacedById: string | null;
  userAgent: string | null;
  signedInAt: Date | null;
}

export interface RotateSessionInput {
  sessionId: string;
  tokenHash: string;
  expiresAt: Date;
  now: Date;
}

export interface SessionRepository {
  // Создаёт новую пользовательскую сессию.
  createSession(input: CreateSessionInput): Promise<string>;

  // Находит сессию по хешу Refresh Token.
  findByTokenHash(tokenHash: string): Promise<SessionRecord | null>;

  // Атомарно заменяет действующую сессию новой.
  rotateSession(input: RotateSessionInput): Promise<string | null>;
}