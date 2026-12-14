//Тестирование регистрации компонентов воспроизведения SoundCloud.

import {
    afterEach,
    beforeEach,
    describe,
    expect,
    it,
    vi,
} from "vitest";

import { asFunction, asValue } from "awilix";

import type { InternalAxiosRequestConfig } from "axios";

import {
    createDependencyContainer,
    type DependencyContainer,
} from "../../../src/composition/container.js";

import { registerDependencies } from "../../../src/composition/registrations.js";

import {
    PlaybackUnavailableError,
    PlaybackUnsupportedError,
} from "../../../src/application/errors/playback.error.js";

//Управляемая конфигурация для тестирования режимов.
const settings = vi.hoisted(() => ({
    mode: "embed" as "direct" | "embed" | "disabled",
}));

//Подменяет настройки SoundCloud без изменения файла .env.
vi.mock(
    "../../../src/config/env.js",
    async (importOriginal) => {
        const original = await importOriginal<
            typeof import("../../../src/config/env.js")
        >();

        return {
            env: {
                ...original.env,

                get soundCloudPlaybackMode() {
                    return settings.mode;
                },

                soundCloudClientId: "",
                soundCloudClientSecret: "",
            },
        };
    },
);

//Тестовые параметры воспроизведения.
const input = {
    trackId: "sc:2080701555",
    userId: "test-user",
};

const urn = "soundcloud:tracks:2080701555";

const trackPath = `/tracks/${encodeURIComponent(urn)}`;

const streamUrl =
    "https://audio.example.com/playlist.m3u8";

describe("SoundCloud playback registration", () => {
    let container: DependencyContainer;

    beforeEach(() => {
        settings.mode = "embed";

        container = createDependencyContainer();

        registerDependencies(container);
    });

    afterEach(async () => {
        await container.dispose();
        vi.restoreAllMocks();
    });

    it("registers embed playback without resolving direct dependencies", async () => {
        settings.mode = "embed";

        const createResolver = vi.fn(() => {
            throw new Error("Resolver must not be created");
        });

        container.register({
            soundCloudStreamResolver:
                asFunction(createResolver).singleton(),
        });

        const playbackService =
            container.resolve("playbackService");

        const result = await playbackService.resolve(input);

        expect(result).toEqual({
            trackId: input.trackId,
            playback: {
                type: "embed",
                source: "soundcloud",
                url: expect.any(String),
            },
        });

        expect(createResolver).not.toHaveBeenCalled();
    });

    it("excludes SoundCloud providers in disabled mode", async () => {
        settings.mode = "disabled";

        const createResolver = vi.fn(() => {
            throw new Error("Resolver must not be created");
        });

        container.register({
            soundCloudStreamResolver:
                asFunction(createResolver).singleton(),
        });

        const providers =
            container.resolve("playbackProviders");

        expect(providers).toEqual([]);

        const playbackService =
            container.resolve("playbackService");

        await expect(
            playbackService.resolve(input),
        ).rejects.toBeInstanceOf(
            PlaybackUnsupportedError,
        );

        expect(createResolver).not.toHaveBeenCalled();
    });

    it("resolves direct audio through registered dependencies", async () => {
        settings.mode = "direct";

        //Подменяет получение OAuth-токена.
        const getAccessToken = vi.fn().mockResolvedValue(
            "test-access-token",
        );

        container.register({
            soundCloudTokenProvider: asValue(getAccessToken),
        });

        const client =
            container.resolve("soundCloudClient");

        //Подменяет сетевые ответы SoundCloud API.
        const adapter = vi.fn(
            async (config: InternalAxiosRequestConfig) => {
                if (config.url === trackPath) {
                    return {
                        data: {
                            urn,
                            access: "playable",
                            permalink_url:
                                "https://soundcloud.com/test/track",
                        },
                        status: 200,
                        statusText: "OK",
                        headers: {},
                        config,
                    };
                }

                if (config.url === `${trackPath}/streams`) {
                    return {
                        data: {
                            hls_aac_160_url: streamUrl,
                        },
                        status: 200,
                        statusText: "OK",
                        headers: {},
                        config,
                    };
                }

                throw new Error("Unexpected SoundCloud request");
            },
        );

        client.defaults.adapter = adapter;

        const playbackService =
            container.resolve("playbackService");

        const result = await playbackService.resolve(input);

        expect(result).toEqual({
            trackId: input.trackId,
            playback: {
                type: "audio",
                source: "soundcloud",
                protocol: "hls",
                url: streamUrl,
                mimeType: "application/vnd.apple.mpegurl",
            },
        });

        expect(adapter).toHaveBeenCalledTimes(2);

        expect(getAccessToken).toHaveBeenCalledTimes(2);

        for (const [config] of adapter.mock.calls) {
            expect(
                config.headers.get("Authorization"),
            ).toBe("OAuth test-access-token");
        }
    });

    it("rejects direct playback without credentials", async () => {
        settings.mode = "direct";

        const playbackService =
            container.resolve("playbackService");

        await expect(
            playbackService.resolve(input),
        ).rejects.toBeInstanceOf(
            PlaybackUnavailableError,
        );
    });

    it("shares singleton SoundCloud dependencies across scopes", async () => {
        settings.mode = "direct";

        const firstScope = container.createScope();
        const secondScope = container.createScope();

        try {
            expect(
                firstScope.resolve("soundCloudTokenProvider"),
            ).toBe(
                secondScope.resolve("soundCloudTokenProvider"),
            );

            expect(
                firstScope.resolve("soundCloudClient"),
            ).toBe(
                secondScope.resolve("soundCloudClient"),
            );

            expect(
                firstScope.resolve("soundCloudStreamResolver"),
            ).toBe(
                secondScope.resolve("soundCloudStreamResolver"),
            );

            expect(
                firstScope.resolve("playbackProviders"),
            ).toBe(
                secondScope.resolve("playbackProviders"),
            );
        } finally {
            await firstScope.dispose();
            await secondScope.dispose();
        }
    });

    it("creates scoped playback services and controllers", async () => {
        const firstScope = container.createScope();
        const secondScope = container.createScope();

        try {
            const firstService =
                firstScope.resolve("playbackService");

            const secondService =
                secondScope.resolve("playbackService");

            const firstController =
                firstScope.resolve("playbackController");

            const secondController =
                secondScope.resolve("playbackController");

            //Проверяет повторное использование экземпляров внутри Scope.
            expect(
                firstService === firstScope.resolve("playbackService"),
            ).toBe(true);

            expect(
                firstController === firstScope.resolve("playbackController"),
            ).toBe(true);

            //Проверяет изоляцию экземпляров между разными Scope.
            expect(firstService === secondService).toBe(false);

            expect(firstController === secondController).toBe(false);
        } finally {
            await firstScope.dispose();
            await secondScope.dispose();
        }
    });
});