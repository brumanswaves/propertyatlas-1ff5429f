import { publicPageHead } from "@/lib/seo";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Fragment, Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { MapPlotSave } from "@/components/map/MapPlotSave";
import { PlotCard } from "@/components/map/PlotCard";
import type { PlotPick } from "@/lib/search/plotAtTap";
import { SampleReport } from "@/components/humanReview/HumanReviewProof";
import { StandExample } from "@/components/home/StandExample";
import type { Geometry } from "geojson";
import { LocateFixed, X } from "lucide-react";
import {
  type MapDebugStatus,
  type MapLayers,
  type MapStyleId,
  type OfficialFeatureSelection,
  type OfficialLayerStatus,
  type OfficialReopenResolutionStatus,
  type SearchHighlightOfficialParcel,
  type SearchHighlightStatus,
} from "@/components/map/MapCanvas";
import { BuyerHome } from "@/components/home/BuyerHome";
import { stage } from "@/lib/buyerJourney";
import { SearchBar, type SearchStart } from "@/components/map/SearchBar";
import { DEFAULT_FILTERS, type Filters } from "@/components/map/FilterPanel";
import { LayerSwitcher, DEFAULT_LAYERS, DEMO_LAYERS } from "@/components/map/LayerSwitcher";
import { TopNav } from "@/components/layout/TopNav";
import { getProperty, type Property } from "@/data/properties";
import { Toaster } from "@/components/ui/sonner";
import { cn } from "@/lib/utils";
import {
  clearSavedOfficialReopenSearch,
  buildSavedParcelMapHref,
  buildSelectedOfficialParcelId,
  parseOfficialParcelReopenSearch,
  type OfficialParcelReopenRequest,
} from "@/lib/parcels/officialParcelId";
import { BRAND } from "@/lib/brand";
import {
  buildOfficialParcelIndex,
  type OfficialParcelFeature,
  type IndexedOfficialParcel,
} from "@/lib/search/officialParcelIndex";
import type { PropertySearchResult } from "@/lib/search/propertySearch";
import type { AddressMapTarget } from "@/components/map/SearchBar";
import { useAuth } from "@/lib/auth/useAuth";
import {
  readPropertyJourneyLocation,
  writePropertyJourneyLocation,
} from "@/lib/workbench/propertyJourneyHistory";
import { resolvePropertyEntryTab } from "@/lib/workbench/propertyOverviewEntry";
import {
  hasParcelBoundary,
  loadSelectedParcelBoundary,
} from "@/lib/parcels/selectedParcelBoundary";
import { WorkspaceCloudSync } from "@/components/workbench/WorkspaceCloudSync";
import { reopenSavedParcel } from "@/lib/parcels/reopenSavedParcel";

// Load the map and research workspace only after the visitor asks for them.
const MapCanvas = lazy(async () => ({
  default: (await import("@/components/map/MapCanvas")).MapCanvas,
}));
const OfficialParcelPanel = lazy(async () => ({
  default: (await import("@/components/property/OfficialParcelPanel")).OfficialParcelPanel,
}));
const PropertyPanel = lazy(async () => ({
  default: (await import("@/components/property/PropertyPanel")).PropertyPanel,
}));
export const Route = createFileRoute("/")({
  head: () =>
    publicPageHead(
      "/",
      "Free Erf Search & Property Report South Africa | Easy Erf",
      "Find an erf by number or address on a satellite map, compare plots and open a free instant property report. Order a human-reviewed investigation for R999.",
    ),
  component: AtlasHome,
});

function selectionPointForParcel(parcel: IndexedOfficialParcel): [number, number] | null {
  if (parcel.centroid) return [parcel.centroid.lng, parcel.centroid.lat];
  const lng = Number(
    parcel.properties.TAG_X ?? parcel.properties.LONGITUDE ?? parcel.properties.lng,
  );
  const lat = Number(
    parcel.properties.TAG_Y ?? parcel.properties.LATITUDE ?? parcel.properties.lat,
  );
  if (Number.isFinite(lng) && Number.isFinite(lat)) return [lng, lat];
  return null;
}

function geometryBounds(geometry: Geometry | null): [number, number, number, number] | undefined {
  if (!geometry) return undefined;
  const positions: Array<[number, number]> = [];
  const collect = (value: unknown) => {
    if (!Array.isArray(value)) return;
    if (
      value.length >= 2 &&
      typeof value[0] === "number" &&
      typeof value[1] === "number" &&
      Number.isFinite(value[0]) &&
      Number.isFinite(value[1])
    ) {
      positions.push([value[0], value[1]]);
      return;
    }
    for (const item of value) collect(item);
  };
  collect((geometry as { coordinates?: unknown }).coordinates);
  if (!positions.length) return undefined;
  let west = positions[0][0];
  let south = positions[0][1];
  let east = positions[0][0];
  let north = positions[0][1];
  for (const [lng, lat] of positions) {
    west = Math.min(west, lng);
    east = Math.max(east, lng);
    south = Math.min(south, lat);
    north = Math.max(north, lat);
  }
  return [west, south, east, north];
}

