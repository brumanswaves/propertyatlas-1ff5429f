import type { SupabaseClient } from "@supabase/supabase-js";

type PropertyAuth = Pick<SupabaseClient["auth"], "getSession" | "refreshSession">;

export class PropertySessionError extends Error {
  constructor() {
    super(
      "We couldn’t verify your sign-in. Sign out and sign back in with the same account. Your browser draft is retained.",
    );
  }
}

export function rejectedPropertySession(error: unknown) {
  return !!error && typeof error === "object" && "code" in error && error.code === "PGRST303";
}

export async function propertySession(auth: PropertyAuth, owner: string, signal: AbortSignal) {
  signal.throwIfAborted();
  const { data, error } = await auth.getSession();
  signal.throwIfAborted();
  if (error || !owner || data.session?.user.id !== owner || !data.session.access_token)
    throw new PropertySessionError();
  return data.session.access_token;
}

// The bookmark and the investigation load together. Share only the in-flight
// renewal for the same client and account. Never persist credentials here.
const renewals = new WeakMap<PropertyAuth, Map<string, Promise<void>>>();

async function renew(auth: PropertyAuth, owner: string, signal: AbortSignal, rejected: string) {
  if ((await propertySession(auth, owner, signal)) !== rejected) return;
  const pending = renewals.get(auth) ?? new Map<string, Promise<void>>();
  renewals.set(auth, pending);
  let renewal = pending.get(owner);
  if (!renewal) {
    signal.throwIfAborted();
    renewal = auth
      .refreshSession()
      .then(({ data, error }) => {
        if (error || data.session?.user.id !== owner || !data.session.access_token)
          throw new PropertySessionError();
      })
      .catch(() => {
        throw new PropertySessionError();
      })
      .finally(() => pending.delete(owner));
    pending.set(owner, renewal);
  }
  await renewal;
}

// For SELECTs only. Never replay a save, delete, or RPC after any error.
export async function readPropertyWithSession<T extends { error: unknown }>(
  auth: PropertyAuth,
  owner: string,
  signal: AbortSignal,
  read: (access: string) => PromiseLike<T>,
): Promise<T> {
  const initial = await propertySession(auth, owner, signal);
  signal.throwIfAborted();
  let result = await read(initial);
  signal.throwIfAborted();
  if (rejectedPropertySession(result.error)) {
    await renew(auth, owner, signal, initial);
    const current = await propertySession(auth, owner, signal);
    signal.throwIfAborted();
    result = await read(current);
    if (rejectedPropertySession(result.error)) throw new PropertySessionError();
  }
  await propertySession(auth, owner, signal);
  return result;
}
