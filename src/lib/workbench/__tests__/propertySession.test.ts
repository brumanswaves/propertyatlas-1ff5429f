import { describe, expect, it, vi } from "vitest";
import { PropertySessionError, readPropertyWithSession } from "../propertySession";

const rejected = { error: { code: "PGRST303" } };
const ok = { error: null, data: [] };
function fixture() {
  let owner = "A",
    revision = 1;
  const current = () => ({
    data: { session: { user: { id: owner }, access_token: "fixture-" + revision } },
    error: null,
  });
  const getSession = vi.fn(async () => current());
  const refreshSession = vi.fn(async () => {
    revision++;
    return current();
  });
  const controller = new AbortController();
  const auth = { getSession, refreshSession } as unknown as Parameters<
    typeof readPropertyWithSession
  >[0];
  const run = (read: (access: string) => Promise<typeof rejected | typeof ok>) =>
    readPropertyWithSession(auth, "A", controller.signal, read);
  return {
    run,
    refreshSession,
    controller,
    current,
    change: () => {
      owner = "B";
    },
  };
}

describe("property session recovery", () => {
  it("recovers the rejected read with the new session and shares renewal across simultaneous reads", async () => {
    const f = fixture();
    const read = vi.fn(async (access: string) => (access === "fixture-1" ? rejected : ok));
    expect(await Promise.all([f.run(read), f.run(read)])).toEqual([ok, ok]);
    expect(f.refreshSession).toHaveBeenCalledTimes(1);
    expect(read.mock.calls.flat()).toEqual(["fixture-1", "fixture-1", "fixture-2", "fixture-2"]);
  });
  it("does not renew an already replaced session", async () => {
    const f = fixture();
    const read = vi.fn(async (access: string) => {
      if (access === "fixture-2") return ok;
      await f.refreshSession();
      return rejected;
    });
    expect(await f.run(read)).toEqual(ok);
    expect(f.refreshSession).toHaveBeenCalledTimes(1);
  });
  it("does not turn a second rejection into an empty investigation or loop", async () => {
    const f = fixture();
    const read = vi.fn(async () => rejected);
    await expect(f.run(read)).rejects.toThrow(PropertySessionError);
    expect(read).toHaveBeenCalledTimes(2);
    expect(f.refreshSession).toHaveBeenCalledTimes(1);
  });
  it("stops on failed renewal and does not surface provider details", async () => {
    const f = fixture();
    f.refreshSession.mockRejectedValueOnce(new Error("internal details"));
    const read = vi.fn(async () => rejected);
    await expect(f.run(read)).rejects.toThrow(new PropertySessionError().message);
    expect(read).toHaveBeenCalledTimes(1);
  });
  it("leaves permission failures and network errors alone", async () => {
    const f = fixture();
    const denied = { error: { code: "42501" } };
    expect(await f.run(async () => denied)).toBe(denied);
    await expect(
      f.run(async () => {
        throw new Error("offline");
      }),
    ).rejects.toThrow("offline");
    expect(f.refreshSession).not.toHaveBeenCalled();
  });
  it("drops a delayed successful read after a switch", async () => {
    const f = fixture();
    await expect(
      f.run(async () => {
        f.change();
        return ok;
      }),
    ).rejects.toThrow(PropertySessionError);
  });
  it("never retries in a different account", async () => {
    const f = fixture();
    f.refreshSession.mockImplementationOnce(async () => {
      f.change();
      return f.current();
    });
    const read = vi.fn(async () => rejected);
    await expect(f.run(read)).rejects.toThrow(PropertySessionError);
    expect(read).toHaveBeenCalledTimes(1);
  });
  it("drops a retry when the plot is closed during renewal", async () => {
    const f = fixture();
    f.refreshSession.mockImplementationOnce(async () => {
      f.controller.abort();
      return f.current();
    });
    const read = vi.fn(async () => rejected);
    await expect(f.run(read)).rejects.toMatchObject({ name: "AbortError" });
    expect(read).toHaveBeenCalledTimes(1);
  });
});
