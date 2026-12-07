/**
 * Прикладные контракты данных пользователя LINER.
 * Описывают публичное представление пользователя,
 * данные профиля и параметры его обновления.
 */

// Представление пользователя без внутренних
// учётных данных и пароля.
export interface PublicUser {
  id: string;
  email?: string;
  username?: string | null;
  displayName?: string | null;
  avatarUrl?: string | null;
  showActivity?: boolean;
  showHistory?: boolean;
}

// Расширенное представление профиля пользователя.
export interface UserProfile extends PublicUser {
  createdAt?: string;
  bannerUrl?: string | null;
  avatarAnimated?: boolean;
  bannerAnimated?: boolean;
  avatarFrame?: string | null;
  bio?: string | null;
}

// Входные данные сценария обновления профиля.
export interface UpdateProfileInput {
  username?: string;
  displayName?: string | null;
  avatarUrl?: string | null;
  showActivity?: boolean;
  showHistory?: boolean;
  bio?: string | null;
}