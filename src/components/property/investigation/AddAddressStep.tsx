import { KougaSection } from "../KougaParcelCheck";
import type { useKougaCheck } from "../useKougaCheck";
import { useEffect, useMemo, useState } from "react";
import { CheckCircle2, ExternalLink, Loader2, MapPin, Sparkles } from "lucide-react";
import { toast } from "sonner";
import type { NormalizedOfficialParcel } from "@/lib/parcels/officialParcelId";
import { browserScopedParcelKey, updateErfWorkspaceState } from "@/lib/workbench/erfWorkspaceState";
import { useSavedMarketEvidence } from "@/features/marketEvidence/hooks/useSavedMarketEvidence";
import { useSharedInvestigationScope } from "@/lib/investigation/sharedInvestigationContext";
import {
  buildAddressCandidate,
  googleMapsPointUrl,
  reverseGeocodeAddressCandidates,
  selectedMarketAddress,
} from "@/features/marketEvidence/addressIntelligence";
import { useAddressSuggestions } from "@/features/marketEvidence/hooks/useAddressSuggestions";
import type { AddressCandidate, MarketAddressIntelligence } from "@/features/marketEvidence/types";

interface AddAddressStepProps {
  municipalCheck?: ReturnType<typeof useKougaCheck>;
  parcel: NormalizedOfficialParcel;
  userId: string | null;
  onContinue: () => void;
}

function sourceLabel(source: AddressCandidate["source"]) {
  switch (source) {
    case "official_parcel":
      return "Parcel record suggestion";
    case "municipal_record":
      return "Municipal suggestion";
    case "google_reverse_geocode":
      return "Map suggestion";
    case "google_forward_geocode":
      return "Address suggestion";
    case "manual_google_maps_whats_here":
      return "Google Maps selection";
    case "user_entered":
      return "User confirmed";
    default:
      return "Unverified suggestion";
  }
}

