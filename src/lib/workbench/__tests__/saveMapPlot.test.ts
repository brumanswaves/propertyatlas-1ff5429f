import { describe, expect, it, vi } from "vitest";
import { indexOfficialFeature } from "@/lib/search/officialParcelIndex";
import { saveMapPlot } from "../saveMapPlot";

const plot = indexOfficialFeature("csg-parcels", {
  type: "Feature",
  properties: { ID: "C00000010000004200000", PARCEL_NO: "42", PORTION: "0" },
  geometry: {
    type: "Polygon",
    coordinates: [
      [
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 0],
      ],
    ],
  },
});
const owner = "customer";
const old = { user_id: owner, parcel_id: plot.id, bookmark: plot.id, identity: null };
function fixture(record: Record<string, unknown> = old) {
  let account = owner;
  const auth = {
    getSession: async () => ({
      data: { session: { user: { id: account }, access_token: "synthetic" } },
    }),
  };
  const read = {
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    setHeader: vi.fn().mockReturnThis(),
    abortSignal: vi.fn().mockResolvedValue({ data: [record], error: null }),
  };
  const rpc = vi.fn().mockReturnValue({
    setHeader: vi.fn().mockReturnThis(),
    abortSignal: vi.fn().mockReturnThis(),
    data: { normalizedParcelId: plot.id, normalizedParcel: { id: plot.id } },
    error: null,
  });
  const client = { auth, from: () => read, rpc };
  return {
    rpc,
    read,
    switchAccount: () => {
      account = "different";
    },
    save: (parcel = plot) =>
      saveMapPlot(owner, parcel, new AbortController().signal, client as never),
  };
}

describe("Deliberate map save of an older bookmark", () => {
  it("adds only the missing map identity and checks the original pointer", async () => {
    const { save, rpc } = fixture();
    await expect(save()).resolves.toBe("confirmed");
    expect(rpc).toHaveBeenCalledOnce();
    const [name, args] = rpc.mock.calls[0];
    expect(name).toBe("patch_saved_property_user_data_if_unchanged");
    expect(args.p_expected).toEqual({ normalizedParcelId: plot.id });
    expect(Object.keys(args.p_user_data_patch).sort()).toEqual([
      "normalizedParcel",
      "normalizedParcelId",
    ]);
    expect(args.p_user_data_patch.normalizedParcel.id).toBe(plot.id);
  });
  it("does not rewrite a complete record", async () => {
    const { save, rpc } = fixture({ ...old, identity: plot.id });
    await expect(save()).resolves.toBe("existing");
    expect(rpc).not.toHaveBeenCalled();
  });
  it("rejects conflicts and different accounts without attempting a change", async () => {
    for (const mismatch of [
      { user_id: "different" },
      { bookmark: "different" },
      { identity: "different" },
    ]) {
      const { save, rpc } = fixture({ ...old, ...mismatch });
      await expect(save()).rejects.toThrow("identity mismatch");
      expect(rpc).not.toHaveBeenCalled();
    }
  });
  it("won't convert a missing portion to zero or guess a different erf", async () => {
    const { save, rpc } = fixture();
    for (const mismatch of [{ portion: undefined }, { portion: "1" }, { erf: "43" }]) {
      await expect(save({ ...plot, ...mismatch })).rejects.toThrow("plot and portion");
    }
    expect(rpc).not.toHaveBeenCalled();
  });
  it("stops when the session changes during the bookmark read", async () => {
    const { save, read, rpc, switchAccount } = fixture();
    read.abortSignal.mockImplementationOnce(async () => {
      switchAccount();
      return { data: [old], error: null };
    });
    await expect(save()).rejects.toThrow(/sign-in/);
    expect(rpc).not.toHaveBeenCalled();
  });
});
