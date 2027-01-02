// Контракт репозитория пользовательских сессий.

export interface CreateSessionInput {
  sessionId: string;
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
  newSessionId: string;
  tokenHash: string;
  expiresAt: Date;
  now: Date;
}

//Параметры проверки активности пользовательской сессии.
export interface ActiveSessionInput {
  sessionId: string;
  userId: string;
  now: Date;
}

export interface SessionRepository {
  // Создаёт новую пользовательскую сессию.
  createSession(input: CreateSessionInput): Promise<string>;

  // Находит сессию по хешу Refresh Token.
  findByTokenHash(tokenHash: string): Promise<SessionRecord | null>;

  //Атомарно заменяет сессию либо отзывает цепочку при повторном Refresh.
  rotateSession(input: RotateSessionInput): Promise<string | null>;

  //Проверяет существование и активность сессии пользователя.
  isActiveSession(input: ActiveSessionInput): Promise<boolean>;

  //Отзывает активную цепочку только при подтверждённом повторном использовании.
  revokeReusedSessionByTokenHash(
    tokenHash: string,
    now: Date,
  ): Promise<void>;

  //Отзывает сессию по хешу Refresh Token.
  revokeSessionByTokenHash(
    tokenHash: string,
    now: Date,
  ): Promise<void>;
}