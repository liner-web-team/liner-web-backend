# LINER Web Backend

Серверная часть веб-приложения **LINER** — музыкального сервиса, разрабатываемого в рамках командного дипломного проекта.

Web Backend предоставляет собственный HTTP API для React Frontend, управляет Web-авторизацией и сессиями, интегрируется с Catalog API и Lyrics API и определяет источник воспроизведения музыки. Центральный Main Liner API не является подтверждённой рабочей зависимостью Web Backend.

## Технологический стек

- Node.js 24.x, TypeScript 5.9, Fastify 5, pnpm 12.x.
- Awilix — внедрение зависимостей и управление их жизненными циклами.
- PostgreSQL (Neon для Web dev), Drizzle ORM и postgres — работа с данными.
- Axios — HTTP-клиенты Catalog API и Lyrics API.
- jose, Argon2, Fastify Cookie и Fastify CORS — авторизация, пароли, cookies и политика CORS.
- Vitest, ESLint, Prettier — тестирование и качество кода.

## Архитектура

Используется согласованный в команде вариант Clean Architecture. Domain содержит независимые предметные модели; Application — прикладные контракты, DTO и ошибки. Реализации сервисов находятся в Infrastructure, HTTP-адаптеры — в Presentation. Composition Root связывает реализации с контрактами через Awilix.

```text
src/
├── domain/
│   ├── entities/        # Предметные сущности
│   └── models/          # Предметные модели
├── application/
│   ├── dto/             # Прикладные контракты данных
│   ├── errors/          # Прикладные ошибки
│   └── interfaces/      # Контракты сервисов, репозиториев,
│                        # интеграций и безопасности
├── infrastructure/
│   ├── database/        # PostgreSQL, Drizzle и схемы
│   ├── integrations/    # Catalog, Lyrics, Playback providers
│   ├── mappers/         # Преобразование внешних данных
│   ├── repositories/    # Реализации репозиториев
│   ├── security/        # JWT, пароли, refresh-токены
│   └── services/        # Реализации прикладных сервисов
├── presentation/
│   ├── controllers/     # HTTP-контроллеры
│   ├── dto/             # HTTP-контракты
│   ├── errors/          # Преобразование ошибок в HTTP-ответы
│   ├── middleware/      # Проверка access JWT
│   ├── plugins/         # CORS
│   └── routes/          # HTTP-маршруты и валидация
├── composition/         # DI-контейнер, регистрации, подключение БД
├── config/              # Переменные окружения
├── app.ts               # Сборка Fastify-приложения
└── server.ts            # Запуск HTTP-сервера

tests/
├── architecture/        # Проверка архитектурных зависимостей
├── integration/         # HTTP, DI и интеграционные сценарии
└── unit/                # Модульные тесты

docs/architecture/       # Документация архитектуры
```

Domain не зависит от внешних слоёв. Application опирается на Domain; Infrastructure и Presentation используют прикладные контракты. Composition Root собирает приложение. Контейнер создаётся отдельно для каждого приложения; HTTP-контроллеры и прикладные сервисы регистрируются как Scoped, поставщики воспроизведения — как Singleton.

Подробнее: [матрица ответственности компонентов](docs/architecture/service-responsibilities.md).

## Требования и локальная установка

- Node.js 24.x.
- pnpm 12.18.0 (версия указана в package.json).
- Доступ к согласованной Web dev базе PostgreSQL и, для соответствующих маршрутов, к Catalog API и Lyrics API.

```powershell
git clone https://github.com/liner-web-team/liner-web-backend.git
cd liner-web-backend
pnpm install --frozen-lockfile
Copy-Item .env.example .env
```

Заполните локальный `.env` согласованными параметрами. Не коммитьте секреты и реальные строки подключения.

