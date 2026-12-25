/**
 * Проверяет прикладной сервис каталога
 * независимо от HTTP-клиентов и инфраструктуры.
 */

import { describe, expect, it, vi } from "vitest";

import { createCatalogService } from "../../../src/infrastructure/services/catalog.service.js";

import type { CatalogGateway } from "../../../src/application/interfaces/integrations/catalog-gateway.interface.js";

import type { SearchResponse } from "../../../src/application/dto/catalog.dto.js";

import { UpstreamError } from "../../../src/application/errors/upstream.error.js";

describe("CatalogService", () => {
  it("passes search parameters to CatalogGateway", async () => {
    const search = vi
      .fn<CatalogGateway["search"]>()
      .mockResolvedValue({ items: [] });

    const gateway: CatalogGateway = {
      search,
      getTrackById: vi.fn<CatalogGateway["getTrackById"]>(),
    };

    const service = createCatalogService(gateway);

    await service.search("Metallica", "track", "user-123");

    expect(search).toHaveBeenCalledTimes(1);

    expect(search).toHaveBeenCalledWith(
      "Metallica",
      "track",
      "user-123",
    );
  });

  it("returns the result received from CatalogGateway", async () => {
    const response: SearchResponse = {
      items: [
        {
          type: "artist",
          id: "artist-123",
          name: "Metallica",
        },
      ],
    };

    const search = vi
      .fn<CatalogGateway["search"]>()
      .mockResolvedValue(response);

    const gateway: CatalogGateway = {
      search,
      getTrackById: vi.fn<CatalogGateway["getTrackById"]>(),
    };

    const service = createCatalogService(gateway);

    const result = await service.search(
      "Metallica",
      "artist",
      "user-123",
    );

    expect(result).toBe(response);
  });

  it("propagates application errors from CatalogGateway", async () => {
    const error = new UpstreamError(
      "Upstream service unavailable",
      "UPSTREAM_ERROR",
    );

    const search = vi
      .fn<CatalogGateway["search"]>()
      .mockRejectedValue(error);

    const gateway: CatalogGateway = {
      search,
      getTrackById: vi.fn<CatalogGateway["getTrackById"]>(),
    };

    const service = createCatalogService(gateway);

    await expect(
      service.search("Metallica", "track", "user-123"),
    ).rejects.toBe(error);
  });
});