function AtlasHome() {
  const { user, loading } = useAuth();
  if (loading)
    return (
      <main className="grid min-h-dvh place-items-center bg-[#0D1B2A] px-6 text-white">
        <div className="max-w-lg text-center">
          <h1 className="text-2xl font-semibold">
            Find an erf and check property details in South Africa
          </h1>
          <p className="mt-3 text-sm text-slate-200">
            Search the satellite map, save and compare plots, view free property reports or choose a
            R999 human-reviewed investigation.
          </p>
          <nav
            aria-label="Property research resources"
            className="mt-4 flex flex-wrap justify-center gap-4 text-sm underline"
          >
            <a href="/how-it-works">Property buying guide</a>
            <a href="/faq">Erf and zoning questions</a>
            <a href="/pricing">R999 investigation</a>
          </nav>
          <p role="status" className="mt-6 text-sm">
            Preparing the map…
          </p>
        </div>
      </main>
    );
  // Retained map state from another account is not deliberate selection.
  // Remount also invalidates pending map callbacks and selection lifetimes.
  return <AccountPropertyMap key={user?.id ?? "signed-out"} userId={user?.id ?? null} />;
}

function AccountPropertyMap({ userId }: { userId: string | null }) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [closeView, setCloseView] = useState(false);
  const [pick, setPick] = useState<PlotPick | null>(null);
  const [reloadParcels, setReloadParcels] = useState(0);
  const sample = useRef<HTMLDialogElement>(null);
  const hasMap = Boolean(import.meta.env.VITE_MAPBOX_ACCESS_TOKEN);
  useEffect(() => {
    if (hasMap) {
      stage("visit");
      stage("map_open");
    }
  }, [hasMap]);
  const resetPick = useCallback(() => {
    setPick(null);
    setLocateRequestId(0);
    setLocateMessage(null);
  }, []);
  const pickPlot = useCallback((result: PlotPick) => {
    setPick(result);
    setLocateRequestId(0);
    setLocateMessage(null);
    if (result.kind === "plot") {
      setAddressSearchTarget(null);
      setSearchHighlight(null);
      setSearchHighlightStatus("idle");
    }
  }, []);
  const [entry, setEntry] = useState<SearchStart | "map" | null>(null);
  const [desktopSearchOpen, setDesktopSearchOpen] = useState(false);
  const [selectedOfficial, setSelectedOfficial] = useState<OfficialFeatureSelection | null>(null);
  useEffect(() => {
    const restore = () => {
      const location = readPropertyJourneyLocation(userId);
      resetPick();
      setAddressSearchTarget(null);
      setSelectedOfficial(location?.selection ?? null);
      setSelectedId(null);
    };
    restore();
    window.addEventListener("popstate", restore);
    return () => window.removeEventListener("popstate", restore);
  }, [userId, resetPick]);
  useEffect(() => {
    if (!selectedOfficial || hasParcelBoundary(selectedOfficial.geometry)) return;
    let active = true;
    const selection = selectedOfficial;
    if (readPropertyJourneyLocation(userId)?.parcelId !== buildSelectedOfficialParcelId(selection))
      return;
    void loadSelectedParcelBoundary(selection).then((geometry) => {
      if (!active || !geometry) return;
      const hydrated = { ...selection, geometry };
      setSelectedOfficial((current) => (current === selection ? hydrated : current));
      // Enrich only the current entry, retaining Guided position and router state.
      const location = readPropertyJourneyLocation(userId);
      if (
        location?.parcelId === buildSelectedOfficialParcelId(selection) &&
        location.selection &&
        !hasParcelBoundary(location.selection.geometry)
      ) {
        writePropertyJourneyLocation(
          { ...location, selection: { ...location.selection, geometry } },
          true,
        );
      }
    });
    return () => {
      active = false;
    };
  }, [selectedOfficial, userId]);
  const [requestedOfficialParcel, setRequestedOfficialParcel] =
    useState<OfficialParcelReopenRequest | null>(null);
  const [officialReopenStatus, setOfficialReopenStatus] =
    useState<OfficialReopenResolutionStatus>("idle");
  const [demoMode, setDemoMode] = useState(false);
  const [showTestGeometry, setShowTestGeometry] = useState(false);
  const [debugReopenEnabled, setDebugReopenEnabled] = useState(false);
  const [debugSearchParams, setDebugSearchParams] = useState<Record<string, string | null>>({});
  const [mapDebugStatus, setMapDebugStatus] = useState<MapDebugStatus | null>(null);
  const [locateRequestId, setLocateRequestId] = useState(0);
  const [locateMessage, setLocateMessage] = useState<string | null>(null);
  const [officialFeatures, setOfficialFeatures] = useState<OfficialParcelFeature[]>([]);
  const [addressSearchTarget, setAddressSearchTarget] = useState<AddressMapTarget | null>(null);
  const [searchHighlight, setSearchHighlight] = useState<SearchHighlightOfficialParcel | null>(
    null,
  );
  const [searchHighlightStatus, setSearchHighlightStatus] = useState<SearchHighlightStatus>("idle");
  const [officialStatus, setOfficialStatus] = useState<OfficialLayerStatus>({
    csg: { state: "loading", count: 0 },
    kouga: { state: "loading", count: 0 },
  });
  useEffect(() => {
    if (typeof window === "undefined") return;
    const savedDemoMode = window.localStorage.getItem("pa.demoMode") === "1";
    setDemoMode(savedDemoMode);
    if (savedDemoMode) setLayers(DEMO_LAYERS);
    // Test geometry is only togglable from /admin/public-data-debug. Never on by default.
    setShowTestGeometry(window.localStorage.getItem("pa.testGeometry") === "1");
    const search = window.location.search;
    const params = new URLSearchParams(search);
    setDebugReopenEnabled(params.get("debugReopen") === "1");
    setDebugSearchParams({
      officialParcel: params.get("officialParcel"),
      fromSaved: params.get("fromSaved"),
      lat: params.get("lat"),
      lng: params.get("lng"),
      zoom: params.get("zoom"),
      debugReopen: params.get("debugReopen"),
    });
    const parcel = new URLSearchParams(search).get("parcel");
    if (parcel && getProperty(parcel)) setSelectedId(parcel);
    const officialRequest = parseOfficialParcelReopenSearch(search);
    setRequestedOfficialParcel(officialRequest);
    setOfficialReopenStatus(officialRequest ? "searching" : "idle");
  }, []);
  const [filters] = useState<Filters>(DEFAULT_FILTERS);
  const [layers, setLayers] = useState<MapLayers>(DEFAULT_LAYERS);
  const [mapStyle, setMapStyle] = useState<MapStyleId>("satellite");

  // Demo Mode is no longer exposed in the public map UI. It remains available via
  // /admin/public-data-debug and is restored from localStorage for admins who set it.
  void setDemoMode;

  const clearSavedReopenUrl = useCallback(() => {
    if (typeof window === "undefined") return;
    const nextSearch = clearSavedOfficialReopenSearch(window.location.search);
    const nextUrl = `${window.location.pathname}${nextSearch}${window.location.hash}`;
    window.history.replaceState(window.history.state, "", nextUrl);
  }, []);

  const clearSavedReopenState = useCallback(() => {
    setRequestedOfficialParcel(null);
    setOfficialReopenStatus("idle");
    clearSavedReopenUrl();
  }, [clearSavedReopenUrl]);

  const handleMapSelect = useCallback(
    (id: string | null) => {
      setSelectedId(id);
      if (id) {
        resetPick();
        setAddressSearchTarget(null);
        setSelectedOfficial(null);
        setSearchHighlight(null);
        setSearchHighlightStatus("idle");
        clearSavedReopenState();
      }
    },
    [clearSavedReopenState, resetPick],
  );

  const handleOfficialSelect = useCallback(
    (sel: OfficialFeatureSelection | null) => {
      resetPick();
      setSelectedOfficial(sel);
      writePropertyJourneyLocation({
        userId,
        selection: sel,
        parcelId: sel ? buildSelectedOfficialParcelId(sel) : null,
        tab: sel ? resolvePropertyEntryTab(window.location.search) : "overview",
        stepId: null,
      });
      if (sel) {
        setAddressSearchTarget(null);
        setSelectedId(null);
        setSearchHighlight(null);
        setSearchHighlightStatus("idle");
        setRequestedOfficialParcel(null);
        setOfficialReopenStatus("resolved");
        clearSavedReopenUrl();
      }
    },
    [clearSavedReopenUrl, userId, resetPick],
  );

  const selected = selectedId ? (getProperty(selectedId) ?? null) : null;
  useEffect(() => {
    if (!requestedOfficialParcel || selectedOfficial) return;
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 12000);
    void reopenSavedParcel(requestedOfficialParcel.id, controller.signal).then((selection) => {
      if (!controller.signal.aborted && selection) handleOfficialSelect(selection);
    });
    return () => {
      controller.abort();
      window.clearTimeout(timeout);
    };
  }, [requestedOfficialParcel, selectedOfficial, handleOfficialSelect]);
  const officialParcelIndex = useMemo(
    () => buildOfficialParcelIndex(officialFeatures),
    [officialFeatures],
  );
  const showOfficialReopenCard = Boolean(requestedOfficialParcel && !selectedOfficial);
  const officialReopenTarget = useMemo(() => {
    if (requestedOfficialParcel?.lng === undefined || requestedOfficialParcel.lat === undefined) {
      return null;
    }
    return {
      lng: requestedOfficialParcel.lng,
      lat: requestedOfficialParcel.lat,
      zoom: requestedOfficialParcel.zoom ?? 17,
    };
  }, [requestedOfficialParcel]);

  const filterFn = useMemo(() => {
    return (p: Property) => {
      if (filters.types.length && !filters.types.includes(p.type)) return false;
      if (filters.beachfrontOnly && !p.features.beachfront) return false;
      if (filters.oceanViewOnly && !p.features.oceanView) return false;
      if (filters.largeErfOnly && !p.features.largeErf) return false;
      if (filters.cornerLotOnly && !p.features.cornerLot) return false;
      if (filters.minInvestorScore && p.scores.investor < filters.minInvestorScore) return false;
      if (filters.minDevelopmentScore && p.scores.development < filters.minDevelopmentScore)
        return false;
      if (filters.ownership.length && !filters.ownership.includes(p.ownership.type)) return false;
      const lastYear = new Date(p.sales[0].date).getFullYear();
      if (filters.recentSalesOnly && 2026 - lastYear > 1) return false;
      if (filters.longHeldOnly && 2026 - lastYear < 10) return false;
      return true;
    };
  }, [filters]);

  const handleOfficialSearchPick = useCallback(
    (result: PropertySearchResult) => {
      const parcel = result.parcel;
      if (!parcel) return;
      const lngLat = selectionPointForParcel(parcel);
      if (!lngLat) return;
      setSelectedId(null);
      setAddressSearchTarget(null);
      handleOfficialSelect({
        source: parcel.sourceLabel as OfficialFeatureSelection["source"],
        layer: parcel.layer as OfficialFeatureSelection["layer"],
        properties: parcel.properties,
        geometry:
          parcel.geometry ??
          officialParcelIndex.find((loaded) => loaded.id === parcel.id)?.geometry ??
          null,
        lngLat,
      });

      setRequestedOfficialParcel(null);
      setOfficialReopenStatus("resolved");
      clearSavedReopenUrl();
    },
    [clearSavedReopenUrl, handleOfficialSelect, officialParcelIndex],
  );

  const handleOfficialSearchHighlight = useCallback(
    (result: PropertySearchResult) => {
      const parcel = result.parcel;
      if (!parcel) return;
      const lngLat = selectionPointForParcel(parcel);
      if (!lngLat) return;
      resetPick();
      setSelectedId(null);
      setSelectedOfficial(null);
      setRequestedOfficialParcel(null);
      setOfficialReopenStatus("idle");
      setAddressSearchTarget(null);
      if (parcel.layer === "csg-parcels")
        setLayers((current) => (current.csgParcels ? current : { ...current, csgParcels: true }));
      setSearchHighlightStatus("searching");
      setSearchHighlight({
        id: parcel.id,
        title: result.title,
        confidence: result.confidence,
        layer: parcel.layer,
        properties: parcel.properties,
        lngLat,
        lpi: parcel.lpi,
        parcelKey: parcel.parcelKey,
        erf: parcel.erf,
        portion: parcel.portion,
        town: parcel.town,
        municipality: parcel.municipality,
        province: parcel.province,
        bounds: geometryBounds(parcel.geometry),
      });
    },
    [resetPick],
  );

  const handleLogoHomeClick = useCallback(() => {
    resetPick();
    setEntry(null);
    setDesktopSearchOpen(false);
    setSelectedId(null);
    setSelectedOfficial(null);
    setRequestedOfficialParcel(null);
    setOfficialReopenStatus("idle");
    setSearchHighlight(null);
    setSearchHighlightStatus("idle");
    setAddressSearchTarget(null);
    clearSavedReopenUrl();
  }, [clearSavedReopenUrl, resetPick]);

  const handleSearchOpen = useCallback((open: boolean) => {
    if (open) {
      setPick(null);
      setLocateRequestId(0);
      setLocateMessage(null);
    }
    setDesktopSearchOpen(open);
  }, []);

  const headerSubtitle = (
    <span className="inline-flex items-center gap-2 tracking-tight">
      <span className="font-semibold text-white">Find a plot. Check its erf number.</span>
      <span className="text-white/55">Coverage varies by area.</span>
    </span>
  );

  useEffect(() => {
    if (selectedOfficial) stage("property_open");
  }, [selectedOfficial]);
  const showIntro =
    !hasMap &&
    !userId &&
    !entry &&
    !selected &&
    !selectedOfficial &&
    !requestedOfficialParcel &&
    !debugReopenEnabled &&
    !demoMode &&
    !showTestGeometry;
  const mobileSearchOpen = desktopSearchOpen;
  if (showIntro) return <BuyerHome start={setEntry} />;
  const browsing = !selected && !selectedOfficial && !showOfficialReopenCard;
  const picked = browsing && !demoMode && pick?.kind === "plot" && layers.csgParcels ? pick : null;
  const csg = officialStatus.csg;
  const plotNotice =
    csg.state === "failed"
      ? "Plot outlines unavailable."
      : csg.state === "empty"
        ? csg.message?.startsWith("Zoom")
          ? "Zoom in for plot outlines."
          : "No plot outlines here. Try searching by erf."
        : csg.state === "off"
          ? "Turn on CSG parcels in Layers to pick a plot."
          : csg.state === "test"
            ? "Test geometry only."
            : pick?.kind === "unclear"
              ? "Unclear boundary. Tap well inside one plot or search by erf."
              : pick?.kind === "outside"
                ? "No plot selected. Tap inside an outline."
                : csg.state === "imported"
                  ? "Imported outlines. Check against current records."
                  : null;
  return (
    <div
      className={cn(
        "relative h-dvh w-full overflow-hidden bg-background",
        picked
          ? "max-md:[&_.mapboxgl-ctrl-bottom-right]:bottom-[min(45dvh,14rem)]! max-md:[&_.mapboxgl-ctrl-bottom-left]:bottom-[min(45dvh,14rem)]!"
          : "max-md:[&_.mapboxgl-ctrl-bottom-right]:bottom-32! max-md:[&_.mapboxgl-ctrl-bottom-left]:bottom-32!",
      )}
    >
      <WorkspaceCloudSync
        userId={userId}
        parcelId={selectedOfficial ? buildSelectedOfficialParcelId(selectedOfficial) : selectedId}
      />
      <h1 className="sr-only">{BRAND.site} - Map-based property intelligence for South Africa</h1>
      <Suspense
        fallback={
          <p
            role="status"
            className="absolute inset-0 grid place-items-center bg-[#eff5f1] text-sm font-semibold text-[#112d40]"
          >
            Preparing the map…
          </p>
        }
      >
        <MapCanvas
          selectedId={selectedId}
          onSelect={handleMapSelect}
          filterFn={filterFn}
          layers={layers}
          mapStyle={mapStyle}
          showTestGeometry={showTestGeometry}
          onSelectOfficial={handleOfficialSelect}
          onFrameStreet={resetPick}
          onPlotScaleChange={setCloseView}
          onPickPlot={browsing && !demoMode && !desktopSearchOpen ? pickPlot : undefined}
          pickedGeometry={picked?.parcel.geometry}
          reloadParcels={reloadParcels}
          onOfficialStatus={setOfficialStatus}
          officialReopenTarget={officialReopenTarget}
          officialReopenRequest={requestedOfficialParcel}
          onOfficialReopenStatus={setOfficialReopenStatus}
          onDebugStatus={debugReopenEnabled ? setMapDebugStatus : undefined}
          locateRequestId={locateRequestId}
          onLocateResult={setLocateMessage}
          onOfficialFeaturesChange={setOfficialFeatures}
          addressSearchTarget={addressSearchTarget}
          searchHighlightOfficialParcel={searchHighlight}
          onSearchHighlightStatus={setSearchHighlightStatus}
        />
      </Suspense>
      <TopNav
        signInHref={`/auth?redirect=${encodeURIComponent(
          buildSavedParcelMapHref(
            selectedOfficial
              ? buildSelectedOfficialParcelId(selectedOfficial)
              : (picked?.parcel.id ?? selectedId),
            selectedOfficial
              ? { lng: selectedOfficial.lngLat[0], lat: selectedOfficial.lngLat[1], zoom: 18 }
              : picked
                ? { ...picked.parcel.centroid, zoom: 18 }
                : {},
          ),
        )}`}
        onLogoClick={handleLogoHomeClick}
        center={
          <SearchBar
            initial={entry && entry !== "map" ? entry : undefined}
            officialParcels={officialParcelIndex}
            onOpenOfficialWorkbench={handleOfficialSearchPick}
            onHighlightOfficialFromSearch={handleOfficialSearchHighlight}
            onLocateAddress={(pin) => {
              handleOfficialSelect(null);
              setSelectedId(null);
              clearSavedReopenState();
              setSearchHighlight(null);
              setSearchHighlightStatus("idle");
              setAddressSearchTarget(pin);
            }}
            onOpenChange={handleSearchOpen}
          />
        }
        subtitle={headerSubtitle}
      />

      {picked && !desktopSearchOpen && (
        <div className="absolute bottom-[calc(env(safe-area-inset-bottom)+0.75rem)] left-1/2 z-20 max-h-[44dvh] w-[min(94vw,29rem)] -translate-x-1/2 overflow-auto rounded-2xl shadow-panel md:bottom-6 md:max-h-[55dvh] [@media(max-height:500px)]:left-3 [@media(max-height:500px)]:w-[min(32vw,18rem)] [@media(max-height:500px)]:translate-x-0 [@media(max-height:500px)]:max-h-[calc(100dvh-7.5rem)]">
          <PlotCard
            parcel={picked.parcel}
            saveAction={
              <MapPlotSave
                key={`${userId}:${picked.parcel.id}`}
                owner={userId}
                parcel={picked.parcel}
              />
            }
            onClose={() => setPick(null)}
            onContinue={() => {
              handleOfficialSelect({
                source: "Chief Surveyor-General",
                layer: "csg-parcels",
                properties: picked.parcel.properties,
                geometry: picked.parcel.geometry,
                lngLat: picked.point,
              });
            }}
          />
        </div>
      )}
      {browsing && !picked && !searchHighlight && (
        <div
          className={cn(
            "pointer-events-auto absolute bottom-[calc(env(safe-area-inset-bottom)+0.75rem)] left-1/2 z-20 w-[min(94vw,32rem)] -translate-x-1/2 rounded-2xl border border-white/40 bg-white/95 p-2.5 shadow-panel backdrop-blur md:bottom-7 md:w-[min(94vw,40rem)] md:rounded-3xl md:p-4 md:[@media(max-height:500px)]:bottom-3",
            mobileSearchOpen && "max-md:hidden",
            desktopSearchOpen && "md:[@media(max-height:500px)]:hidden",
          )}
        >
          <div className="mb-2 flex items-center justify-between gap-2 px-1">
            <p
              role="status"
              className="text-[13px] font-bold leading-tight tracking-tight text-[#112a3b] sm:text-base"
            >
              {addressSearchTarget
                ? "Location pin only. Tap an outline."
                : !layers.csgParcels
                  ? "Search by erf number or address"
                  : closeView
                    ? "Tap a plot to see its erf number"
                    : "Tap an area to zoom in"}
            </p>
            <button
              type="button"
              onClick={() => {
                stage("preview");
                sample.current?.showModal();
              }}
              className="shrink-0 text-xs font-semibold text-[#116456] underline underline-offset-4 sm:text-sm"
            >
              See example
            </button>
          </div>
          <div
            className="grid grid-cols-2 gap-2"
            title="Do it yourself, or let Easy Erf do the investigation for you."
          >
            <button
              type="button"
              onClick={() => window.dispatchEvent(new Event("easy-erf:start-self-review"))}
              className="inline-flex min-h-11 items-center justify-center rounded-full border border-slate-200 bg-slate-100 px-2 py-2.5 text-xs font-semibold text-[#0d1b2a] hover:bg-slate-200 sm:px-5 sm:text-sm"
            >
              Investigate it myself
            </button>
            <Link
              to="/pricing"
              className="inline-flex min-h-11 items-center justify-center rounded-full bg-[#ff7418] px-2 py-2.5 text-xs font-bold text-[#0d1b2a] hover:bg-[#ff893c] sm:px-5 sm:text-sm"
            >
              Do it for me · R999
            </Link>
          </div>
        </div>
      )}
      <dialog
        ref={sample}
        className="m-auto max-h-[90dvh] w-[min(94vw,43rem)] overscroll-contain rounded-3xl bg-[#f3f6f3] text-[#0d2335] backdrop:bg-[#081d2a]/70"
        aria-label="Example property check"
      >
        <div className="sticky top-0 z-10 flex items-center justify-between bg-white px-4 py-2 shadow-sm">
          <strong>Before you make an offer</strong>
          <button
            className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold"
            onClick={() => sample.current?.close()}
          >
            Back to map <X size={18} />
          </button>
        </div>
        <div className="space-y-4 p-4">
          <StandExample />
          <SampleReport />
          <Link
            to="/pricing"
            className="block rounded-xl bg-[#0d2335] p-3 text-center font-semibold text-white"
          >
            What the R999 review covers
          </Link>
        </div>
      </dialog>
      {debugReopenEnabled && (
        <DebugReopenPanel
          searchParams={debugSearchParams}
          mapStatus={mapDebugStatus}
          reopenStatus={officialReopenStatus}
        />
      )}

      {searchHighlight && browsing && !desktopSearchOpen && (
        <div className="absolute bottom-6 left-1/2 z-20 flex w-[min(92vw,26rem)] -translate-x-1/2 items-center justify-between rounded-2xl bg-white p-3 text-sm shadow-panel">
          <p role="status">
            {searchHighlightStatus === "highlighted"
              ? searchHighlight.title +
                " highlighted. Tap inside the orange outline, then choose Save plot."
              : searchHighlightStatus === "fallback"
                ? searchHighlight.confidence === "exact_official_match"
                  ? "Outline unavailable. Exact match in the search results."
                  : "Outline unavailable. Check the identity in the search results."
                : "Finding " + searchHighlight.title + " on the map…"}
          </p>
          <button
            className="grid size-11 shrink-0 place-items-center"
            aria-label="Clear highlight"
            onClick={() => {
              setSearchHighlight(null);
              setSearchHighlightStatus("idle");
            }}
          >
            <X size={18} />
          </button>
        </div>
      )}
      {hasMap && browsing && !desktopSearchOpen && (
        <div className="pointer-events-none absolute inset-x-0 top-[calc(env(safe-area-inset-top)+8.75rem)] z-20 flex flex-col items-center gap-2 px-3 sm:top-[calc(env(safe-area-inset-top)+10.5rem)] md:top-[6.25rem] md:px-4">
          <div className="pointer-events-auto flex w-full max-w-[18rem] items-center justify-center gap-2 overflow-visible sm:w-auto sm:max-w-none">
            <button
              type="button"
              onClick={() => {
                setPick(null);
                setSearchHighlight(null);
                setSearchHighlightStatus("idle");
                setLocateMessage(null);
                setAddressSearchTarget(null);
                setLocateRequestId((value) => value + 1);
              }}
              className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-full border border-white/20 bg-[#0D1B2A]/95 px-4 py-2 text-sm font-semibold text-white shadow-lg backdrop-blur-xl hover:bg-[#17475b]"
            >
              <LocateFixed className="h-4 w-4 text-[#ff873e]" />
              Locate me
            </button>
            <LayerSwitcher
              layers={layers}
              onLayersChange={(next) => {
                resetPick();
                setLayers(next);
              }}
              style={mapStyle}
              onStyleChange={(next) => {
                resetPick();
                setMapStyle(next);
              }}
              officialStatus={officialStatus}
            />
          </div>
          {!demoMode && !picked && (
            <div
              role="status"
              className="max-w-md space-y-1 rounded-2xl bg-[#0D1B2A]/85 px-3 py-1.5 text-center text-xs leading-snug font-medium text-white shadow-lg backdrop-blur-sm [@media(max-height:500px)]:absolute [@media(max-height:500px)]:right-3 [@media(max-height:500px)]:max-w-[28vw]"
            >
              {locateMessage && <p>{locateMessage}</p>}
              {plotNotice && (
                <div className="pointer-events-auto flex items-center justify-center gap-2">
                  <span>{plotNotice}</span>
                  {csg.state === "failed" && (
                    <button
                      onClick={() => {
                        setPick(null);
                        setReloadParcels((n) => n + 1);
                      }}
                      className="min-h-7 font-bold text-[#ffb583] underline"
                    >
                      Retry
                    </button>
                  )}
                </div>
              )}
              {!plotNotice && !locateMessage && !searchHighlight && (
                <>
                  {csg.state === "loaded" && (
                    <p className="hidden gap-3 text-[11px] font-semibold md:flex [@media(max-height:500px)]:hidden">
                      <span className="text-emerald-300">CSG parcels loaded: {csg.count}</span>
                      {officialStatus.kouga.state === "loaded" ? (
                        <span>Kouga zoning areas loaded: {officialStatus.kouga.count}</span>
                      ) : ["empty", "failed"].includes(officialStatus.kouga.state) ? (
                        <span>Kouga zoning unavailable for this view</span>
                      ) : null}
                    </p>
                  )}
                  <p>Park first or ask a passenger.</p>
                </>
              )}
            </div>
          )}
        </div>
      )}

      {showOfficialReopenCard && (
        <div className="pointer-events-auto absolute right-4 top-[13.5rem] z-20 w-[min(92vw,26rem)] rounded-xl border border-border bg-card/95 p-4 shadow-panel backdrop-blur">
          <div className="flex items-start justify-between gap-3">
            <p className="text-sm font-semibold text-foreground">
              {officialReopenStatus === "not-found"
                ? "Could not auto-open saved parcel"
                : "Finding saved official parcel…"}
            </p>
            <button
              type="button"
              onClick={clearSavedReopenState}
              className="rounded-full p-1 text-muted-foreground hover:bg-muted"
              aria-label="Dismiss saved official parcel helper"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <p className="mt-1 text-[11px] leading-snug text-muted-foreground">
            {officialReopenStatus === "not-found"
              ? officialReopenTarget
                ? "The map is near the saved plot. Dismiss this card and check the outline."
                : "Dismiss this card and search for the saved erf and township."
              : "We are matching the saved parcel to the official map outline."}
          </p>
          <div className="mt-3 space-y-1 rounded-xl bg-muted/60 p-3 text-[11px]">
            {requestedOfficialParcel?.title && (
              <div className="font-semibold text-foreground">{requestedOfficialParcel.title}</div>
            )}
            <div className="flex flex-wrap gap-x-2 gap-y-1 text-muted-foreground">
              {requestedOfficialParcel?.erf && <span>Erf {requestedOfficialParcel.erf}</span>}
              {requestedOfficialParcel?.portion && (
                <span>Portion {requestedOfficialParcel.portion}</span>
              )}
              {requestedOfficialParcel?.municipality && (
                <span>{requestedOfficialParcel.municipality}</span>
              )}
              {requestedOfficialParcel?.province && <span>{requestedOfficialParcel.province}</span>}
            </div>
            <div className="break-all font-mono text-[10px] text-muted-foreground">
              {requestedOfficialParcel?.id}
            </div>
          </div>
          <p className="mt-2 text-[10px] leading-snug text-muted-foreground">
            {officialReopenStatus === "not-found"
              ? "No geometry has been fabricated."
              : "No geometry has been fabricated. The live dossier will open if a matching official feature is found."}
          </p>
        </div>
      )}

      <Suspense
        fallback={
          <p
            role="status"
            className="absolute inset-0 z-[80] grid place-items-center bg-white text-sm"
          >
            Opening property details…
          </p>
        }
      >
        {selectedOfficial ? (
          <OfficialParcelPanel
            selection={selectedOfficial}
            onClose={() => handleOfficialSelect(null)}
          />
        ) : (
          selected && <PropertyPanel property={selected} onClose={() => setSelectedId(null)} />
        )}
      </Suspense>
      <Toaster position="top-center" />
    </div>
  );
}