| Переменная | Назначение |
|---|---|
| `HOST` | Адрес прослушивания HTTP-сервера (локально 127.0.0.1) |
| `PORT` | Порт HTTP-сервера (локально 3000) |
| `CORS_ORIGIN` | Разрешённые browser origins через запятую |
| `DATABASE_URL` | Строка подключения PostgreSQL |
| `JWT_SECRET` | Секрет HS256, не менее 32 байт UTF-8 |
| `LINER_CATALOG_API_BASE_URL` | Базовый адрес Catalog API |
| `LINER_CATALOG_API_KEY` | Партнёрский ключ Catalog API |
| `LINER_LYRICS_API_BASE_URL` | Базовый адрес Lyrics API |
| `LINER_LYRICS_API_KEY` | Партнёрский ключ Lyrics API |
| `AUTH_RATE_LIMIT_STORE` | Хранилище счётчиков: `memory` или `redis`. В production обязателен Redis |
| `REDIS_URL` | Строка подключения Redis. Обязательна при выборе Redis |
| `TRUSTED_PROXIES` | Разрешённые IP-адреса и CIDR-подсети доверенных прокси через запятую |
| `REDIS_MODE` | Режим подключения: `standalone` или `cluster`. По умолчанию `standalone` |
SoundCloud Widget не требует дополнительных секретов SoundCloud в Web Backend. Схемы Drizzle соответствуют согласованным таблицам `account.users`, `account.profiles`, `account.sessions`; изменение общей схемы БД согласовывается с ответственными за неё участниками команды.

## Сборка и запуск

```powershell
pnpm typecheck
pnpm build
pnpm start
```

`pnpm start` загружает `.env` и запускает `dist/server.js`. При стандартной локальной конфигурации адрес сервера — `http://127.0.0.1:3000`.

```powershell
curl.exe -i http://127.0.0.1:3000/health
```

Ожидается HTTP 200 и `{"status":"ok"}`. Health Check подтверждает ответ приложения, но не гарантирует доступность всех внешних сервисов или БД.

## HTTP API

| Метод и маршрут | Авторизация | Назначение |
|---|---|---|
| GET `/health` | Нет | Проверка работоспособности HTTP-сервера |
| POST `/auth/register` | Нет | Регистрация Web-пользователя |
| POST `/auth/login` | Нет | Вход, выдача access JWT и refresh cookie |
| GET `/auth/me` | Bearer JWT | Получение текущего пользователя |
| GET `/catalog/search` | Bearer JWT | Поиск по `q`, опционально `type` |
| GET `/lyrics/tracks/:id/resolve` | Bearer JWT | Получение текста песни |
| GET `/playback/tracks/:id/resolve` | Bearer JWT | Определение источника воспроизведения |
| GET `/v1/me/history` | Bearer JWT | Получение персональной истории прослушивания с курсорной пагинацией |

Для защищённых маршрутов передаётся `Authorization: Bearer <accessToken>`. Категории поиска: `all`, `track`, `artist`, `album`, `playlist`. Lyrics принимает опциональные `title`, `artist`, `durationMs`. Партнёрские ключи остаются на сервере; Backend передаёт доверенный `x-liner-user-id`, полученный из проверенного JWT.

## Защита авторизации (SCRUM-137)
### Подключение Redis

Поддерживаются следующие конфигурации:

- Memory — локальное хранилище счётчиков.
- Standalone — подключение к обычному Redis.
- Cluster — подключение к Redis Cluster, включая TLS.

Для AWS ElastiCache Serverless используется:

AUTH_RATE_LIMIT_STORE=redis
REDIS_MODE=cluster
REDIS_URL=rediss://<endpoint>:6379

REDIS_URL передаётся через AWS Secrets Manager.
Пароли и реальные адреса не сохраняются в репозитории.

В production для Redis Cluster обязательны TLS
и проверка серверных сертификатов.

Автоматический переход на незашифрованное подключение
или локальное хранилище запрещён.
Маршрут POST `/auth/login` защищён двумя независимыми
ограничениями количества запросов.

| Ограничение | Максимум | Интервал |
|---|---:|---|
| По IP-адресу | 20 | 1 минута |
| По нормализованному email | 10 | 5 минут |

Лимиты предварительные и учитывают как успешные,
так и неуспешные попытки входа.

При превышении лимита сервер возвращает HTTP 429,
код RATE_LIMITED и заголовок Retry-After.

Email не сохраняется в счётчиках открытым текстом.

В локальном окружении допускается хранилище в памяти.
В production используется Redis с общими счётчиками
для всех экземпляров Web Backend.

При недоступности Redis автоматическое переключение
на локальное хранилище запрещено.

Доверенные прокси настраиваются через TRUSTED_PROXIES.
При пустом значении заголовки X-Forwarded-For
не используются для определения клиентского IP.

Перед production-деплоем необходимо согласовать
конфигурацию Redis, доверенные прокси и сетевые
ограничения доступа к Web Backend с DevOps.

При неверных учётных данных возвращается одинаковая
ошибка INVALID_CREDENTIALS. Для отсутствующего аккаунта
также выполняется криптографическая операция Argon2,
что уменьшает различие во времени обработки запросов.


