import { afterEach, describe, expect, it, vi } from "vitest";
import { budgetDifference, comparisonEvidence, comparisonSelect } from "../comparisonEvidence";
import { checkKouga, kougaCode, extentDiffers } from "@/lib/providers/kougaParcelCheck";
import { outlineFromRing, shareMappedEdge } from "@/lib/search/parcelOutline";
import {
  takeMapPlot,
  compareFromMap,
  compareFigures,
  type ComparePlot,
} from "../compareSavedPlots";
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
const code = "C03400140000004200000";
const id = "csg:lpi:" + code.toLowerCase();
const plot = {
  id,
  createdAt: "2026-02-01T00:00:00Z",
  title: "Erf 42",
  area: 750,
  place: "Example",
  identity: "Checked",
  portion: "0",
  areaLabel: "Saved CSG area",
  href: "/",
  progress: "",
  nextCheck: "",
} satisfies ComparePlot;
const saved = {
  user_id: "one",
  parcel_id: id,
  created_at: plot.createdAt,
  normalized: id,
  source: "csg",
  layer: "csg-parcels",
  ring: [
    [24, -34],
    [24.000244, -34],
    [24.000244, -34.0003],
    [24, -34.0003],
    [24, -34],
  ],
  version: 1,
  projectionId: id,
  diagrams: 1,
  zone: "R1",
  confirmedZone: "R2",
  skipped: ["a", "b", "a"],
  m0f0: id,
  m0f1: 1200000,
  m0f2: "target_asset",
  m0f3: "subject_active_listing",
  m0f4: "high",
  m0f5: false,
  m0f6: "2026-01-10T18:30:00Z",
  m1f0: id,
  m1f1: 910000,
  m1f2: "vacant_land_comp",
  m1f3: "comparable_evidence",
  m1f4: "medium",
  m1f5: true,
};
const details = (patch: Record<string, unknown> = {}) =>
  comparisonEvidence([{ ...saved, ...patch }], "one", plot);
