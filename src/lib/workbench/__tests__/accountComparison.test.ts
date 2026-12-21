import { describe, expect, it, vi } from "vitest";
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
import {
  accountRequest,
  comparisonFields,
  decodeComparison,
  ComparisonConflict,
} from "../accountComparison";
import { matchComparison, makeComparison, type SavedComparison } from "../savedComparison";
import type { ComparePlot } from "../compareSavedPlots";

const owner = "owner-A";
const pair: SavedComparison = {
  owner,
  entries: [
    {
      id: "csg:lpi:42",
      createdAt: "2026-02-02T00:00:00.123456+00:00",
      price: 1200000,
      checkSize: true,
    },
    { id: "csg:lpi:41", createdAt: "2026-02-01T00:00:00.123456+00:00", price: null },
  ],
};
const revision = "d143dfcc-3b00-44e4-b831-1c2f91cbf59b";
const row = { user_id: owner, revision, ...comparisonFields(owner, pair) };
const previous = { revision, value: pair };
const run = () => new AbortController().signal;
function stub(data: unknown, error: unknown = null) {
  const session = (id: string) => ({
    data: { session: { user: { id }, access_token: "synthetic-session" } },
  });
  const query = {
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    update: vi.fn().mockReturnThis(),
    delete: vi.fn().mockReturnThis(),
    insert: vi.fn().mockReturnThis(),
    setHeader: vi.fn().mockReturnThis(),
    abortSignal: vi.fn().mockResolvedValue({ data, error }),
  };
  const auth = { getSession: vi.fn().mockResolvedValue(session(owner)) };
  const client = { auth, from: vi.fn(() => query) } as unknown as Parameters<
    typeof accountRequest
  >[3];
  return { client, auth, query, session };
}

describe("private account comparison", () => {
  it("round trips whole rand, blank prices and cautions without copying the investigation", () => {
    const extra = { ...pair, reportBody: "private" };
    expect(Object.keys(comparisonFields(owner, extra)).sort()).toEqual([
      "check_a",
      "check_b",
      "parcel_a",
      "parcel_b",
      "price_a",
      "price_b",
      "saved_a",
      "saved_b",
    ]);
    expect(decodeComparison(owner, row)).toEqual(previous);
    const plots = pair.entries.map(({ id, createdAt }) => ({ id, createdAt })) as ComparePlot[];
    expect(matchComparison(pair, owner, [...plots].reverse())?.ids).toEqual([
      "csg:lpi:42",
      "csg:lpi:41",
    ]);
    expect(
      makeComparison(owner, [plots[0], plots[1]], { "csg:lpi:42": "1 200 000" }, pair),
    ).toEqual(pair);
    expect(
      matchComparison(pair, owner, [plots[0], { ...plots[1], createdAt: "2026-02-03T00:00:00Z" }]),
    ).toBeNull();
    expect(matchComparison(pair, "owner-B", plots)).toBeNull();
  });
  it.each([
    { user_id: "owner-B" },
    { price_a: 0 },
    { price_a: 0.5 },
    { price_b: Number.MAX_SAFE_INTEGER + 1 },
    { saved_a: "?" },
    { revision: "bad" },
    { parcel_b: row.parcel_a },
    { check_b: null },
  ])("rejects a malformed or foreign result %j", (patch) => {
    expect(() => decodeComparison(owner, { ...row, ...patch } as typeof row)).toThrow();
  });
  it("pins the caller and rejects a delayed response after sign-out or account switch", async () => {
    const { client, query, auth, session } = stub([row]);
    auth.getSession.mockResolvedValueOnce(session(owner)).mockResolvedValueOnce(session("owner-B"));
    await expect(accountRequest(owner, run(), undefined, client)).rejects.toThrow(
      /Account changed/,
    );
    expect(query.setHeader).toHaveBeenCalledWith("Authorization", "Bearer synthetic-session");
    expect(query.eq).toHaveBeenCalledWith("user_id", owner);
  });
  it("does not dispatch after cancellation or for a different session", async () => {
    const { client, auth, session } = stub([row]);
    auth.getSession.mockResolvedValue(session("owner-B"));
    await expect(
      accountRequest(owner, run(), { expected: null, next: pair }, client),
    ).rejects.toThrow();
    await expect(accountRequest(owner, AbortSignal.abort(), undefined, client)).rejects.toThrow();
    expect(client!.from).not.toHaveBeenCalled();
  });
  it("distinguishes no comparison from a failed load", async () => {
    await expect(accountRequest(owner, run(), undefined, stub([]).client)).resolves.toBeNull();
    await expect(
      accountRequest(owner, run(), undefined, stub([], { code: "42501" }).client),
    ).rejects.toThrow();
  });
  it("requires the displayed revision to edit or forget and never retries conflicts", async () => {
    for (const next of [null, pair]) {
      const { client, query } = stub([]);
      await expect(
        accountRequest(owner, run(), { expected: previous, next }, client),
      ).rejects.toBeInstanceOf(ComparisonConflict);
      expect(query.eq.mock.calls).toEqual([
        ["user_id", owner],
        ["revision", revision],
      ]);
      expect(client!.from).toHaveBeenCalledTimes(1);
      expect(query.insert).not.toHaveBeenCalled();
    }
  });
  it("never upserts when two devices create the first comparison", async () => {
    const { client, query } = stub(null, { code: "23505" });
    await expect(
      accountRequest(owner, run(), { expected: null, next: pair }, client),
    ).rejects.toBeInstanceOf(ComparisonConflict);
    expect(query.insert).toHaveBeenCalledTimes(1);
    expect(query.update).not.toHaveBeenCalled();
  });
  it("rejects mismatched save receipts", async () => {
    for (const result of [[row], [{ ...row, price_a: 5 }], [], null]) {
      await expect(
        accountRequest(
          owner,
          run(),
          { expected: result?.[0] === row ? previous : null, next: pair },
          stub(result).client,
        ),
      ).rejects.toThrow();
    }
  });
});