## Playback (SCRUM-122)

Маршрут Playback использует `PlaybackController`, `PlaybackService` и контракт `PlaybackProvider`. SoundCloud Provider формирует URL официального встроенного плеера по ID вида `sc:2080701555`.

Пример успешного ответа:

```json
{
  "trackId": "sc:2080701555",
  "playback": {
    "type": "embed",
    "source": "soundcloud",
    "url": "https://w.soundcloud.com/player/?url=https%3A%2F%2Fapi.soundcloud.com%2Ftracks%2F2080701555&auto_play=false"
  }
}
```

Backend не передаёт и не проксирует аудиобайты SoundCloud. HTTP 200 подтверждает получение ссылки на виджет, а не доступность или успешное воспроизведение трека. На Frontend предстоит подключить видимый SoundCloud Widget и управлять им через Widget API, включая обработку недоступности трека и ограничений браузера.

Контракт `AudioPlayback` сохранён для будущих прямых потоков. Провайдеры YouTube и R2 пока не зарегистрированы. Для их подключения требуется отдельная реализация и проверка источника.

## История прослушивания (SCRUM-373)

GET `/v1/me/history` возвращает сохранённую историю
прослушивания авторизованного пользователя.

Параметры запроса:

- `limit` — от 1 до 100, по умолчанию 30.
- `cursor` — курсор следующей страницы.

Ответ содержит массив `items` и `nextCursor`.
Если следующая страница отсутствует, `nextCursor` равен null.

История сортируется по `created_at DESC, id DESC`.
Идентификатор пользователя определяется из проверенного JWT.

Метаданные треков получаются из сохранённых trackSnapshot
без дополнительных запросов к Catalog API.

Используется существующая таблица listening.history.
Изменение структуры общей базы данных не требуется.

Интеграционный тест с PostgreSQL включается отдельно
через RUN_POSTGRES_HISTORY_TEST=1 и TEST_HISTORY_DATABASE_URL.
Для тестирования используется изолированная локальная база,
а не общая база команды.
### Дедупликация событий воспроизведения (SCRUM-372)

Идемпотентность обеспечивается существующим уникальным
индексом history_playback_session_unique по playback_session_id.

Повторная отправка одного события не создаёт новую запись
и не изменяет ранее сохранённое событие.

Использование идентификатора события другого пользователя
возвращает HTTP 409.

Новое прослушивание с новым playbackSessionId сохраняется
как отдельная запись.

Конкурентное сохранение проверяется интеграционными тестами
через два независимых подключения к PostgreSQL.

## Проверки разработчика
Интеграционный тест распределённого Rate Limiting
включается через RUN_REDIS_AUTH_TEST=1.

| Конфигурация | TEST_REDIS_MODE | TEST_REDIS_TLS | Порт |
|---|---|---|---|
| Standalone | standalone | 0 | 16380 |
| Cluster | cluster | 0 | 16381 |
| Cluster с TLS | cluster | 1 | 16381 |

Для локальной проверки TLS используется тестовый CA,
передаваемый через NODE_EXTRA_CA_CERTS.

Обычный запуск тестов не требует Redis.

```powershell
pnpm typecheck
pnpm exec tsc --noEmit -p tests/tsconfig.json
pnpm lint
pnpm test
pnpm build
```

Обычные тесты не требуют реального подключения ко всем внешним сервисам. Тест Auth с Neon по умолчанию пропущен и включается отдельно через `RUN_NEON_AUTH_TEST=1` при наличии необходимых переменных окружения. Его следует запускать только на согласованной тестовой БД, поскольку он создаёт и удаляет тестовые записи.

## Текущее состояние

Реализованы серверная регистрация и вход, создание Web-сессий,
проверка JWT, обновление access token, logout и отзыв сессий,
получение текущего пользователя, поиск каталога, получение Lyrics,
определение SoundCloud Widget URL, запись событий воспроизведения,
получение персональной истории прослушивания с курсорной пагинацией,
DI и автоматизированные тесты.

Пользовательская библиотека, плейлисты, интеграция истории
прослушивания с Web Frontend, расширение источников Playback
и полноценный Web-плеер остаются отдельными задачами.

## Правила работы с Git

- `main` — стабильная ветка; `develop` — основная ветка разработки.
- `feature/*` — отдельные задачи; изменения в `develop` вносятся через Pull Request.
- Сообщения коммитов оформляются в стиле Conventional Commits.