describe("Buyer comparison", () => {
  it("carries the selected map plot only once for the same account and current list", () => {
    const plots = [plot, { ...plot, id: "other" }];
    compareFromMap("one", id);
    expect(takeMapPlot("two", plots)).toBeUndefined();
    expect(takeMapPlot("one", plots)).toBeUndefined();
    compareFromMap("one", id);
    expect(takeMapPlot("one", [plot])).toBeUndefined();
    compareFromMap("one", "removed");
    expect(takeMapPlot("one", plots)).toBeUndefined();
    compareFromMap("one", id);
    expect(takeMapPlot("one", plots)).toBe(id);
    expect(takeMapPlot("one", plots)).toBeUndefined();
  });
  it("keeps small edges in the drawing, excludes them from measurement and distinguishes adjacency from duplication", () => {
    const a = outlineFromRing(saved.ring);
    const b = outlineFromRing([
      [24, -34],
      [24.000244, -34],
      [24.000244, -33.999999],
      [24.000244, -33.9997],
      [24, -33.9997],
      [24, -34],
    ]);
    expect(b?.measurable).toBe(false);
    expect(shareMappedEdge(a, b)).toBe(true);
    expect(shareMappedEdge(a, a)).toBe(false);
    expect(shareMappedEdge(a, null)).toBe(false);
  });
  it("keeps a size caution across account reloads even with a displayable outline", () => {
    const v = compareFigures(
      { ...plot, sizeDisputed: true },
      { ...plot, id: "b" },
      { [id]: "1200000", b: "990000" },
    );
    expect(v).toMatchObject({ delta: null, rateDifference: null, difference: 210000 });
    expect(v.figures[0].rate).toBeNull();
  });
  it("reads only chosen evidence fields and maps a valid saved shape", () => {
    expect(comparisonSelect).not.toMatch(
      /\*|(?:^|,)user_data(?:,|$)|notes|reportBody|sourceUrl|attachmentName|document|->title/,
    );
    expect(details()).toMatchObject({
      listing: { price: 1200000, date: "2026-01-10" },
      nearby: [910000],
      diagrams: 1,
      skipped: 2,
      zone: "R1",
      confirmedZone: "R2",
    });
    expect(details().outline?.lengths).toHaveLength(4);
  });
  it.each([
    { user_id: "two" },
    { parcel_id: "other" },
    { created_at: "2026-03-01" },
    { normalized: "other" },
    { identity: "uncertain" },
    { test: true },
  ])("rejects stale or conflicting identity %o", (patch) => expect(() => details(patch)).toThrow());
  it("uses only the saved working street and keeps it out of the public lookup", () => {
    expect(comparisonSelect).toContain(
      "marketAddressIntelligence->userConfirmedAddress->formattedAddress",
    );
    expect(comparisonSelect).not.toMatch(/->candidates|->notes/);
    expect(details({ workingAddress: "18 Example Road" }).workingAddress).toBe("18 Example Road");
    expect(details({ workingAddress: { raw: "ignore" } }).workingAddress).toBeNull();
  });
  it("rejects missing and duplicate bookmarks", () => {
    for (const r of [[], [saved, saved]])
      expect(() => comparisonEvidence(r, "one", plot)).toThrow();
  });
  it("withholds invalid shapes, unrelated progress and low confidence evidence", () => {
    expect(
      details({ m0f0: "other", m1f5: false, ring: saved.ring.slice(1), projectionId: "other" }),
    ).toMatchObject({ listing: null, nearby: [], zone: null, outline: null, diagrams: null });
    expect(
      details({ m0f2: "possible_target_asset", m1f4: "excluded", fallback: "static" }),
    ).toMatchObject({ listing: null, nearby: [], outline: null });
    // An imported comparable is deliberately not confirmed as the subject property.
    expect(details({ m1f7: false, m1f2: "same_suburb_comp" }).nearby).toEqual([910000]);
    expect(details({ m0f7: false }).listing).toBeNull();
    expect(details({ more: id }).listing).toBeNull();
    expect(details({ m1f2: "target_asset", m1f3: "subject_active_listing" })).toMatchObject({
      listing: null,
      multiple: true,
      nearby: [],
    });
    expect(comparisonEvidence([saved], "one", { ...plot, area: 20 }).outline).toBeNull();
  });
  it("shows when site costs reverse the advantage without treating missing values as zero", () => {
    expect(budgetDifference([1200000, 990000], ["0", "250 000"])).toEqual({
      totals: [1200000, 1240000],
      delta: -40000,
    });
    for (const e of ["", "-1", "15.00", "9999999999999999"])
      expect(budgetDifference([10, 10], [e, "0"]).delta).toBeNull();
    expect(budgetDifference([null, 10], ["0", "0"]).delta).toBeNull();
  });
});