function DebugReopenPanel({
  searchParams,
  mapStatus,
  reopenStatus,
}: {
  searchParams: Record<string, string | null>;
  mapStatus: MapDebugStatus | null;
  reopenStatus: OfficialReopenResolutionStatus;
}) {
  const yesNo = (value: boolean | undefined) =>
    value === undefined ? "unknown" : value ? "yes" : "no";
  const paramRows = ["officialParcel", "fromSaved", "lat", "lng", "zoom", "debugReopen"];

  return (
    <div className="pointer-events-auto absolute bottom-4 left-4 z-50 w-[min(94vw,28rem)] rounded-xl border-4 border-red-500 bg-black p-4 font-mono text-xs text-white shadow-2xl">
      <div className="text-base font-black uppercase tracking-wide text-red-300">
        EASY ERF DEBUG BUILD
      </div>
      <div className="mt-1 text-sm font-bold text-accent">Build label: saved-reopen-debug-v1</div>

      <div className="mt-3 font-bold text-red-200">Current URL search params:</div>
      <dl className="mt-1 grid grid-cols-[8rem_1fr] gap-x-2 gap-y-1">
        {paramRows.map((key) => (
          <Fragment key={key}>
            <dt className="text-slate-300">{key}</dt>
            <dd className="break-all text-white">{searchParams[key] ?? "(missing)"}</dd>
          </Fragment>
        ))}
      </dl>

      <div className="mt-3 font-bold text-red-200">Map status:</div>
      <dl className="mt-1 grid grid-cols-[10rem_1fr] gap-x-2 gap-y-1">
        <dt className="text-slate-300">map loaded</dt>
        <dd>{yesNo(mapStatus?.mapLoaded)}</dd>
        <dt className="text-slate-300">CSG source exists</dt>
        <dd>{yesNo(mapStatus?.csgSourceExists)}</dd>
        <dt className="text-slate-300">CSG layer exists</dt>
        <dd>{yesNo(mapStatus?.csgLayerExists)}</dd>
        <dt className="text-slate-300">Kouga source exists</dt>
        <dd>{yesNo(mapStatus?.kougaSourceExists)}</dd>
        <dt className="text-slate-300">Kouga layer exists</dt>
        <dd>{yesNo(mapStatus?.kougaLayerExists)}</dd>
      </dl>

      <div className="mt-3 font-bold text-red-200">Saved reopen status:</div>
      <div className="mt-1 text-lg font-black text-lime-300">{reopenStatus}</div>
    </div>
  );
}
