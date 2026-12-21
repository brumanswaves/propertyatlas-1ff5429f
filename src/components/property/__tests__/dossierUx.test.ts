import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(path, "utf8");

describe("official dossier UX guardrails", () => {
  it("keeps the map homepage hero readable and removes public demo search results", () => {
    const home = read("src/routes/index.tsx");
    const search = read("src/components/map/SearchBar.tsx");
    const autocomplete = read("src/lib/search/addressAutocomplete.ts");
    const nav = read("src/components/layout/TopNav.tsx");

    expect(home).toContain("BRAND.site");
    expect(nav).toContain("Easy Erf");
    expect(home).toContain("Find a plot. Check its erf number.");
    expect(home).toContain("Coverage varies by area.");
    expect(home).toContain("Tap a plot to see its erf number");
    expect(home).not.toContain("Every erf. All the facts.");
    expect(home).toContain("officialParcels={officialParcelIndex}");
    expect(home).toContain("onOpenOfficialWorkbench={handleOfficialSearchPick}");
    expect(home).toContain("onHighlightOfficialFromSearch={handleOfficialSearchHighlight}");
    expect(home).toContain("addressSearchTarget={addressSearchTarget}");
    expect(home).toContain("searchHighlightOfficialParcel={searchHighlight}");
    expect(home).toContain('searchHighlightStatus === "fallback"');
    expect(home).toContain("handleLogoHomeClick");
    expect(home).toContain("onLogoClick={handleLogoHomeClick}");
    expect(home).toContain("setSelectedOfficial(null)");
    expect(home).toContain("setSelectedId(null)");
    expect(home).toContain("headerSubtitle");
    expect(home).not.toContain("max-w-xl rounded-[1.35rem]");
    expect(nav).toContain("fixed inset-x-0 top-0 z-[70]");
    expect(nav).toContain("bg-[#06152A]/85");
    expect(nav).toContain("bg-primary/95");
    expect(nav).toContain("pt-[calc(env(safe-area-inset-top)+0.5rem)]");
    expect(nav).toContain("hidden rounded-xl");
    expect(nav).toContain("center?: ReactNode");
    expect(nav).toContain("mobileCenter?: ReactNode");
    expect(nav).toContain("onLogoClick?: () => void");
    expect(nav).toContain("onClick={onLogoClick}");
    expect(nav).toContain('aria-label="Easy Erf home"');
    expect(nav).toContain("w-[148px]");
    expect(nav).toContain('variant="horizontal"');
    expect(nav).toContain("h-[24px] w-auto");
    expect(nav).toContain("md:h-[26px]");
    expect(nav).toContain("max-w-[1600px]");
    expect(search).toContain("Search address, erf number, suburb, LPI, or parcel key");
    expect(search).toContain("Address Search");
    expect(search).toContain("Erf Search");
    expect(search).toContain("Search by street address or place name.");
    expect(search).toContain("loadPilotParcelRegistry");
    expect(search).toContain("searchPilotParcelRegistry(submittedErfQuery");
    expect(search).toContain("const loaded = searchOfficialParcels(");
    expect(search.indexOf("searchPilotParcelRegistry(submittedErfQuery")).toBeLessThan(
      search.indexOf("const loaded = searchOfficialParcels("),
    );
    expect(search).toContain("mergeOfficialParcelSearchResults(submittedErfQuery");
    expect(search).toContain('p.layer === "csg-parcels"');
    expect(search).toContain("!p.properties.propertyatlas_test_geometry");
    expect(search).toContain('p.properties.propertyatlas_fallback !== "test"');
    expect(search).toContain("The local index is unavailable. Results may be incomplete.");
    expect(search).toContain("The wider search is unavailable.");
    expect(search).toContain("No match in the available records.");
    expect(search).toContain("Highlight erf on map");
    expect(search).toContain("onOpenWorkbench(result)");
    expect(search).toContain("Township / area");
    expect(search).toContain("Erf number");
    expect(search).toContain('aria-label="Portion number"');
    expect(search).toContain("Leave blank if unknown");
    expect(search).toContain("LPI or parcel key");
    expect(search).toContain("Find erf");
    expect(search).toContain("searchOfficialPublicParcelsByIdentity");
    expect(search).toContain("loadedAreaTerms");
    expect(search).toContain("context.townshipOptions");
    const address = read("src/components/map/AddressLookup.tsx");
    const locator = read("src/lib/search/mapLocator.ts");
    expect(search).toContain("<AddressLookup");
    expect(search).toContain("onLocateAddress?.(pin)");
    expect(address).toContain("locateOnMap(submitted, controller.signal)");
    expect(address).toContain("Address lookup is paused.");
    expect(address).toContain("Address lookup is unavailable.");
    expect(address).toContain("Search sends this address to Mapbox to place a temporary pin.");
    expect(address).toContain("Check the erf number, township and portion");
    expect(address).toContain("locate(pin)");
    expect(address).not.toContain("onOpenOfficialWorkbench");
    expect(locator).toContain('VITE_ENABLE_TEMPORARY_LOCATOR === "true"');
    expect(locator).toContain('permanent: "false"');
    expect(locator).toContain('autocomplete: "false"');
    expect(locator).toContain('country: "za"');
    expect(locator).toContain('credentials: "omit"');
    expect(locator).toContain('cache: "no-store"');
    expect(locator).not.toMatch(/localStorage|supabase|VITE_GOOGLE_MAPS_API_KEY/);
    expect(search).toContain("Erf numbers repeat across South Africa");
    expect(search).toContain("confidenceLabel");
    expect(search).toContain("erfResults.length === 0");
    expect(search).toContain("z-[90]");
    expect(search).toContain("max-h-[min(74vh,34rem)]");
    expect(home).toContain("Location pin only. Tap an outline.");
    expect(search).not.toMatch(/national erf search/i);
    expect(search).not.toMatch(/global erf search/i);
    expect(search).not.toContain("PROPERTIES");
    expect(search).not.toContain("Show pilot demo examples");
    expect(search).not.toContain("Hide pilot demo examples");
    expect(search).not.toContain("Optional pilot examples");
    expect(search).not.toContain("Demo records are secondary");
    expect(search).not.toContain("Pilot demo example");
    expect(search).not.toContain("Official parcel search");
    expect(search).not.toContain("Searching inside visible map area");
    expect(autocomplete).toContain("/api/address/suggestions");
    expect(autocomplete).not.toContain("VITE_GOOGLE_MAPS_API_KEY");
    expect(autocomplete).not.toContain("places.googleapis.com");
    expect(autocomplete).toContain("trimmed.length < 3");
    expect(autocomplete).not.toContain("AIza");
    expect(home).not.toContain("<FilterPanel");
    expect(home).not.toContain("<MapLegend");
    expect(home).not.toContain("<FooterMini");
    expect(home).not.toContain("<AddPropertyDialog");
    expect(home).not.toContain("Add property");
    expect(home).not.toContain("onClick={() => setAddOpen(true)}");
    expect(home).not.toContain("showHomeMapStatusCard");
    expect(home).toContain("{browsing && !picked && !searchHighlight && (");
  });

  it("opens exact official search results through the canonical Workbench path", () => {
    const home = read("src/routes/index.tsx");
    const map = read("src/components/map/MapCanvas.tsx");
    const search = read("src/components/map/SearchBar.tsx");
    const resultAction = read("src/components/map/officialSearchResultAction.ts");

    expect(search).toContain("onHighlightOfficialFromSearch");
    expect(search).toContain("onLocateAddress");
    expect(search).toContain("onHighlightOfficialFromSearch?.(result)");
    expect(resultAction).toContain("Boolean(result.parcel)");
    expect(resultAction).toContain("actions.highlightResult(result)");
    expect(resultAction).toContain("shouldOpenOfficialWorkbenchDirectly");
    expect(resultAction).toContain('result.confidence === "exact_official_match"');
    expect(search).toContain("selectOfficialErfResult(selectedResult");
    expect(resultAction).toContain("actions.openOfficialWorkbench(result)");
    expect(search).toContain('role="group"');
    expect(search).not.toContain("event.stopPropagation()");
    expect(search).toContain("onOpenOfficialWorkbench?.(result)");
    expect(home).toContain("handleOfficialSearchHighlight");
    expect(home).toContain("Tap inside the orange outline, then choose Save plot.");
    expect(home).toContain("Outline unavailable. Check the identity in the search results.");
    expect(home).toContain("Outline unavailable. Exact match in the search results.");
    expect(home).not.toContain("nearby official parcel outline");
    expect(map).toContain("searchHighlightOfficialParcel");
    expect(map).toContain("confidence?:");
    expect(map).toContain("findMatchingSearchHighlightFeature");
    expect(map).toContain("searchHighlightMarkerRef");
    expect(map).toContain("map.fitBounds(searchHighlightOfficialParcel.bounds");
    expect(map).toContain(
      "map.setFeatureState({ source: match.layer, id: match.feature.id }, { selected: true })",
    );
    expect(map).not.toContain("onSelectOfficial?.(searchHighlightOfficialParcel");
  });

  it("renders locate me without storing precise user location", () => {
    const home = read("src/routes/index.tsx");
    const map = read("src/components/map/MapCanvas.tsx");

    expect(home).toContain("Locate me");
    expect(home).toContain("top-[calc(env(safe-area-inset-top)+8.75rem)]");
    expect(home).toContain("sm:top-[calc(env(safe-area-inset-top)+10.5rem)]");
    expect(home).toContain("md:top-[6.25rem]");
    expect(home).toContain("w-full max-w-[18rem]");
    expect(home).toContain("sm:w-auto sm:max-w-none");
    expect(home).toContain("overflow-visible");
    expect(home).not.toContain("rounded-2xl border border-[#0D1B2A]/8 bg-[#fbf8f1]/90");
    expect(home).toContain("locateRequestId");
    expect(home).toContain("onLocateResult={setLocateMessage}");
    expect(map).toContain("navigator.geolocation.getCurrentPosition");
    expect(map).toContain(
      "Location permission was not granted. You can still search by address, suburb, erf number, LPI, or parcel key.",
    );
    expect(map).toContain("position.coords.accuracy");
    expect(map).toContain("Location accuracy: about");
    expect(map).toContain("Approximate location. Check the street before picking a plot.");
    expect(map).toContain("map.flyTo({");
    expect(map).toContain("center: lngLat");
    expect(map).not.toContain('localStorage.setItem("userLocation');
    expect(map).not.toContain("supabase.from");
  });

  it("keeps home map controls clean and layers overflow-safe", () => {
    const home = read("src/routes/index.tsx");
    const layers = read("src/components/map/LayerSwitcher.tsx");

    expect(home).toContain("Locate me");
    expect(home).toContain("<LayerSwitcher");
    expect(home).not.toContain("<FilterPanel");
    expect(home).not.toContain("<MapLegend");
    expect(home).not.toContain("<FooterMini");
    expect(home).not.toContain("Add property");
    expect(layers).toContain("relative z-50 shrink-0");
    expect(layers).toContain("items-center justify-center");
    expect(layers).toContain("w-[min(calc(100vw-1rem),20rem)]");
    expect(layers).toContain("overflow-x-hidden");
    expect(layers).toContain("z-[90]");
    expect(layers).toContain("activeLayers");
    expect(layers).not.toContain("min-w-[6.5rem] flex-1 sm:flex-none");
  });

  it("uses the left rail as the only primary workbench navigation", () => {
    const panel = read("src/components/property/OfficialParcelPanel.tsx");

    expect(panel).toContain("fixed inset-0");
    expect(panel).toContain("Workbench rail");
    expect(panel).toContain("Erf Workbench");
    expect(panel).toContain("Back to full map");
    expect(panel).toContain('label: "Investigation"');
    expect(panel).toContain('label: "Property & Sources"');
    expect(panel).toContain('label: "Zoning & Build"');
    expect(panel).toContain('label: "Market"');
    expect(panel).toContain('label: "Strategy"');
    expect(panel).toContain('label: "Documents"');
    expect(panel).toContain('label: "Notes"');
    expect(panel).toContain('label: "Site Potential"');
    expect(panel).toContain('label: "Report"');
    expect(panel).toContain('label: "Local Services"');
    expect(panel.indexOf('label: "Investigation"')).toBeLessThan(panel.indexOf('label: "Market"'));
    expect(panel.indexOf('label: "Site Potential"')).toBeLessThan(panel.indexOf('label: "Market"'));
    expect(panel.indexOf('label: "Market"')).toBeLessThan(panel.indexOf('label: "Strategy"'));
    expect(panel.indexOf('label: "Notes"')).toBeGreaterThan(panel.indexOf("WORKBENCH_NAV_MORE"));
    expect(panel).toContain("WORKBENCH_NAV.map");
    expect(panel).not.toContain("TABS.map");
    expect(panel).not.toContain("Listings & Comps</button>");
    expect(panel).toContain('tab === "research"');
    expect(panel).toContain('view="research"');
    expect(panel).toContain('tab === "listings"');
    expect(panel).toContain('view="listings"');
    expect(panel).toContain('tab === "reports"');
    expect(panel).toContain('view="reports"');
    expect(panel).toContain('tab === "calculators"');
    expect(panel).toContain('view="calculators"');
    expect(panel).toContain('tab === "notes"');
    expect(panel).toContain('view="notes"');
    expect(panel).toContain('tab === "stoep-report"');
    expect(panel).toContain('view="stoep-report"');
    expect(panel).toContain('tab === "local-services"');
  });

  it("shows an interactive selected erf mini map without faking parcel precision", () => {
    const panel = read("src/components/property/OfficialParcelPanel.tsx");

    expect(panel).toContain("Selected erf on the map");
    expect(panel).toContain("SelectedErfMiniMap");
    expect(panel).toContain("new mapboxgl.Map");
    expect(panel).toContain("MINI_MAP_STYLE");
    expect(panel).toContain("map.addControl(new mapboxgl.NavigationControl");
    expect(panel).toContain("cooperativeGestures: true");
    expect(panel).toContain("Interactive selected-erf map for");
    expect(panel).not.toContain("absolute inset-x-3 top-3 rounded-xl bg-white/86");
    expect(panel).toContain("Pan and zoom to view the erf in area context");
    expect(panel).toContain("new mapboxgl.Marker");
    expect(panel).not.toContain("satellite-streets-v12/static");
    expect(panel).not.toContain("Static selected-erf map preview");
    expect(panel).not.toContain("interactive: false");
    expect(panel).toContain("h-64 min-h-[13rem]");
    expect(panel).toContain("Loading interactive selected-erf map");
    expect(panel).toContain("setMapLoaded");
    expect(panel).toContain("mapFailed");
    expect(panel).toContain("Interactive map could not render");
    expect(panel).toContain("Interactive map unavailable");
    expect(panel).toContain("Map context unavailable");
    expect(panel).toContain("Approximate selected-erf context");
    expect(panel).toContain("Approximate map context from selected parcel click");
    expect(panel).toContain("No parcel boundary or GIS precision");
    expect(panel).toContain("Map position is approximate context, not a boundary confirmation.");
    expect(panel).toContain("formatMapCoordinate");
    expect(panel).toContain("formatAreaM2");
    expect(panel).toContain("Google Maps");
    expect(panel).toContain("googleMapsCoordinateUrl");
    expect(panel).toContain("https://www.google.com/maps/@");
    expect(panel).toContain("Back to full map");
    expect(panel).toContain("onBackToMap={handleBackToMap}");
    expect(panel).toContain("map.remove()");
    expect(panel).not.toContain("onSelectOfficial");
  });

  it("adds a real official identity verification workflow before source links", () => {
    const panel = read("src/components/property/OfficialParcelPanel.tsx");

    expect(panel).toContain("Sources and documents");
    expect(panel).toContain("Evidence strength:");
    expect(panel).toContain("Parcel identity");
    expect(panel).toContain("Official identifiers");
    expect(panel).toContain("Map context");
    expect(panel).toContain("Parcel size / area");
    expect(panel).toContain("hasParcelArea ?");
    expect(panel).toContain("Boundary status");
    expect(panel).toContain(
      "Map location available. Check the legal boundary against the survey diagram.",
    );
    expect(panel).toContain("Boundary unconfirmed");
    expect(panel).not.toContain("Boundary shown on map from selected public parcel layer");
    expect(panel).toContain("I checked this source");
    expect(panel).toContain("Identity looks correct");
    expect(panel).toContain("Identity uncertain");
    expect(panel).toContain("Copy parcel identifiers");
    expect(panel).toContain("Copy LPI");
    expect(panel).toContain("Copy parcel key");
    expect(panel).toContain("Copy coordinates");
    expect(panel).toContain("Copy CSG search details");
    expect(panel).toContain("CSG Property Viewer");
    expect(panel).toContain("Kouga Public Map");
    expect(panel).toContain("SG document list");
    expect(panel).toContain("Open SG document list");
    expect(panel.match(/Open SG document list/g) ?? []).toHaveLength(1);
    expect(panel).toContain("download the diagram");
    expect(panel).toContain("SG Diagram / Official Parcel Diagram");
    expect(panel).not.toContain("SG Diagram Evidence");
    expect(panel).not.toContain('name: "SG document list"');
    expect(panel).toContain("The SG diagram is the official parcel diagram / plot map");
    expect(panel).toContain("Upload SG files");
    expect(panel).toContain("multiple");
    expect(panel).toContain(".pdf,.png,.jpg,.jpeg,.tif,.tiff");
    expect(panel).toContain("cloud vault");
    expect(panel).toContain("Not attached");
    expect(panel).toContain(
      "Stored in the private cloud Erf File Vault for this signed-in user and parcel.",
    );
    expect(panel).toContain("User uploaded SG diagram");
    expect(panel).toContain("Open signed file");
    expect(panel).toContain("Remove attachment");
    expect(panel).toContain("is too large for the Erf File Vault");
    expect(panel).toContain("Automatic SG import is not enabled yet");
    expect(panel).toContain("No SG diagram attached yet");
    expect(panel).toContain("SG diagram file saved to the Erf File Vault");
    expect(panel).toContain("SG diagram files saved to the Erf File Vault");
    expect(panel).toContain("Deeds registry guidance");
    expect(panel).toContain("Not opened");
    expect(panel).toContain("Opened");
    expect(panel).toContain("Reviewed");
    expect(panel).toContain("Unavailable");
    expect(panel).toContain("Mark reviewed");
    expect(panel).toContain("Source unavailable");
    expect(panel).toContain("SG document list not available for this erf yet");
    expect(panel).toContain("not a guaranteed per-erf deep link");
    expect(panel).toContain("CSG may open at the national viewer");
    expect(panel).toContain("Use the copied identifiers or coordinates");
    expect(panel).toContain("Official government guidance for deeds registry information");
    expect(panel).toContain("GOVZA_DEEDS_GUIDANCE_URL");
    expect(panel).not.toContain("Open DeedsWeb");
    expect(panel).not.toContain('href=""');
    expect(panel).not.toMatch(/automatic SG document import is enabled|automatically fetch/i);
    expect(panel).toContain("Source layer");
    expect(panel).toContain("Source quality");
    expect(panel).toContain("Township / area");
    expect(panel).toContain("User checked, not legally verified");
    expect(panel).toContain("Recording a check is research");
    expect(panel).toContain("progress, not legal verification");
    expect(panel).toContain('browserScopedParcelKey("identity-check", parcelId, userId)');
    expect(panel).toContain("openedSourceIds");
    expect(panel).toContain("reviewedSourceIds");
    expect(panel).toContain("sgDiagramAttachmentCount");
    expect(panel).toContain("markSourceOpened");
    expect(panel).toContain("markSourceReviewed");
    expect(panel).toContain(
      "window.localStorage.setItem(identityStatusKey(parcelId, userId), nextStatus)",
    );
    expect(panel).toContain("identityStatusToWorkspace");
    expect(panel).toContain("buildWorkbenchPageNextStep");
    expect(panel).toContain("Needs verification");
    expect(panel).toContain("Checked by user");
    expect(panel).toContain("Looks correct, user checked");
    expect(panel).toContain("Uncertain");
    expect(panel).toContain("Selected: I checked this source");
    expect(panel).toContain("Selected: Identity looks correct");
    expect(panel).toContain("Selected: Identity uncertain");
  });

  it("keeps paid providers out of the official identity checklist", () => {
    const panel = read("src/components/property/OfficialParcelPanel.tsx");
    const checklistStart = panel.indexOf("function OfficialIdentityChecklist");
    const checklistEnd = panel.indexOf("function OfficialParcelPanel");
    const checklist = panel.slice(checklistStart, checklistEnd);

    expect(checklist).not.toContain("Lightstone");
    expect(checklist).not.toContain("WinDeed");
    expect(panel).toContain('title: "Paid Reports"');
    expect(panel).toContain("Choose a provider or upload a Lightstone or WinDeed PDF");
  });

  it("clarifies the active workbench section and keeps overview as the only first-read section", () => {
    const panel = read("src/components/property/OfficialParcelPanel.tsx");

    expect(panel).toContain("WORKBENCH_SECTIONS");
    expect(panel).toContain("Current erf file");
    expect(panel).toContain("buildWorkbenchIdentityLine");
    expect(panel).toContain("CSG region:");
    expect(panel).toContain("Municipality:");
    expect(panel).toContain("CSG registration region");
    expect(panel).toContain("CSG township / minor region");
    expect(panel).toContain(
      "Working address is stored separately from the official parcel identity.",
    );
    expect(panel).toContain("Workbench / {activeSection.title}");
    expect(panel).toContain('title: "Investigation"');
    expect(panel).toContain(
      "What Easy Erf found for this erf, what is still unconfirmed, and the best next step.",
    );
    expect(panel).toContain('title: "Official Sources"');
    expect(panel).toContain("Check public records and source links tied to this erf.");
    expect(panel).toContain('title: "Market Evidence"');
    expect(panel).toContain("Build listing, comp, and local market evidence for this erf.");
    expect(panel).toContain('title: "Paid Reports"');
    expect(panel).toContain(
      "Choose a provider or upload a Lightstone or WinDeed PDF.",
    );
    expect(panel).toContain('title: "Strategy Lab"');
    expect(panel).toContain(
      "Run the numbers before deciding whether to buy, hold, flip, or build.",
    );
    expect(panel).toContain('title: "Notes"');
    expect(panel).toContain("Capture your research, questions, and decision notes.");
    expect(panel).toContain('title: "Easy Erf Report"');
    expect(panel).toContain("Assemble the final report from saved identity");
    expect(panel).toContain("expertWorkspaceOpen && (");
    expect(panel).toContain("<PropertyFirstRead");
    expect(panel).toContain('const isOverview = tab === "overview"');
    expect(panel).toContain("resolvePropertyEntryTab(window.location.search)");
    expect(panel).toContain("onInvestigate={returnToGuidedInvestigation}");
    expect(panel).toContain('onOpenExpertTools={() => openExpertWorkspace("research")}');
    expect(panel).toContain("<InvestigationHome");
    expect(panel).toContain("parcel={normalizedParcel}");
    expect(panel).toContain("workspaceState={workspaceState}");
    expect(panel).toContain("onSelectView={(view");
    expect(panel).toContain("{activeSection.guidance}");
    expect(panel).not.toContain("guidanceTitle");
    expect(panel).not.toContain("Comp-building guidance");
    expect(panel).not.toContain("Paid report guidance");
    expect(panel).not.toContain("Source-check guidance");
    expect(panel).toContain("{isInvestigation ? (");
  });

  it("keeps mobile official parcel close and save controls visible", () => {
    const panel = read("src/components/property/OfficialParcelPanel.tsx");

    expect(panel).toContain("h-[100dvh]");
    expect(panel).toContain("max-md:pt-[calc(env(safe-area-inset-top)+0.5rem)]");
    expect(panel).toContain("Save erf");
    expect(panel).toContain("Back to map");
    expect(panel).toContain("Back to full map");
    expect(panel).toContain("Mobile Workbench navigation");
    expect(panel).toContain("mobile-workbench-nav");
    expect(panel).toContain("overflow-x-auto");
    expect(panel).toContain("onClick={() => selectWorkbenchTab(item.id)}");
    expect(panel).toContain('aria-current={active ? "page" : undefined}');
    expect(panel).toContain("workspaceState.saved");
    expect(panel).toContain("Unsaved changes");
    expect(panel).toContain("Draft saved");
    expect(panel).toContain("Save draft on this device");
    expect(panel).toContain("handleBackToMap");
    expect(panel).toContain("min-h-11");
    expect(panel).toContain("sticky top-0 z-30");
  });

  it("keeps dossier saving separate from the saved-property bookmark", () => {
    const panel = read("src/components/property/OfficialParcelPanel.tsx");
    const dossierSaveStart = panel.indexOf("function saveErfFile()");
    const dossierSaveEnd = panel.indexOf("async function shareErfFile()", dossierSaveStart);
    const dossierSave = panel.slice(dossierSaveStart, dossierSaveEnd);
    const headerStart = panel.indexOf(
      '<div className="flex shrink-0 items-center justify-end gap-1.5 md:max-w-full md:flex-wrap md:gap-2">',
    );
    const headerEnd = panel.indexOf("{expertWorkspaceOpen ?", headerStart);
    const headerActions = panel.slice(headerStart, headerEnd);

    expect(dossierSave).toContain("setWorkspacePatch({ saved: true, dirty: false })");
    expect(dossierSave).toContain("Could not save changes to this erf file. Please try again.");
    expect(headerActions).toContain("Save draft on this device");
    expect(headerActions).toContain("onClick={saveErfFile}");
    expect(headerActions).toContain("disabled={!workspaceState.dirty || returningToComparison}");
    expect(headerActions).toContain("No unsaved changes on this device");
    expect(headerActions).toContain("Save and return to comparison");
    const back = panel.slice(
      panel.indexOf("async function returnToComparison()"),
      panel.indexOf("function handleBackToMap()"),
    );
    expect(back).toContain("await flushSavedInvestigation(parcelId, userId)");
    expect(back.indexOf("await flushSavedInvestigation")).toBeLessThan(
      back.indexOf('window.location.assign("/dashboard#comparison")'),
    );
    expect(back).toContain("Save not confirmed. Your draft is still here.");
    expect(headerActions).toContain("onClick={toggleSave}");
    expect(headerActions).toContain('aria-label={saved ? "Saved erf" : "Save erf"}');
  });

  it("keeps signed-in workspace effects keyed by stable user id", () => {
    const panel = read("src/components/property/OfficialParcelPanel.tsx");
    const vault = read("src/lib/workbench/useErfFileVault.ts");
    const market = read("src/features/marketEvidence/hooks/useSavedMarketEvidence.ts");
    const sitePotential = read("src/lib/sitePotential/sitePotentialService.ts");
    const vendors = read("src/lib/vendors/useVendorWorkspace.ts");

    for (const source of [panel, vault, market, sitePotential, vendors]) {
      expect(source).toContain("user?.id ?? null");
      expect(source).not.toContain("[user, parcelId]");
    }
    expect(panel).toContain("[user?.id, parcelId]");
    expect(vault).toContain("[categoryFilter, parcelId, userId, shared]");
    expect(market).toContain("[parcelId, userId, shared]");
    expect(sitePotential).toContain("[parcelId, userId]");
    expect(vendors).toContain("[parcelId, userId]");
  });

  it("surfaces Easy Erf intelligence immediately on official map click", () => {
    const panel = read("src/components/property/OfficialParcelPanel.tsx");
    const reportBuilder = read("src/components/property/investigation/InvestigationHome.tsx");
    const reportProgress = read("src/lib/workbench/reportProgress.ts");
    const tabProgress = read("src/lib/workbench/workbenchTabProgress.ts");
    const workspace = read("src/lib/workbench/erfWorkspaceState.ts");

    expect(panel).toContain("ownership, transfer, and deeds-level context");
    expect(panel).toContain("<InvestigationHome");
    expect(panel).toContain("Enhance this erf file");
    expect(panel).toContain("Add Lightstone or WinDeed report documents");
    expect(panel).toContain("Public sources still");
    expect(panel).toContain("Add report documents");
    expect(panel).toContain('onClick={() => selectWorkbenchTab("reports", { markStarted: true })}');
    expect(panel).toContain("bg-[linear-gradient(135deg,#FF6A00_0%,#B64A09_45%,#0D1B2A_100%)]");
    expect(panel).toContain("text-white/72 hover:bg-white/8 hover:text-white");
    expect(reportBuilder).toContain("InvestigationJourney");
    expect(reportBuilder).toContain("buildGuidedInvestigationJourney");
    expect(read("src/components/property/investigation/InvestigationProgress.tsx")).toContain(
      "Guided Investigation",
    );
    expect(reportBuilder).toContain("deriveInvestigationFacts(investigationInput)");
    expect(reportBuilder).toContain('activeStep.id !== "report"');
    expect(read("src/components/property/investigation/ConfirmPropertyStep.tsx")).toContain(
      "Confirm this is the correct erf",
    );
    expect(reportBuilder).toContain("useVendorWorkspace");
    expect(reportBuilder).toContain("vendorAssignmentCount");
    expect(reportBuilder).toContain("vendorWorkspace.loading ? 0");
    expect(reportBuilder).toContain("Investigation detail and master plan");
    expect(panel).toContain("Open full research workspace");
    expect(panel).toContain("Return to guided investigation");
    expect(panel).toContain("guidedReturnStepId");
    expect(panel).toContain("continueGuidedFromExpert");
    expect(panel).toMatch(/patchSavedPropertyUserData\(\s*parcelId,/);
    expect(panel).toMatch(/},\s*supabase,\s*baseline,\s*{ accessToken, signal, assertCurrent }/);
    expect(panel).toContain("flushSavedInvestigation(parcelId, user.id");
    expect(panel).toContain("buildSavedParcelMapHref");
    expect(panel).toContain("shareOfficialPropertyLink");
    expect(read("src/components/property/investigation/InvestigationProgress.tsx")).toContain(
      'role="progressbar"',
    );
    expect(read("src/components/property/investigation/InvestigationStepNavigator.tsx")).toContain(
      "View all steps",
    );
    expect(reportBuilder).toContain('"stoep-report"');
    expect(reportBuilder).toContain("ReportReadinessPanel");
    expect(reportProgress).toContain('title: "Verify the erf"');
    expect(reportProgress).toContain('action: "Check official identity"');
    expect(reportProgress).toContain('tab: "research"');
    expect(reportProgress).toContain('title: "Add evidence"');
    expect(reportProgress).toContain('action: "Add market evidence"');
    expect(reportProgress).toContain('tab: "listings"');
    expect(reportProgress).toContain('title: "Run numbers"');
    expect(reportProgress).toContain('action: "Open calculator"');
    expect(reportProgress).toContain('tab: "calculators"');
    expect(reportProgress).toContain('title: "Create report"');
    expect(reportProgress).toContain(
      'action: siteMissing ? "Open Site Potential" : "Open Easy Erf Report"',
    );
    expect(reportProgress).toContain('tab: siteMissing ? "site-potential" : "stoep-report"');
    expect(panel).toContain("WorkbenchNextStep");
    expect(panel).toContain("Next best step");
    expect(panel).toContain("const showWorkbenchNextStep =");
    expect(panel).toContain('tab !== "calculators"');
    expect(panel).toContain('tab !== "site-potential"');
    expect(panel).toContain("{showWorkbenchNextStep && (");
    expect(panel).toContain("guidedStrategyReturn=");
    expect(panel).toContain("guidedReturn=");
    expect(panel).toContain("buildCanonicalNextAction");
    expect(panel).toContain("GUIDED_TASK_DEFINITIONS");
    expect(panel).toContain("deriveInvestigationFacts");
    expect(panel).toContain("BuildPropertyInvestigationInput");
    expect(panel).not.toContain("buildWorkbenchInvestigationFacts");
    expect(panel).not.toContain("zoningConfirmedByDocument: false");
    expect(panel).not.toContain("zoningRegistryPublished: false");
    expect(panel).not.toContain("zoningWorkingAssumption: false");
    expect(panel).not.toContain("approvedPlansOnFile: false");
    expect(panel).not.toContain("titleDeedSearchable: false");
    expect(panel).not.toContain("paidReportSearchable: false");
    expect(panel).not.toContain("usableTopographySurveyCount: 0");
    expect(panel).not.toContain("existingHousePhotoCount: 0");
    expect(panel).not.toContain('municipality: "Kouga Local Municipality"');
    expect(panel).toContain("Review uploaded files");
    expect(panel).toContain("paidReportCount > 0");
    expect(panel).not.toContain("Mini report");
    expect(panel).not.toContain('["Identity", "Checked", "text-emerald-700"]');
    expect(panel).not.toContain('["Evidence", "2 sources", "text-[#0D1B2A]"]');
    expect(panel).not.toContain('["Market", "Needs comps", "text-[#9A4A09]"]');
    expect(panel).not.toContain('["Strategy", "Not started", "text-[#64748B]"]');
    expect(panel).toContain(
      "Optional evidence for this plot. Only add reports you have permission to store",
    );
    expect(panel).not.toContain("What do you want to understand first?");
    expect(panel).not.toContain("Current StoepStep");
    expect(panel).not.toContain("Easy Erf Steps progress");
    expect(panel).toContain("Opened. Mark reviewed after checking the details.");
    expect(panel).toContain("Reviewed by user. This records progress, not legal verification.");
    expect(panel).toContain("Identity marked as looking correct. Next: build market evidence.");
    expect(panel).toContain(
      "Identity marked uncertain. Resolve identity before using market or strategy tools.",
    );
    expect(tabProgress).toContain(
      "Market step started. Save a listing, comp, address or note to move toward Strategy.",
    );
    expect(panel).toContain("View property report options");
    const reports = read("src/components/property/tabs/ReportsTab.tsx");
    expect(reports).toContain("Visit {providerLabel(provider)}");
    expect(reports).toContain("onUpload={uploadPaidReport}");
    expect(panel).toContain("free");
    expect(panel).toContain("continue to zoning without buying a report");
    expect(panel).toContain("Erf File");
    expect(panel).toContain("Unsaved changes");
    expect(panel).toContain("Draft saved");
    expect(panel).toContain("saveErfFile");
    expect(panel).toContain("shareErfFile");
    expect(panel).toContain("You made changes to this erf file. Leave without saving?");
    expect(workspace).toContain("browserScopedParcelKey");
    expect(workspace).toContain("easyerf.user.");
    expect(workspace).toContain("buildStoepStepProgress");
    expect(workspace).toContain("Review the official source");
    expect(workspace).toContain("At least one official source is reviewed by user.");
    expect(workspace).toContain("Blocked / uncertain");
    expect(workspace).toContain(
      "Every comp, calculator and report depends on researching the correct erf.",
    );
    expect(panel).toContain("readErfWorkspaceState");
    expect(panel).toContain("updateErfWorkspaceState");
    expect(panel).toContain("buildWorkbenchPageNextStep");
    expect(panel).toContain("workspaceProgressPatchForStartedTab");
    expect(tabProgress).toContain("marketEvidenceStarted: true");
    expect(tabProgress).toContain("calculatorStarted: true");
    expect(tabProgress).toContain('case "reports":');
    expect(tabProgress).toContain('case "stoep-report":');
    expect(tabProgress).toContain("reportStarted: true");
    expect(panel).toContain("Working address");
    expect(panel).toContain("User supplied market address");
    expect(panel).toContain("InvestigationHome");
    expect(reportBuilder).toContain("InvestigationJourney");
    expect(read("src/components/property/investigation/ConfirmPropertyStep.tsx")).toContain(
      "Yes, this is the correct erf",
    );
    expect(panel).toContain("ownership, transfer, and deeds-level context");
    expect(panel).not.toContain("Early consultant-style read only");
    expect(panel).not.toContain("Open full dossier");
    expect(panel).not.toMatch(/ownership verified|valuation verified|zoning verified/i);
    expect(panel).not.toMatch(/PDF extraction|listing scraping|auto-fill/i);
    expect(panel).toContain('{tab === "investigation" && null}');
    expect(panel).toContain("bg-[#FF6A00]");
    expect(panel).not.toContain("bg-[radial-gradient");
    expect(panel).toContain("selectWorkbenchTab");
    expect(panel).toContain("border-b border-[#0D1B2A]/10");
  });

  it("keeps the Investigation current task as the only solid orange CTA", () => {
    const planTable = read("src/components/property/investigation/InvestigationPlanTable.tsx");
    const taskCard = read("src/components/property/investigation/GuidedEvidenceTaskCard.tsx");

    expect(taskCard).toContain("bg-[#FF6A00]");
    expect(planTable).toContain("isNext");
    expect(planTable).toContain("border border-[#FF6A00]/45 bg-white text-[#0D1B2A]");
    expect(planTable).not.toContain('? "bg-[#FF6A00] text-white');
  });

  it("marks source actions checked in local session state", () => {
    const dossier = read("src/components/property/ErfResearchDossier.tsx");

    expect(dossier).toContain("completedSourceIds");
    expect(dossier).toContain("setCompletedSourceIds");
    expect(dossier).not.toContain("Best next actions");
    expect(dossier).not.toContain("Market Evidence Search Builder");
    expect(dossier).not.toContain('section.id === "listings-market"');
    expect(dossier).toContain("Checked");
  });

  it("renders the listings and comps tab and BRRRR explanation", () => {
    const dossier = read("src/components/property/ErfResearchDossier.tsx");
    const strategyLab = read("src/components/property/strategy/StrategyLab.tsx");
    const marketEvidence = read("src/features/marketEvidence/components/MarketEvidenceTab.tsx");
    const importer = read("src/features/marketEvidence/listingImporter/ListingUrlImporter.tsx");
    const marketEvidenceHook = read("src/features/marketEvidence/hooks/useSavedMarketEvidence.ts");

    expect(dossier).toContain("Listings & Comps");
    expect(dossier).toContain("<StrategyLab");
    expect(dossier).toContain("parcel={parcel}");
    expect(dossier).toContain("guidedStrategyReturn ? undefined");
    expect(dossier).toContain("guidedReturn={guidedStrategyReturn}");
    expect(strategyLab).toContain("Your entries stay in a draft");
    expect(strategyLab).toContain("Tap a plan to jump down to its calculator");
    expect(strategyLab).toContain("Deal Snapshot");
    expect(strategyLab).toContain("Property-derived inputs");
    expect(strategyLab).toContain("What Easy Erf can safely prefill");
    expect(strategyLab).toContain("Derived from working assumption");
    expect(strategyLab).toContain("Market context");
    expect(strategyLab).toContain("Maximum justified offer");
    expect(strategyLab).toContain("Residual land value");
    expect(strategyLab).toContain("Sensitivity");
    expect(strategyLab).toContain("Formula details");
    expect(strategyLab).toContain("calculateMaximumOffer");
    expect(strategyLab).toContain("calculateResidualLandValue");
    expect(strategyLab).toContain("calculateDevelopmentSensitivity");
    expect(strategyLab).toContain("buildStrategyPropertyInputFacts");
    expect(strategyLab).toContain("Buy and live in it");
    expect(strategyLab).toContain("Buy, renovate and live in it");
    expect(strategyLab).toContain("Buy and hold rental");
    expect(strategyLab).toContain("Development to rent");
    expect(strategyLab).toContain("STR / Airbnb");
    expect(strategyLab).toContain("Land bank / hold vacant land");
    expect(strategyLab).toContain("Scenario chosen");
    expect(strategyLab).toContain("Choose another scenario");
    expect(strategyLab).toContain("Use this scenario in report");
    expect(strategyLab).toContain("Continue to Easy Erf Report");
    expect(strategyLab).toContain("Step 8 · Strategy");
    expect(strategyLab).toContain("1. Choose a strategy");
    expect(strategyLab).toContain("2. Enter your numbers");
    expect(strategyLab).toContain("3. Review the result");
    expect(strategyLab).toContain("Advanced assumptions");
    expect(strategyLab).toContain("Use this scenario and continue");
    expect(strategyLab).not.toContain("disabled={!chosenScenario}");
    expect(strategyLab).toContain("showDirectReport: !isGuided");
    expect(strategyLab).toMatch(/await completeGuidedStrategyScenario\(\s*async \(\) => \{/);
    expect(strategyLab).toContain("await queue?.flush()");
    expect(strategyLab).toContain('queue?.getStatus().status !== "saved"');
    expect(strategyLab).not.toContain(
      "Guided Investigation " + String.fromCharCode(0xc2, 0xb7) + " Step 8 of 10",
    );
    expect(strategyLab).toContain("Ready for your report?");
    expect(marketEvidence).toContain("Active listing for this erf");
    expect(marketEvidence).toContain("Import active listing for this erf");
    expect(marketEvidence).toContain("Import comparable listing or sale");
    expect(marketEvidence).toContain("Market Address");
    expect(marketEvidence).toContain("Add manual evidence");
    expect(marketEvidence).toContain("No confirmed street address yet");
    expect(marketEvidence).toContain("Fallback Search Tools");
    expect(marketEvidence).toContain("Saved Market Evidence");
    expect(marketEvidence).toContain("Comp summary");
    expect(marketEvidenceHook).toContain("erfstoep:market-evidence-updated");
    expect(strategyLab).toContain("Buy, renovate, rent, refinance");
  });

  it("renders the Easy Erf intelligence dashboard shell without fake paid data", () => {
    const dossier = [
      read("src/components/property/ErfResearchDossier.tsx"),
      read("src/components/property/dossier/ReportBodySections.tsx"),
    ].join("\n");
    const reportBuilder = read("src/components/property/dossier/ReportBuilderOverview.tsx");
    const panel = read("src/components/property/OfficialParcelPanel.tsx");
    const reportsTab = read("src/components/property/tabs/ReportsTab.tsx");
    const workspaceFiles = read("src/lib/workbench/erfWorkspaceFiles.ts");
    const vaultFiles = read("src/lib/workbench/erfFileVault.ts");
    const sitePotential = read("src/components/property/dossier/SitePotentialTab.tsx");
    const sitePotentialIntegrityMigration = read(
      "supabase/migrations/20260713100000_repair_site_potential_security_jobs.sql",
    );

    expect(dossier).toContain("ReportBuilderOverview");
    expect(reportBuilder).toContain("Easy Erf Report Builder");
    expect(reportBuilder).toContain("This erf file becomes one final report.");
    expect(reportBuilder).toContain("buildReportBuilderProgress");
    expect(reportBuilder).toContain("buildReportActionCards");
    expect(reportBuilder).toContain("readErfWorkspaceState");
    expect(reportBuilder).toContain("Recommended next step");
    expect(reportBuilder).toContain("Check official identity");
    expect(reportBuilder).toContain("Add market evidence");
    expect(reportBuilder).toContain("Open calculator");
    expect(reportBuilder).toContain("Open Easy Erf Report");
    expect(reportBuilder).not.toContain("0 reviewed");
    expect(reportBuilder).not.toContain("sourcesReviewed = 0");
    expect(reportBuilder).not.toContain("strategyDone = false");
    expect(dossier).toContain("Purchase Lightstone");
    expect(dossier).toContain("Purchase WinDeed");
    expect(panel).toContain("Enhance this erf file");
    expect(reportsTab).toContain("{label} report upload");
    expect(reportsTab).toContain('provider === "lightstone" ? "Lightstone" : "WinDeed"');
    // Uploaded reports are now read server-side, so the tab must state the real
    // extraction state instead of claiming extraction is unavailable.
    expect(reportsTab).toContain("erfAssetExtractionLabel(attachment)");
    expect(reportsTab).toContain("Read document");
    expect(reportsTab).not.toContain("Extraction and AI summary are not");
    expect(reportsTab).toContain("Replace PDF");
    expect(reportsTab).toContain("Remove");
    expect(reportsTab).toContain("<LightstoneSearch parcel={parcel}"); expect(read("src/components/property/investigation/LightstoneSearch.tsx")).toContain("https://www.lightstoneproperty.co.za/content/avm_search.aspx?pr=1");
    expect(reportsTab).toContain("https://www.windeed.co.za/wpr/");
    expect(reportsTab).toContain('status: "outbound_purchase_click"');
    expect(reportsTab).toContain("The provider charges separately.");
    expect(reportsTab).not.toContain("{r.description}");
    expect(reportsTab).not.toContain("{r.estTurnaround}");
    expect(reportsTab).toContain("useErfFileVault");
    expect(reportsTab).not.toContain("savePaidReportAttachment");
    expect(workspaceFiles).toContain("provider?: PaidReportProvider");
    expect(workspaceFiles).toContain("status?: ErfWorkspaceAttachmentStatus");
    expect(workspaceFiles).toContain('"uploaded_reference_only"');
    expect(vaultFiles).toContain('export const ERF_FILE_BUCKET = "erf-files"');
    expect(vaultFiles).toContain("migrateLocalWorkspaceAttachmentsToVault");
    expect(vaultFiles).toContain("createSignedUrl");
    expect(sitePotential).toContain("Step 9 · ");
    expect(sitePotential).toContain("Check the outline, mark the street sides and review the rules.");
    expect(sitePotential).toContain("VacantLandBuildEnvelope");
    expect(sitePotential).toContain("StreetSideBuildEnvelope");
    expect(sitePotential).toContain("Build envelope accepted");
    expect(sitePotential).toContain("Save this envelope and continue");
    expect(sitePotential).not.toContain(
      "Guided Investigation " + String.fromCharCode(0xc2, 0xb7) + " Step 9 of 10",
    );
    expect(sitePotential).toContain("useErfFileVault");
    expect(sitePotential).not.toContain("/api/site-potential/generate");
    expect(sitePotential).not.toContain("generationInFlightRef");
    expect(sitePotential).not.toContain("activeDesignPackId");
    expect(sitePotential).not.toContain("selected_design_asset_id");
    expect(sitePotentialIntegrityMigration).toContain(
      "erf_site_projects_selected_design_integrity",
    );
    expect(sitePotentialIntegrityMigration).toContain("asset_row.user_id <> NEW.user_id");
    expect(sitePotentialIntegrityMigration).toContain("asset_row.parcel_id <> NEW.parcel_id");
    expect(sitePotential).not.toContain("GENERATION_UI_ENABLED");
    expect(sitePotential).not.toContain("generationAvailability.message");
    expect(sitePotential).toContain(
      "There are no AI house concepts, generated renders, or facade images",
    );
    expect(read("src/routes/api/site-potential.generate.ts")).toContain(
      "queueSitePotentialGeneration",
    );
    expect(read("src/routes/api/site-potential.generate.ts")).not.toContain(
      "requestImageGenerationWithOpenAI",
    );
    expect(read("src/lib/sitePotential/generationWorker.ts")).toContain("downloadReferenceAsset");
    expect(dossier).toContain("buildEvidenceAppendixRows");

    expect(dossier).toContain("getChosenStrategyScenario");
    expect(dossier).toContain("buildStrategySectionModel");
    expect(dossier).toContain("ReportSitePotentialSection");
    expect(dossier).not.toContain("<SignedAssetPreview asset={selectedDesign} />");
    expect(dossier).toContain("onOpenSitePotential");
    expect(dossier).toContain("sitePotentialSkipped");
    expect(dossier).toContain("buildSitePotentialReportPanel");
    expect(dossier).toContain("capacityVisual");
    expect(dossier).not.toContain("conceptVisual={");
    expect(dossier).toContain("Indicative only. Confirm property-specific planning controls");
    expect(dossier).toContain("savedStatus");
    expect(dossier).toContain("Open original");
    expect(dossier).toContain("whether Easy Erf actually read the");
    expect(dossier).not.toContain("Easy Erf AI extraction and PDF analysis");

    expect(dossier).not.toMatch(/PDFs? (have been )?(parsed|analyzed|extracted)/i);
    expect(dossier).not.toContain("Concept image not selected");
  });

  it("keeps My Investigations market evidence conditional and routes property work into canonical surfaces", () => {
    const dashboard = read("src/routes/dashboard.tsx");

    expect(dashboard).toContain("Open Market evidence");
    expect(dashboard).not.toContain("savedMarketEvidence(");
    expect(dashboard).not.toContain("No listing evidence saved yet");
    expect(dashboard).not.toContain("Calculators live inside each property dossier");
    expect(dashboard).not.toContain("Run calculator");
    expect(dashboard).not.toContain("tab=calc");
    expect(dashboard).toContain("Continue Investigation");
    expect(dashboard).toContain('withTab(href, "investigation")');
    expect(dashboard).toContain('withTab(href, "stoep-report")');
  });

  it("keeps saved comps storage compatible with saved market evidence", () => {
    const hook = read("src/features/marketEvidence/hooks/useSavedMarketEvidence.ts");
    const tab = read("src/features/marketEvidence/components/MarketEvidenceTab.tsx");

    expect(hook).toContain("savedMarketEvidence");
    expect(hook).toContain("marketEvidenceStorageKey");
    expect(hook).toContain("writeLocalMarketEvidenceUserData");
    expect(hook).toContain("browserScopedParcelKey");
    expect(hook).toContain(
      "Saved locally for this erf. Save to My Erfs to keep it in your dashboard.",
    );
    expect(hook).toContain("propertyIdentity");
    expect(hook).toContain("marketAddressIntelligence");
    expect(tab).toContain("Saved Market Evidence");
    expect(tab).toContain("Save evidence");
    expect(tab).toContain("sourceDomainFromUrl");
  });

  it("makes manual listing evidence the primary market workflow", () => {
    const tab = read("src/features/marketEvidence/components/MarketEvidenceTab.tsx");
    const importer = read("src/features/marketEvidence/listingImporter/ListingUrlImporter.tsx");
    const service = read("src/features/marketEvidence/listingImporter/service.ts");
    const types = read("src/features/marketEvidence/listingImporter/types.ts");
    const route = read("src/routes/api/listings.import.ts");
    const reportsTab = read("src/components/property/tabs/ReportsTab.tsx");

    expect(importer).toContain('type ImportIntent = "active_listing" | "comparable"');
    expect(importer).toContain("importIntent: ImportIntent");
    expect(importer).toContain("Save active listing");
    expect(importer).toContain("Save comparable evidence");
    expect(importer).toContain("subject_active_listing");
    expect(importer).toContain("comparable_evidence");
    expect(importer).toContain("Easy Erf did not automatically match this listing to the erf");
    expect(importer).not.toContain("Import a property listing");
    expect(importer).not.toContain("Analyse and import");
    expect(service).toContain("importListingFromUrl");
    expect(service).toContain("POST /api/listings/import");
    expect(service).toContain("Listing import service is not connected yet");
    expect(service).toContain('"SERVICE_NOT_CONFIGURED"');
    expect(route).toContain("importListing");
    expect(route).toContain("handleListingImportRequest");
    expect(route).toContain("statusForError");
    expect(route).not.toContain('"SERVICE_NOT_CONFIGURED"');
    expect(types).toContain('| "SERVICE_NOT_CONFIGURED"');
    expect(tab).toContain("Manual evidence entry");
    expect(tab).toContain("Active listing for this erf");
    expect(tab).toContain("No active listing saved for this erf yet.");
    expect(tab).toContain("Import active listing for this erf");
    expect(tab).toContain("Paste listing URL");
    expect(tab).toContain("Analyse listing");
    expect(tab).toContain("Import comparable listing or sale");
    expect(tab).toContain("Paste comp URL");
    expect(tab).toContain("Analyse comp");
    expect(tab).toContain("listingRole");
    expect(tab).toContain("isSubjectActiveListing");
    expect(tab).toContain("comparableEvidence");
    expect(tab).toContain("includeInSummary:");
    expect(tab).toContain("Add manual evidence");
    expect(tab.match(/Add manual evidence/g)?.length).toBe(1);
    expect(importer).not.toContain("Import listing or comp evidence");
    expect(importer).not.toContain("Paste listing or comp URL");
    expect(importer).not.toContain("Analyse listing or comp");
    expect(tab).not.toContain("Add listing or comp evidence");
    expect(tab).not.toContain("Add comp");
    expect(tab).not.toContain("Find listings and comps for this erf");
    expect(tab).not.toContain('<Search className="h-3.5 w-3.5" /> Listings & Comps');
    expect(tab).toContain("Listing or comp URL required");
    expect(tab).toContain("Evidence type");
    expect(tab).toContain("Active listing");
    expect(tab).toContain("Sold comp");
    expect(tab).toContain("Nearby comp");
    expect(tab).toContain("Same street comp");
    expect(tab).toContain("Vacant land comp");
    expect(tab).toContain("Build cost evidence");
    expect(tab).toContain("Other");
    expect(tab).toContain("Detected source:");
    expect(tab).toContain("Fallback Search Tools");
    expect(importer).not.toContain("Property24 example result");
    expect(importer).not.toContain("hardcoded");
    expect(reportsTab).toContain("Which question do you want to answer?");
    expect(reportsTab).toContain("Visit {providerLabel(provider)}");
    expect(tab).not.toContain("Scan cached and imported listing candidates");
    expect(tab).not.toContain("Run Area Radar");
    expect(tab).not.toContain("Run Exact Radar");
    expect(tab).not.toContain("Active Listing Radar");
    expect(tab).not.toContain("Show hidden / weak candidates");
  });

  it("keeps market address autocomplete honest and marks market evidence progress on save", () => {
    const tab = read("src/features/marketEvidence/components/MarketEvidenceTab.tsx");

    expect(tab).toContain("Save market address");
    expect(tab).toContain(
      "Market address is used for portal matching. It does not replace official parcel data.",
    );
    expect(tab).toContain("fetchAddressAutocompleteSuggestions");
    expect(tab).toContain("fetchAddressPlaceDetails");
    expect(tab).toContain("inferAddressParts(details.formattedAddress)");
    expect(tab).toContain("Selected from Google Places autocomplete");
    expect(tab).toContain("Google Places autocomplete is not configured here");
    expect(tab).toContain("marketAddressIntelligence");
    expect(tab).toContain(
      "Street address not confirmed yet. Use area search or add a market address.",
    );
    expect(tab).toContain(
      "Saved locally for this erf. Save to My Erfs to keep it in your dashboard.",
    );
    expect(tab).toContain("marketEvidenceStarted: true");
    expect(tab).toContain("updateErfWorkspaceState(parcel.id");
    expect(tab).not.toContain("Save this erf first");
    expect(tab).not.toContain("showCompForm && savedPropertyExists");
    expect(tab).not.toContain("auto-fill portal content");
    expect(tab).not.toContain("listing scraping");
  });

  it("uses warmer simple listings and comps surfaces", () => {
    const tab = read("src/features/marketEvidence/components/MarketEvidenceTab.tsx");

    expect(tab).toContain("from-[#fff8ec]");
    expect(tab).toContain("border-accent/20");
    expect(tab).toContain("text-stone-950");
    expect(tab).toContain("bg-[#fff8ec]");
  });
});

describe("Local Property Team MVP guardrails", () => {
  it("connects the report to a real Local Property Team and hides purchases", () => {
    const panel = read("src/components/property/OfficialParcelPanel.tsx");
    const dossier = read("src/components/property/ErfResearchDossier.tsx");
    const localTeam = read("src/components/property/dossier/LocalPropertyTeam.tsx");
    const localCatalog = read("src/lib/localServices/catalog.ts");
    const sitePotential = read("src/components/property/dossier/SitePotentialTab.tsx");
    const sitePotentialApi = read("src/lib/sitePotential/sitePotentialApiClient.ts");
    const serverRoute = read("src/routes/api/local-services.search.ts");

    expect(panel.indexOf('label: "Easy Erf Report"')).toBeLessThan(
      panel.indexOf('label: "Local Services"'),
    );
    expect(panel).toContain("<LocalPropertyTeam");
    expect(dossier).toContain("Find Local Property Team");
    expect(dossier).toContain('onSelectView?.("local-services")');
    expect(localCatalog).toContain("Plan and Build");
    expect(localCatalog).toContain("Protect and Maintain");
    expect(localCatalog).toContain("Connect the Property");
    expect(localCatalog).toContain("Buy, Sell or Manage");
    expect(localTeam).toContain("Google place result");
    expect(localTeam).toContain("Top local Google results");
    expect(localTeam).toContain("Try wider area");
    expect(localTeam).toContain("No matching Google providers were found in this search area.");
    expect(localTeam).toContain(
      "Service-area businesses may not always appear near the property pin.",
    );
    expect(localTeam).toContain("Add the property address first");
    expect(localTeam).toContain("Go to Market and update address");
    expect(localTeam).toContain("Change address in Market");
    expect(localTeam).toContain("marketAddress?.formattedAddress");
    expect(localTeam).toContain("onOpenMarket");
    expect(localTeam).toContain("AbortController");
    expect(localTeam).toContain("activeRequestRef");
    expect(localTeam).toContain("isCurrentSearch");
    expect(localTeam).toContain("serviceCategory: category.id");
    expect(localTeam).toContain("parcelId: parcel.id");
    expect(localTeam).toContain("confirmedAddress: marketAddressLabel");
    expect(localTeam).toContain("Open this search in Google Maps");
    expect(localTeam).toContain("Results are sourced from Google");
    expect(localTeam).toContain("GOOGLE_MAPS_ATTRIBUTION_LOGO");
    expect(localTeam).toContain("/third-party/google-maps/google-maps-logo-dark-gray.svg");
    expect(localTeam).toContain('alt="Google Maps"');
    expect(localTeam).toContain("height={18}");
    expect(localTeam).toContain("h-[18px] w-auto");
    expect(localTeam).toContain("px-[10px] pb-[5px] pt-[10px]");
    expect(localTeam).toContain("Results provided by Google Maps.");
    expect(localTeam).toContain("GooglePlacesAttribution");
    expect(localTeam).toContain(
      "<GooglePlacesAttribution providers={currentSearch.providers.slice(0, 3)} />",
    );
    expect(localTeam).toContain("Google Maps third-party attributions");
    expect(localTeam).toContain("provider.attributions");
    expect(localTeam).toContain('target="_blank"');
    expect(localTeam).toContain('rel="noreferrer"');
    expect(localTeam).toContain("safeHttpsUrl(attribution.providerUri)");
    expect(localTeam).not.toContain("powered-by-google-on-white3.png");
    expect(localTeam).not.toContain('alt="Powered by Google"');
    expect(localTeam).not.toContain("dangerouslySetInnerHTML");
    expect(localTeam).not.toContain("places.googleapis.com");
    expect(localTeam).not.toContain("GOOGLE_PLACES_API_KEY");
    expect(serverRoute).toContain("process.env.GOOGLE_PLACES_API_KEY");
    expect(serverRoute).not.toContain("VITE_GOOGLE_PLACES_API_KEY");
    expect(serverRoute).toContain("GOOGLE_CANDIDATE_PAGE_SIZE = 10");
    expect(serverRoute).toContain("pageSize: GOOGLE_CANDIDATE_PAGE_SIZE");
    expect(serverRoute).toContain("MAX_PROVIDERS = 3");
    expect(serverRoute).toContain("radiusKm");
    expect(serverRoute).toContain("Math.min(radiusKm, MAX_RADIUS_KM)");
    expect(serverRoute).toContain("MAX_REQUEST_BYTES");
    expect(serverRoute).toContain("localServiceSearchQueries(category)");
    expect(serverRoute).toContain("MAX_QUERY_VARIANTS = 3");
    expect(serverRoute).toContain('"places.attributions"');
    expect(serverRoute).toContain("normalizePlaceAttributions(place)");
    expect(serverRoute).toContain("LocalProviderAttribution");
    expect(serverRoute).toContain("const providerUri = safeHttpsUrl");
    expect(serverRoute).toContain('url.protocol === "https:"');
    expect(serverRoute).not.toContain("dangerouslySetInnerHTML");
    expect(serverRoute).toContain("localitySearchContext(address)");
    expect(serverRoute).toContain(
      "return hasCoordinates ? searchQuery : `${searchQuery} near ${localitySearchContext(address)}`",
    );
    expect(serverRoute).toContain("includePureServiceAreaBusinesses");
    expect(serverRoute).toContain("invalid_query");
    expect(serverRoute).toContain("places_not_configured");
    expect(serverRoute).toContain("Live Google provider results are not configured yet.");
    expect(serverRoute).not.toContain("CACHE_TTL_MS");
    expect(serverRoute).not.toContain("__easyErfLocalServicesCache");
    expect(serverRoute).toContain("address_required");
    expect(serverRoute).not.toContain("cleanText(body.suburb)");
    expect(serverRoute).toContain('place.businessStatus === "CLOSED_PERMANENTLY"');
    expect(serverRoute).toContain("seenPlaceIds");
    expect(serverRoute).toContain("seenBusinessKeys");
    expect(serverRoute).toContain("place.displayName");
    expect(serverRoute).not.toContain('"Google place result"');
    expect(sitePotential).not.toContain('id="site-potential-credits"');
    expect(sitePotential).not.toContain("Checkout connection pending");
    expect(sitePotential).toContain("VacantLandBuildEnvelope");
    expect(sitePotential).toContain("StreetSideBuildEnvelope");
    expect(sitePotential).toContain("Confirm the site inputs");
    expect(sitePotential).toContain(
      "There are no AI house concepts, generated renders, or facade images",
    );
    expect(sitePotential).not.toContain("buildSitePotentialRuntimeProgress");
    expect(sitePotential).not.toContain("Site Potential generation progress");
    expect(sitePotential).not.toContain("Refresh status");
    expect(sitePotential).not.toContain("Retry current pack");
    expect(sitePotential).not.toContain("fetchSitePotentialApi");
    expect(sitePotentialApi).toContain('"retry-pack"');
    expect(sitePotentialApi).toContain("`/api/site-potential/${input.route}`");
  });
});

describe("Investor Decision Mode guardrails", () => {
  it("keeps report print iframe cleanup idempotent across effect and unmount cleanup", () => {
    const dossier = read("src/components/property/ErfResearchDossier.tsx");
    const lifecycle = read("src/lib/reports/reportPrintLifecycle.ts");

    expect(dossier).toContain("let preparationCancelled = false;");
    expect(dossier).toContain("let finalCleaned = false;");
    expect(dossier).toContain("const finalCleanup = (updateState = true) => {");
    expect(dossier).toContain("if (finalCleaned) return;");
    expect(dossier).toContain("printInProgressRef.current = false;");
    expect(dossier).toContain("printFrame.remove();");
    expect(dossier).toContain("printCleanupRef.current = () => finalCleanup(false);");
    expect(dossier).toContain("return () => {");
    expect(dossier).toContain("finalCleanup(false);");
    expect(dossier).toContain("if (preparationCancelled) return;");
    expect(dossier).toContain("frameWindow.print();");
    expect(dossier).not.toContain("window.print()");
    expect(lifecycle).toContain("let printMediaActive");
    expect(lifecycle).toContain("if (printMedia?.matches) return;");
    expect(lifecycle).toContain("if (printMediaActive) printMediaActive = false;");
    expect(lifecycle).toContain("isPrintMediaActive");
  });

  it("adds exactly Standard and Investor lenses and hides the selector when printing", () => {
    const dossier = read("src/components/property/ErfResearchDossier.tsx");
    const selector = read("src/components/property/dossier/ReportViewSelector.tsx");
    const styles = read("src/styles.css");

    // The one obvious control lives in the first viewport, before Ask Easy Erf.
    expect(dossier).toContain("ReportViewSelector");
    expect(dossier).toContain("modeSlot=");
    expect(dossier).not.toContain("function DecisionLensSelector");
    expect(selector).toContain('mode: "standard"');
    expect(selector).toContain('mode: "investor"');
    expect(selector).toContain("Buyer due diligence");
    expect(selector).toContain("Returns, assumptions & downside");
    expect(dossier).not.toContain("Developer</button>");
    expect(dossier).not.toContain("Renovator</button>");
    expect(selector).toContain("report-no-print");
    expect(styles).toContain(".report-no-print { display: none !important; }");
  });

  it("renders the Investor Decision Brief with existing Workbench routing only", () => {
    const dossier = read("src/components/property/ErfResearchDossier.tsx");

    expect(dossier).toContain("Investor Decision Brief");
    expect(dossier).toContain("Investor Numbers");
    expect(dossier).toContain("Chosen strategy");
    expect(dossier).toContain("Evidence supporting the case");
    expect(dossier).toContain("Evidence weakening the case");
    expect(dossier).toContain("Assumptions the case depends on");
    expect(dossier).toContain("Missing information that could change the decision");
    expect(dossier).toContain("Downside View");
    expect(dossier).toContain("routeTabForInvestor");
    expect(dossier).toContain('case "research"');
    expect(dossier).toContain('case "reports"');
    expect(dossier).toContain('case "listings"');
    expect(dossier).toContain('case "calculators"');
    expect(dossier).toContain('case "site-potential"');
    expect(dossier).toContain('case "stoep-report"');
  });

  it("keeps Investor Mode away from unsupported investment recommendation language", () => {
    const helper = read("src/lib/reports/buildInvestorDecisionMode.ts");
    const dossier = read("src/components/property/ErfResearchDossier.tsx");
    const investorSource = `${helper}\n${dossier}`;

    expect(investorSource).not.toMatch(
      /Strong buy|Buy this property|Undervalued|Overvalued|Guaranteed|Great investment|Recommended investment|Expected return|Verified return/i,
    );
    expect(investorSource).toContain(
      "It does not create a valuation, forecast, offer recommendation, or purchase advice.",
    );
  });
});