const parcel = {
  SG_NUMBER: code,
  F0SGNumber: code,
  F2ErfFarmNu: 42,
  F3Portion: 0,
  F11ExtentSQ: 752,
  UDZoning: "Residential Zone 1",
  UDIssue: 0,
  UDSplitZn: 0,
  STREET_NO: "18",
  STREET: "TEST ROAD ",
};
const address = {
  allotmntno: "C0340014",
  standno: "00000042",
  portionno: "00000",
  streetno: "23",
  streetname: "OTHER ROAD",
};
function stub(parcels: unknown[], extra: Record<string, unknown> = {}, failed = false) {
  const mock = vi.fn(async (url: string, options: RequestInit) => {
    expect(options).toMatchObject({
      credentials: "omit",
      referrerPolicy: "no-referrer",
      redirect: "error",
      cache: "no-store",
    });
    const u = new URL(url);
    expect(u.origin).toBe("https://services6.arcgis.com");
    expect(u.searchParams.get("returnGeometry")).toBe("false");
    expect(u.searchParams.get("outFields")).not.toMatch(/owner|contact|email|phone|price|\*/i);
    const street = url.includes("Street_Number_Address");
    if (street && failed) throw Error("No connection");
    const a = [
      address,
      address,
      { ...address, streetno: "", streetname: "" },
      { ...address, portionno: "00001", streetno: "35" },
    ];
    return Response.json({
      features: (street ? a : parcels).map((attributes) => ({ attributes })),
      ...extra,
    });
  });
  vi.stubGlobal("fetch", mock);
  return mock;
}
const read = () => checkKouga([code], new AbortController().signal);
afterEach(() => vi.unstubAllGlobals());
describe("Kouga opt-in checks", () => {
  it("requires a supported code, matching stand and portion", async () => {
    expect(kougaCode(id, "0", "42")).toBe(code);
    expect(kougaCode(id, "1", "42")).toBeNull();
    expect(kougaCode(id, "0", "43")).toBeNull();
    expect(kougaCode(id.replace("034", "099"))).toBeNull();
    const mock = stub([]);
    for (const codes of [[], [code, code], [code + "'"], [code + " or 1=1"], [code, code, code]])
      await expect(checkKouga(codes, new AbortController().signal)).rejects.toThrow();
    expect(mock).not.toHaveBeenCalled();
  });
  it("deduplicates actual address leads and keeps conflicting sizes visible", async () => {
    const mock = stub([parcel]);
    const data = (await read())[code];
    expect(mock).toHaveBeenCalledTimes(2);
    expect(data).toMatchObject({
      zone: parcel.UDZoning,
      addresses: ["18 TEST ROAD", "23 OTHER ROAD"],
    });
    expect(extentDiffers(750, data)).toBe(true);
    expect(extentDiffers(752, data)).toBe(false);
  });
  it("does not pass off other portions, duplicate rows or partial results as a match", async () => {
    for (const rows of [
      [],
      [parcel, parcel],
      [{ ...parcel, F3Portion: 1 }],
      [{ ...parcel, F0SGNumber: "other" }],
    ]) {
      stub(rows);
      expect(await read()).toEqual({});
    }
    stub([parcel], { exceededTransferLimit: true });
    await expect(read()).rejects.toThrow();
  });
  it("reports a missing street layer and withholds flagged zoning", async () => {
    stub([{ ...parcel, UDSplitZn: 1 }], {}, true);
    expect((await read())[code]).toMatchObject({
      flagged: true,
      zone: null,
      addressUnavailable: true,
      addresses: ["18 TEST ROAD"],
    });
  });
  it("recovers the drawing only for one exact LPI, stand, portion and consistent map area", async () => {
    const props = { ID: code, PARCEL_NO: 42, PORTION: 0, GEOM_AREA: 750 };
    const shape = { properties: props, geometry: { type: "Polygon", coordinates: [saved.ring] } };
    const lookup = async (features: unknown[]) => {
      const mock = vi.fn(async (url: string) =>
        Response.json(
          url.includes("Kouga_SG_Properties")
            ? { features }
            : { features: [{ attributes: parcel }] },
        ),
      );
      vi.stubGlobal("fetch", mock);
      const data = await checkKouga([code], new AbortController().signal, true);
      expect(mock).toHaveBeenCalledTimes(3);
      const query = new URL(mock.mock.calls[2][0]);
      expect(query.searchParams.get("outFields")).toBe("ID,PORTION,PARCEL_NO,GEOM_AREA");
      return data[code].outline;
    };
    expect((await lookup([shape]))?.xy).toHaveLength(4);
    expect(await lookup([shape, shape])).toBeNull();
    expect(await lookup([{ ...shape, properties: { ...props, PORTION: 1 } }])).toBeNull();
    expect(await lookup([{ ...shape, properties: { ...props, GEOM_AREA: 100 } }])).toBeNull();
  });
  it("rejects late results after cancellation", async () => {
    stub([parcel]);
    const c = new AbortController();
    const late = checkKouga([code], c.signal);
    c.abort();
    await expect(late).rejects.toThrow();
  });
});