function uniqueCandidates(candidates: Array<AddressCandidate | null>) {
  const seen = new Set<string>();
  return candidates.filter((candidate): candidate is AddressCandidate => {
    if (!candidate?.formattedAddress) return false;
    const key = candidate.formattedAddress.trim().toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function buildParcelAddressSuggestion(parcel: NormalizedOfficialParcel): AddressCandidate | null {
  const field = parcel.knownFields.find((item) => {
    const addressLike = /address/i.test(item.label) && !/^\s*erf\s+\d+\b/i.test(item.value ?? "");
    const userManaged = /user|market/i.test(`${item.label} ${item.source}`);
    return addressLike && !userManaged && Boolean(item.value?.trim());
  });
  if (!field) return null;

  const municipal = /municipal|kouga/i.test(field.source);
  return buildAddressCandidate({
    id: municipal ? "municipal-address-suggestion" : "official-parcel-address-suggestion",
    formattedAddress: field.value,
    suburb: parcel.suburbOrArea,
    town: parcel.town,
    municipality: parcel.municipality,
    province: parcel.province,
    lat: parcel.coordinates?.lat ?? null,
    lng: parcel.coordinates?.lng ?? null,
    source: municipal ? "municipal_record" : "official_parcel",
    confidence: "medium",
    reason: municipal
      ? "Address-like text found in the municipal parcel context. Verify it before saving."
      : "Address-like text found in the official parcel context. Verify it before saving.",
  });
}

export function AddAddressStep({
  parcel,
  userId,
  onContinue,
  municipalCheck,
}: AddAddressStepProps) {
  const code = municipalCheck?.codes[0];
  const streets = (code && municipalCheck?.leads[code]?.addresses) || [];
  const shared = useSharedInvestigationScope(parcel.id);
  const { loading, marketAddressIntelligence, saveMarketAddressIntelligence } =
    useSavedMarketEvidence(parcel.id);
  const savedAddress = selectedMarketAddress(marketAddressIntelligence);
  const officialSuggestion = useMemo(() => buildParcelAddressSuggestion(parcel), [parcel]);
  const [mapSuggestions, setMapSuggestions] = useState<AddressCandidate[]>([]);
  const [streetAddress, setStreetAddress] = useState("");
  const [suburb, setSuburb] = useState("");
  const [town, setTown] = useState("");
  const [province, setProvince] = useState("");
  const [notes, setNotes] = useState("");
  const [resolving, setResolving] = useState(false);
  const [mapSuggestionError, setMapSuggestionError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  /** Only what the user is actively typing is geocoded, never restored text. */
  const [typedQuery, setTypedQuery] = useState("");
  const {
    suggestions: typedSuggestions,
    loading: typedSuggestionsLoading,
    error: typedSuggestionsError,
  } = useAddressSuggestions(typedQuery, { near: parcel.coordinates ?? null });

  useEffect(() => {
    setTypedQuery("");
    setStreetAddress(savedAddress?.formattedAddress ?? "");
    setSuburb(savedAddress?.suburb ?? parcel.suburbOrArea ?? "");
    setTown(savedAddress?.town ?? parcel.town ?? "");
    setProvince(savedAddress?.province ?? parcel.province ?? "");
    setNotes(marketAddressIntelligence?.notes ?? "");
  }, [
    marketAddressIntelligence?.notes,
    parcel.id,
    parcel.province,
    parcel.suburbOrArea,
    parcel.town,
    savedAddress,
  ]);

  const suggestions = useMemo(
    () => uniqueCandidates([officialSuggestion, ...mapSuggestions]),
    [mapSuggestions, officialSuggestion],
  );
  const point = parcel.coordinates;
  const pin =
    point &&
    Number.isFinite(point.lat) &&
    Math.abs(point.lat) <= 90 &&
    Number.isFinite(point.lng) &&
    Math.abs(point.lng) <= 180
      ? point
      : null;
  const mapsUrl = pin && googleMapsPointUrl(pin);
  const osmUrl =
    pin &&
    `https://www.openstreetmap.org/?mlat=${pin.lat}&mlon=${pin.lng}#map=19/${pin.lat}/${pin.lng}`;

  function applySuggestion(candidate: AddressCandidate) {
    setTypedQuery("");
    setStreetAddress(candidate.formattedAddress);
    setSuburb(candidate.suburb ?? parcel.suburbOrArea ?? "");
    setTown(candidate.town ?? parcel.town ?? "");
    setProvince(candidate.province ?? parcel.province ?? "");
    toast.message("Suggestion copied into the working address. Check it before saving.");
  }

  async function findMapSuggestions() {
    if (!parcel.coordinates) {
      toast.message("No parcel coordinates are available for a map suggestion.");
      return;
    }
    setResolving(true);
    setMapSuggestionError(null);
    try {
      const next = await reverseGeocodeAddressCandidates(
        parcel.coordinates.lat,
        parcel.coordinates.lng,
      );
      setMapSuggestions(next);
      if (!next.length) {
        toast.message("No map address suggestion was available. Enter the address manually.");
      }
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : "Map address suggestions are temporarily unavailable.";
      setMapSuggestionError(message);
      toast.error(message);
    } finally {
      setResolving(false);
    }
  }

  async function saveAndContinue() {
    const cleanStreetAddress = streetAddress.trim();
    if (!cleanStreetAddress) {
      toast.error("Add a street address or location label, or skip this step for now.");
      return;
    }

    setSaving(true);
    try {
      const candidate = buildAddressCandidate({
        formattedAddress: cleanStreetAddress,
        streetName: cleanStreetAddress,
        suburb,
        town,
        municipality: parcel.municipality,
        province,
        lat: parcel.coordinates?.lat ?? null,
        lng: parcel.coordinates?.lng ?? null,
        source: "user_entered",
        confidence: "high",
        reason:
          "Working address explicitly confirmed by the user. It supports map and market matching but does not replace official erf identity.",
      });
      const candidates = uniqueCandidates([
        candidate,
        ...(marketAddressIntelligence?.candidates ?? []),
        officialSuggestion,
        ...mapSuggestions,
      ]);
      const next: MarketAddressIntelligence = {
        selectedAddressId: candidate.id,
        candidates,
        userConfirmedAddress: candidate,
        lastResolvedAt: new Date().toISOString(),
        notes: notes.trim() || null,
      };
      const ok = await saveMarketAddressIntelligence(next);
      if (!ok) return;

      if (!shared && typeof window !== "undefined") {
        window.localStorage.setItem(
          browserScopedParcelKey("working-address", parcel.id, userId),
          JSON.stringify({
            streetName: cleanStreetAddress,
            suburb: suburb.trim() || undefined,
            town: town.trim() || undefined,
            province: province.trim() || undefined,
            notes: notes.trim() || undefined,
          }),
        );
      }
      if (!shared)
        updateErfWorkspaceState(
          parcel.id,
          {
            marketAddressSaved: true,
            dirty: true,
          },
          undefined,
          userId,
        );
      onContinue();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-4">
      {savedAddress && (
        <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-3 py-1 text-xs font-semibold text-emerald-800">
          <CheckCircle2 className="h-3.5 w-3.5" />
          Working address saved
        </span>
      )}
      {streets.length > 0 ? (
        <section className="space-y-2 rounded-xl border border-teal-800/20 bg-teal-50/60 p-3 text-sm">
          <h4 className="font-bold">Street suggestions from Kouga</h4>
          <p>
            {streets.length > 1
              ? "More than one address matches this erf. Confirm which entrance you use. "
              : ""}
            Check against a rates bill or the listing. This fills in the street only.
          </p>
          {streets.map((street) => (
            <button
              key={street}
              type="button"
              disabled={loading || saving || streetAddress === street}
              onClick={() => {
                setTypedQuery("");
                setStreetAddress(street);
              }}
              className="block min-h-11 w-full rounded-lg border border-teal-800/20 bg-white p-2 text-left font-semibold text-teal-900 disabled:opacity-60"
            >
              {streetAddress === street
                ? "In form"
                : streetAddress.trim()
                  ? "Replace street with"
                  : "Use"}{" "}
              {street}
            </button>
          ))}
        </section>
      ) : (
        municipalCheck && <KougaSection check={municipalCheck} actionLabel="Find address by erf" />
      )}

      {(pin || officialSuggestion) && (
        <details className="rounded-[1.25rem] border border-dashed border-[#0D1B2A]/14 bg-[#F8FAFC] p-4">
          <summary className="cursor-pointer text-sm font-semibold">
            {officialSuggestion
              ? "Check another address suggestion"
              : "Check the plot on another map"}
          </summary>
          <div className="mt-2 flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#0D1B2A]">
                <Sparkles className="h-4 w-4 text-[#FF6A00]" />
                Address suggestions
              </div>
              <p className="mt-1 text-xs leading-5 text-[#0D1B2A]/62">
                These tools send the plot pin to a map service. A pin can land near the wrong house.
                Compare the street and entrance before saving.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={resolving || !pin}
                onClick={() => void findMapSuggestions()}
                className="inline-flex min-h-10 items-center gap-2 rounded-full border border-[#0D1B2A]/12 bg-white px-4 py-2 text-xs font-semibold text-[#0D1B2A] transition hover:border-[#FF6A00]/35 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {resolving ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <MapPin className="h-3.5 w-3.5" />
                )}
                Find from map
              </button>
              {osmUrl && (
                <a
                  href={osmUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-11 items-center gap-2 rounded-full border bg-white px-4 text-xs font-semibold"
                >
                  View on OpenStreetMap <ExternalLink className="h-3.5 w-3.5" />
                </a>
              )}
              {mapsUrl && (
                <a
                  href={mapsUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex min-h-10 items-center gap-2 rounded-full border border-[#0D1B2A]/12 bg-white px-4 py-2 text-xs font-semibold text-[#0D1B2A] transition hover:border-[#FF6A00]/35"
                >
                  Open Google Maps
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              )}
            </div>
          </div>

          {suggestions.length ? (
            <div className="mt-3 grid gap-2">
              {suggestions.map((candidate) => (
                <button
                  key={candidate.id}
                  type="button"
                  onClick={() => applySuggestion(candidate)}
                  className="min-w-0 rounded-xl border border-[#0D1B2A]/10 bg-white p-3 text-left transition hover:border-[#FF6A00]/35 hover:bg-[#fffaf4]"
                >
                  <span className="block text-[10px] font-bold uppercase tracking-[0.12em] text-[#64748B]">
                    {sourceLabel(candidate.source)} · {candidate.confidence}
                  </span>
                  <span className="mt-1 block break-words text-sm font-semibold text-[#0D1B2A]">
                    {candidate.formattedAddress}
                  </span>
                  <span className="mt-1 block break-words text-xs leading-5 text-[#0D1B2A]/60">
                    {candidate.reason}
                  </span>
                </button>
              ))}
            </div>
          ) : null}
          {mapSuggestionError ? (
            <p
              role="status"
              className="mt-3 rounded-xl border border-amber-300/45 bg-amber-50 px-3 py-2 text-xs leading-5 text-amber-950"
            >
              {mapSuggestionError}
            </p>
          ) : null}
        </details>
      )}
      <section className="rounded-[1.25rem] border border-[#0D1B2A]/10 bg-white p-4">
        <div className="grid gap-4 md:grid-cols-2">
          <label className="min-w-0 md:col-span-2">
            <span className="text-xs font-semibold text-[#0D1B2A]">
              Street address or location label
            </span>
            <input
              value={streetAddress}
              onChange={(event) => {
                setStreetAddress(event.target.value);
                setTypedQuery("");
              }}
              autoComplete="off"
              role="combobox"
              aria-expanded={typedSuggestions.length > 0}
              aria-controls="working-address-suggestions"
              placeholder="Example: 12 Majorca Crescent, or vacant erf off Majorca Crescent"
              className="mt-1.5 min-h-11 w-full rounded-xl border border-[#0D1B2A]/12 bg-white px-3 py-2 text-sm text-[#0D1B2A] outline-none transition focus:border-[#FF6A00]/55 focus:ring-2 focus:ring-[#FF6A00]/10"
            />
          </label>
          {pin &&
            streetAddress.trim().length >= 3 &&
            !typedQuery &&
            !streets.includes(streetAddress) && (
              <button
                type="button"
                onClick={() => setTypedQuery(streetAddress.trim())}
                className="min-h-11 text-left text-sm font-semibold text-teal-800 underline md:col-span-2"
              >
                Search the map for this address
              </button>
            )}
          <div className="empty:hidden md:col-span-2">
            {typedQuery.trim().length >= 3 && (
              <div className="mt-2">
                {typedSuggestionsLoading && typedSuggestions.length === 0 ? (
                  <p className="inline-flex items-center gap-2 text-xs text-[#0D1B2A]/60">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Looking up matching addresses…
                  </p>
                ) : typedSuggestions.length > 0 ? (
                  <ul
                    id="working-address-suggestions"
                    aria-label="Address suggestions"
                    className="grid gap-1.5 rounded-xl border border-[#0D1B2A]/10 bg-white p-1.5 shadow-[0_18px_40px_-34px_rgba(13,27,42,0.55)]"
                  >
                    {typedSuggestions.map((candidate) => (
                      <li key={candidate.id}>
                        <button
                          type="button"
                          onClick={() => applySuggestion(candidate)}
                          className="w-full min-w-0 rounded-lg px-3 py-2 text-left text-sm text-[#0D1B2A] transition hover:bg-[#fff5eb]"
                        >
                          <span className="block break-words font-semibold">
                            {candidate.formattedAddress}
                          </span>
                          <span className="mt-0.5 block text-[11px] text-[#0D1B2A]/55">
                            Suggestion only. Check it before saving.
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : typedSuggestionsError ? (
                  <p
                    role="status"
                    className="rounded-xl border border-amber-300/45 bg-amber-50 px-3 py-2 text-xs leading-5 text-amber-950"
                  >
                    {typedSuggestionsError}
                  </p>
                ) : null}
              </div>
            )}
          </div>
          <label className="min-w-0">
            <span className="text-xs font-semibold text-[#0D1B2A]">Suburb or local area</span>
            <input
              value={suburb}
              onChange={(event) => setSuburb(event.target.value)}
              className="mt-1.5 min-h-11 w-full rounded-xl border border-[#0D1B2A]/12 bg-white px-3 py-2 text-sm text-[#0D1B2A] outline-none transition focus:border-[#FF6A00]/55 focus:ring-2 focus:ring-[#FF6A00]/10"
            />
          </label>
          <label className="min-w-0">
            <span className="text-xs font-semibold text-[#0D1B2A]">Town</span>
            <input
              value={town}
              onChange={(event) => setTown(event.target.value)}
              className="mt-1.5 min-h-11 w-full rounded-xl border border-[#0D1B2A]/12 bg-white px-3 py-2 text-sm text-[#0D1B2A] outline-none transition focus:border-[#FF6A00]/55 focus:ring-2 focus:ring-[#FF6A00]/10"
            />
          </label>
          <label className="min-w-0">
            <span className="text-xs font-semibold text-[#0D1B2A]">Province</span>
            <input
              value={province}
              onChange={(event) => setProvince(event.target.value)}
              className="mt-1.5 min-h-11 w-full rounded-xl border border-[#0D1B2A]/12 bg-white px-3 py-2 text-sm text-[#0D1B2A] outline-none transition focus:border-[#FF6A00]/55 focus:ring-2 focus:ring-[#FF6A00]/10"
            />
          </label>
          <label className="min-w-0 md:col-span-2">
            <span className="text-xs font-semibold text-[#0D1B2A]">Address note, optional</span>
            <textarea
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              placeholder="Example: No street number shown yet. Confirmed from the listing map pin."
              rows={3}
              className="mt-1.5 w-full rounded-xl border border-[#0D1B2A]/12 bg-white px-3 py-2 text-sm text-[#0D1B2A] outline-none transition focus:border-[#FF6A00]/55 focus:ring-2 focus:ring-[#FF6A00]/10"
            />
          </label>
        </div>
      </section>

      <div className="flex justify-end">
        <button
          type="button"
          disabled={loading || saving}
          onClick={() => void saveAndContinue()}
          className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-[#FF6A00] px-5 py-2.5 text-sm font-semibold text-white shadow-[0_14px_34px_-20px_rgba(255,106,0,0.9)] transition hover:bg-[#FF7D1F] disabled:cursor-not-allowed disabled:opacity-60"
        >
          {saving && <Loader2 className="h-4 w-4 animate-spin" />}
          Save and continue to SG diagram
        </button>
      </div>
    </div>
  );
}

export default AddAddressStep;
