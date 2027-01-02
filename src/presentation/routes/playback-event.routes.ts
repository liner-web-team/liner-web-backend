import type {
  FastifyPluginAsync,
  FastifyRequest,
} from "fastify";

import type { RecordPlaybackEventRequest } from "../../application/dto/history.dto.js";
import type { PlaybackEventController } from "../controllers/playback-event.controller.js";
import type { RequireAuth } from "../middleware/require-auth.js";

// Зависимости маршрутов записи событий воспроизведения.
interface PlaybackEventRoutesOptions {
  requireAuth: RequireAuth;

  getPlaybackEventController: (
    request: FastifyRequest,
  ) => Pick<PlaybackEventController, "record">;
}

// Допустимый идентификатор музыкального трека LINER.
const TRACK_ID_PATTERN =
  "^(?:[A-Za-z0-9_-]{11}|sc:[1-9][0-9]{0,19})$";

// Максимальное значение PostgreSQL integer.
const MAX_INTEGER = 2_147_483_647;

// Схема валидации события воспроизведения.
const playbackEventBodySchema = {
  type: "object",
  additionalProperties: false,

  required: [
    "playbackSessionId",
    "listeningSessionId",
    "trackId",
    "playedDurationMs",
    "completionRate",
  ],

  properties: {
    playbackSessionId: {
      type: "string",
      minLength: 1,
    },

    listeningSessionId: {
      type: "string",
      minLength: 1,
    },

    trackId: {
      type: "string",
      pattern: TRACK_ID_PATTERN,
    },

    trackSnapshot: {
      type: "object",
      additionalProperties: false,

      required: ["id", "title", "artists"],

      properties: {
        id: {
          type: "string",
          pattern: TRACK_ID_PATTERN,
        },

        title: {
          type: "string",
          minLength: 1,
        },

        artists: {
          type: "array",
          minItems: 1,

          items: {
            type: "object",
            additionalProperties: false,

            required: ["name"],

            properties: {
              id: {
                type: "string",
              },

              name: {
                type: "string",
                minLength: 1,
              },
            },
          },
        },

        album: {
          type: "object",
          additionalProperties: false,

          required: ["id", "title"],

          properties: {
            id: {
              type: "string",
            },

            title: {
              type: "string",
            },
          },
        },

        durationMs: {
          type: "integer",
          minimum: 1,
          maximum: MAX_INTEGER,
        },

        cover: {
          type: "object",
          additionalProperties: false,

          required: ["url", "width", "height"],

          properties: {
            url: {
              type: "string",
            },

            width: {
              type: "number",
            },

            height: {
              type: "number",
            },

            fallbackUrl: {
              type: "string",
            },
          },
        },

        explicit: {
          type: "boolean",
        },
      },
    },

    playedDurationMs: {
      type: "integer",
      minimum: 0,
      maximum: MAX_INTEGER,
    },

    trackDurationMs: {
      type: "integer",
      minimum: 1,
      maximum: MAX_INTEGER,
    },

    completionRate: {
      type: "number",
      minimum: 0,
      maximum: 1,
    },

    completed: {
      type: "boolean",
    },

    skipped: {
      type: "boolean",
    },

    loopCount: {
      type: "integer",
      minimum: 0,
      maximum: MAX_INTEGER,
    },

    hasSeekBackward: {
      type: "boolean",
    },

    context: {
      type: "object",
      additionalProperties: false,

      required: ["type"],

      properties: {
        type: {
          type: "string",
          minLength: 1,
        },

        id: {
          type: "string",
          minLength: 1,
        },
      },
    },
  },
} as const;

// Регистрирует защищённый маршрут записи событий воспроизведения.
export const playbackEventRoutes: FastifyPluginAsync<
  PlaybackEventRoutesOptions
> = async (app, options) => {
  app.post<{ Body: RecordPlaybackEventRequest }>(
    "/events",
    {
      preHandler: options.requireAuth,

      schema: {
        body: playbackEventBodySchema,
      },
    },

    // Передаёт событие контроллеру и подтверждает его обработку.
    async (request, reply) => {
      const controller =
        options.getPlaybackEventController(request);

      await controller.record(request);

      return reply.code(204).send();
    },
  );
};