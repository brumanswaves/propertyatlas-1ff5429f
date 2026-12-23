import { describe, expect, it, vi } from "vitest";
import type { Polygon } from "geojson";
import { reopenSavedParcel } from "../reopenSavedParcel";

const lpi = "C01600380000125500000";
const id = "csg:lpi:" + lpi.toLowerCase();
const geometry: Polygon = {
  type: "Polygon",
  coordinates: [
    [
      [18.35, -34.15],
      [18.36, -34.15],
      [18.36, -34.16],
      [18.35, -34.15],
    ],
  ],
};
const feature = { type: "Feature", properties: { ID: lpi }, geometry };

describe("reopen saved parcel from exact identity", () => {
  it("resolves a saved LPI without a location hint or map tiles", async () => {
    const signal = new AbortController().signal;
    const search = vi.fn().mockResolvedValue({ official: true, features: [feature] });
    const selection = await reopenSavedParcel(id, signal, search);
    expect(selection?.properties.ID).toBe(lpi);
    expect(selection?.geometry).toEqual(geometry);
    expect(search).toHaveBeenCalledWith({ lpi, limit: 25 }, { signal });
  });
  it("rejects wrong identities, ambiguous geometry and cancelled responses", async () => {
    const controller = new AbortController();
    const search = vi.fn().mockResolvedValue({
      official: true,
      features: [{ ...feature, properties: { ID: "OTHER" } }],
    });
    expect(await reopenSavedParcel(id, controller.signal, search)).toBeNull();
    search.mockResolvedValue({
      official: true,
      features: [
        feature,
        {
          ...feature,
          geometry: {
            type: "Polygon",
            coordinates: [
              [
                [19, -34],
                [20, -34],
                [20, -35],
                [19, -34],
              ],
            ],
          },
        },
      ],
    });
    expect(await reopenSavedParcel(id, controller.signal, search)).toBeNull();
    search.mockImplementation(async () => {
      controller.abort();
      return { official: true, features: [feature] };
    });
    expect(await reopenSavedParcel(id, controller.signal, search)).toBeNull();
  });
});
