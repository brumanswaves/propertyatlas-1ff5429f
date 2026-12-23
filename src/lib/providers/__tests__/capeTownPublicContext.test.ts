import { describe, expect, it, vi } from "vitest";
import { capeTownSg26, retrieveCapeTownContext } from "../capeTownPublicContext";
import type { NormalizedOfficialParcel } from "@/lib/parcels/officialParcelId";

const lpi = "C01600380000125500000";
const code = lpi + "00000";
const parcel: NormalizedOfficialParcel = {
  id: "csg:lpi:" + lpi.toLowerCase(),
  lpi,
  erfNumber: 1255,
  portion: 0,
  source: "csg",
  sourceLabel: "CSG",
  municipality: "City of Cape Town",
  province: "Western Cape",
  knownFields: [],
  missingFields: [],
};
const address = {
  SG26_CODE: code,
  ADR_NO: 25,
  STR_NAME: "ALCOR",
  LU_STR_NAME_TYPE: "Avenue",
  OFC_SBRB_NAME: "OCEAN VIEW",
  WARD_NAME: "61",
  LU_LGL_STS_DSCR: "Registered",
};
const zone = { SG26_CODE: code, INT_ZONE_CODE: "GR1", INT_ZONE_DESC: "Group Housing" };

function stub(a: unknown, z: unknown) {
  return vi.fn(async (input: string | URL | Request) => {
    const url = new URL(String(input));
    expect(url.searchParams.get("where")).toBe("SG26_CODE='" + code + "'");
    expect(url.searchParams.get("returnGeometry")).toBe("false");
    expect(url.searchParams.get("resultRecordCount")).toBe("20");
    return Response.json(url.pathname.includes("/Property/") ? a : z);
  });
}
const rows = (...attributes: unknown[]) => ({
  features: attributes.map((attributes) => ({ attributes })),
});

describe("Cape Town public property context", () => {
  it("only resolves the exact selected full-title cadastral ID", () => {
    expect(capeTownSg26(parcel)).toBe(code);
    expect(capeTownSg26({ ...parcel, municipality: "Kouga" })).toBeNull();
    expect(capeTownSg26({ ...parcel, id: "csg:lpi:wrong" })).toBeNull();
    expect(capeTownSg26({ ...parcel, erfNumber: 1256 })).toBeNull();
    expect(
      capeTownSg26({ ...parcel, rawProperties: { propertyatlas_test_geometry: true } }),
    ).toBeNull();
    expect(capeTownSg26({ ...parcel, source: "manual" })).toBeNull();
  });
  it("retrieves address, zoning, ward and status using two bounded anonymous queries", async () => {
    const fetcher = stub(rows(address), rows(zone));
    const result = await retrieveCapeTownContext(code, new AbortController().signal, fetcher);
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(result.address.values).toEqual(["25 ALCOR Avenue OCEAN VIEW"]);
    expect(result.zoning.values).toEqual(["GR1 · Group Housing"]);
    expect(result.ward.values).toEqual(["61"]);
    expect(result.legalStatus.status).toBe("found");
  });
  it("keeps split zoning, wrong-identity records, outages, and missing data separate", async () => {
    const result = await retrieveCapeTownContext(
      code,
      new AbortController().signal,
      stub(
        rows({ ...address, SG26_CODE: "C0160038000012560000000000" }),
        rows(zone, { ...zone, INT_ZONE_CODE: "R1" }),
      ),
    );
    expect(result.address.status).toBe("unavailable");
    expect(result.zoning.status).toBe("conflicting");
    const missing = await retrieveCapeTownContext(
      code,
      new AbortController().signal,
      stub(rows(), { error: { code: 403 } }),
    );
    expect(missing.address.status).toBe("missing");
    expect(missing.zoning.status).toBe("unavailable");
    const partial = await retrieveCapeTownContext(
      code,
      new AbortController().signal,
      stub({ ...rows(address), exceededTransferLimit: true }, rows(zone, {})),
    );
    expect(partial.address.status).toBe("unavailable");
    expect(partial.zoning.status).toBe("unavailable");
  });
});
