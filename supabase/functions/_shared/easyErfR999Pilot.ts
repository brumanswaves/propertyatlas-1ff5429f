import { checkoutParcelNumbers } from "./easyErfStripePaymentContract.ts";

// Private server configuration. Do not put an invitation, owner, or request ID
// in the public build. Keep the record available for delayed webhook retries.
export type Pilot = {
  ownerId: string;
  parcelId: string;
  portion: number;
  requestId: string;
  linkId: string;
  priceId: string;
  opensAtMs: number;
  closesAtMs: number;
};

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

export function readPilot(
  raw: string | null | undefined,
  accepted: ReadonlySet<string>,
): Pilot | null {
  if (!raw || accepted.size !== 1) return null;
  try {
    const p: Pilot = JSON.parse(raw);
    if (
      !p ||
      typeof p.ownerId !== "string" ||
      !uuid.test(p.ownerId) ||
      typeof p.requestId !== "string" ||
      !uuid.test(p.requestId) ||
      p.requestId === p.ownerId ||
      typeof p.linkId !== "string" ||
      !/^plink_[A-Za-z0-9]+$/.test(p.linkId) ||
      !accepted.has(p.linkId) ||
      typeof p.priceId !== "string" ||
      !/^price_[A-Za-z0-9]+$/.test(p.priceId) ||
      typeof p.parcelId !== "string" ||
      !Number.isSafeInteger(p.portion) ||
      p.portion < 0 ||
      p.portion > 99999 ||
      !Number.isSafeInteger(p.opensAtMs) ||
      !Number.isSafeInteger(p.closesAtMs) ||
      p.opensAtMs <= 0 ||
      p.opensAtMs >= p.closesAtMs ||
      p.opensAtMs % 1000 !== 0 ||
      p.closesAtMs % 1000 !== 0 ||
      p.closesAtMs - p.opensAtMs > 15 * 60_000
    )
      return null;
    const numbers = checkoutParcelNumbers(p.parcelId);
    if (!numbers || (numbers.portion !== null && p.portion !== numbers.portion)) return null;
    return p;
  } catch {
    return null;
  }
}

export function withinPilot(pilot: Pilot, when: number) {
  return Number.isSafeInteger(when) && when >= pilot.opensAtMs && when < pilot.closesAtMs;
}

export const hostedOffer = "easy_erf_r999_v1";

// The existing Payment Link is an inactive price reference only. Both founder
// readiness and the checkout handler also require full fixed-total inspection.
export function matchesPilotPrice(
  pilot: Pilot,
  link: {
    id: string;
    active: boolean;
    livemode: boolean;
    after_completion: {
      type: string;
      redirect?: { url: string } | null;
    };
  },
  price: { id: string; active: boolean; livemode: boolean } | null | undefined,
  returnUrl: string,
) {
  return (
    link.active === false &&
    link.livemode === true &&
    link.id === pilot.linkId &&
    price?.id === pilot.priceId &&
    price.active === true &&
    price.livemode === true &&
    link.after_completion.type === "redirect" &&
    link.after_completion.redirect?.url === returnUrl
  );
}
