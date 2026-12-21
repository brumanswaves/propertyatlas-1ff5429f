// Local synthetic interaction checks. Run with --import=./scripts/verify-mobile-network.mjs.
import { mkdir } from "node:fs/promises";
import { createServer } from "vite";
import tailwind from "@tailwindcss/vite";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";

const { chromium } = await import(
  process.env.EASY_ERF_PLAYWRIGHT_MODULE
    ? pathToFileURL(process.env.EASY_ERF_PLAYWRIGHT_MODULE)
    : "playwright"
);

const mocks = {
  useErfFileVault:
    "export const useErfFileVault=()=>({loading:false,signedIn:true,assets:[],refresh:async()=>{},upload:()=>{throw Error('unexpected upload')}});export const dispatchErfFileVaultUpdated=()=>{};",
  useAuth: "export const useAuth=()=>({user:null})",
  useSavedMarketEvidence: "export const useSavedMarketEvidence=()=>({evidence:[]})",
  SatelliteParcelMap: "export const SatelliteParcelMap=()=>null",
  client:
    "export const supabase = new Proxy({}, {get(){throw Error('unexpected backend access')}})",
};
const entry = `import React from 'react';
import {createRoot} from 'react-dom/client';
import '/src/styles.css';
import { StrategyLab } from '/src/components/property/strategy/StrategyLab.tsx';
import { GuidedTitleStep } from '/src/components/property/investigation/GuidedTitleStep.tsx';
import { ReportsTab } from '/src/components/property/tabs/ReportsTab.tsx';
import { GuidedStrategyStep } from '/src/components/property/investigation/GuidedStrategyStep.tsx';
import { GuidedSitePotentialStep } from '/src/components/property/investigation/GuidedSitePotentialStep.tsx';
import { SitePotentialTab } from '/src/components/property/dossier/SitePotentialTab.tsx';
import {createEmptyErfWorkspaceState,readStrategyWorkspace,getChosenStrategyScenario} from '/src/lib/workbench/erfWorkspaceState';
import {buildStrategySectionModel} from '/src/lib/reports/strategySection';
import {InvestigationStepShell} from '/src/components/property/investigation/InvestigationStepShell.tsx';
import {GUIDED_INVESTIGATION_STEPS} from '/src/lib/investigation/guidedJourney.ts';
const parcel={id:"synthetic:buyer-journey",erfNumber:7000,lpi:"C03400140000700000000",portion:0,source:"csg",suburbOrArea:"Sample",province:"Eastern Cape",town:"Sample",knownFields:[]};
const steps=GUIDED_INVESTIGATION_STEPS.map((d,i)=>({...d,definition:d,index:i+1,complete:false}));
const workspaceState=createEmptyErfWorkspaceState();
const ring=[[20,-33],[20.0003,-33],[20.0003,-32.9997],[20,-32.9997],[20,-33]];
window.chosen=()=>getChosenStrategyScenario(parcel.id);
window.projection=()=>buildStrategySectionModel({chosen:window.chosen(),scenarioCount:readStrategyWorkspace(parcel.id).scenarios.length});
function App(){
 const [view,go]=React.useState(new URL(location.href).searchParams.get("mode"));
 const shell=(n,child)=><InvestigationStepShell step={steps[n-1]} steps={steps} onSelectStep={()=>{}} onSkipStep={()=>go('skip')}>{child}</InvestigationStepShell>;
 const views={
  title:shell(4,<GuidedTitleStep parcel={parcel} onOpenPaidReports={()=>go('reports')} onSkip={()=>go('skip')} onContinue={()=>go('complete')}/>),
  reports:<ReportsTab parcelId={parcel.id} parcel={parcel} summary=""/> ,
  strategy:shell(8,<GuidedStrategyStep chosenScenario={window.chosen()} savedScenarioCount={readStrategyWorkspace(parcel.id).scenarios.length} onOpenStrategy={()=>go("calculator")} onContinue={()=>go("potential")}/>),
  calculator:<StrategyLab parcel={parcel} parcelId={parcel.id} defaultPrice={0} guidedReturn={{onContinue:()=>go("potential"),onBack:()=>go("strategy")}}/>,
  potential:shell(9,<GuidedSitePotentialStep workspaceState={workspaceState} onOpenSitePotential={()=>go("site")} onContinue={()=>go("report")}/>),
  site:<SitePotentialTab parcel={parcel} parcelRing={ring} workspaceState={workspaceState} onUpdateSite={()=>{}} guidedReturn={{onContinue:()=>go("report"),onBack:()=>go("potential")}}/>
 };
 React.useLayoutEffect(()=>{window.scrollTo(0,0)},[view]);
 return <main className="mx-auto max-w-6xl p-2 text-slate-900 sm:p-6" data-view={view}>{views[view]??view}</main>
}
createRoot(document.getElementById("root")).render(<App/>);`;
const base = "http://127.0.0.1:48468";
const server = await createServer({
  configFile: false,
  envDir: false,
  publicDir: false,
  resolve: { alias: { "@": resolve("src") } },
  esbuild: { jsx: "automatic" },
  server: {
    host: "127.0.0.1",
    port: 48468,
    cors: false,
    hmr: false,
    strictPort: true,
    watch: null,
  },
  optimizeDeps: {
    entries: [],
    include: [
      "react",
      "react-dom/client",
      "react/jsx-dev-runtime",
      "lucide-react",
      "sonner",
      "@supabase/supabase-js",
      "clsx",
      "tailwind-merge",
    ],
  },
  plugins: [
    {
      name: "buyer-test",
      enforce: "pre",
      resolveId(id) {
        for (const key in mocks) {
          if (
            key === "client" ? id.endsWith("integrations/supabase/client") : id.endsWith("/" + key)
          )
            return "/mock-" + key + ".js";
        }
        if (id === "/demo.tsx") return id;
      },
      load(id) {
        if (id.startsWith("/mock-")) return mocks[id.slice(6, -3)];
        if (id === "/demo.tsx") return entry;
      },
      configureServer(s) {
        s.middlewares.use((req, res, next) => {
          if (req.url.startsWith("/?mode=")) {
            res.setHeader("Content-Type", "text/html");
            res.end(
              '<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><div id="root"></div><script type="module" src="/demo.tsx"></script>',
            );
            return;
          }
          next();
        });
      },
    },
    tailwind(),
  ],
});
let browser;
try {
  await server.listen();
  browser = await chromium.launch({
    headless: true,
    executablePath: process.env.EASY_ERF_BROWSER_EXECUTABLE,
    args: ["--disable-background-networking"],
  });
  const ctx = await browser.newContext({
    serviceWorkers: "block",
    viewport: { width: 390, height: 844 },
    hasTouch: true,
  });
  let errors = [],
    out = [];
  await ctx.route("**/*", async (r) => {
    const q = r.request(),
      u = new URL(q.url());
    if (u.origin === base && q.method() === "GET") return r.continue();
    out.push([q.method(), u.hostname]);
    return r.abort();
  });
  const p = await ctx.newPage();
  p.setDefaultTimeout(6000);
  p.on("pageerror", (e) => {
    console.log(e.stack.slice(0, 350));
    errors.push(e.message);
  });
  p.on("response", (r) => {
    if (r.status() >= 400) console.log("HTTP", r.status(), new URL(r.url()).pathname.slice(-62));
  });

  const dest = process.env.EASY_ERF_BUYER_SCREENSHOTS;
  if (dest) await mkdir(dest, { recursive: true });
  async function shot(name) {
    await p.evaluate(() => document.fonts.ready);
    const width = await p.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    assert.ok(width <= 1, name + " overflow " + width);
    if (dest) await p.screenshot({ path: resolve(dest, name + ".png") });
  }
  const mode = async (name) => {
    await p.goto(base + "/?mode=" + name);
    await p.locator('[data-view="' + name + '"]').waitFor();
  };
  const button = (name) => p.getByRole("button", { name });
  const fill = (name, value) => p.getByLabel(name).fill(value);
  const view = (name) => p.locator('[data-view="' + name + '"]').waitFor();
  for (const width of [390, 1280, 320]) {
    await p.setViewportSize({ width, height: width === 1280 ? 900 : 844 });
    await mode("title");
    await p.evaluate(() => localStorage.clear());
    await shot(width + "-title");
    assert.ok((await button("Open Paid Reports").boundingBox()).height >= 48);
    await button("Open Paid Reports").click();
    await view("reports");
    await shot(width + "-reports");
    const search = p.getByRole("link", { name: "Open Lightstone search" });
    assert.equal(
      await search.getAttribute("href"),
      "https://www.lightstoneproperty.co.za/content/avm_search.aspx?pr=1",
    );
    assert.equal(await search.getAttribute("referrerpolicy"), "no-referrer");
    await p.getByText("Erf 7000 · Portion 0 · Sample, Eastern Cape", { exact: true }).waitFor();
    await p.evaluate(() =>
      Object.defineProperty(navigator, "clipboard", {
        configurable: true,
        value: {
          writeText: async (value) => {
            window.copied = value;
          },
        },
      }),
    );
    await button("Copy plot details").click();
    assert.equal(
      await p.evaluate(() => window.copied),
      "Erf 7000 · Portion 0 · Sample, Eastern Cape",
    );
    await mode("title");
    await button("Continue to zoning without a document").click();
    await view("skip");
    await mode("strategy");
    await shot(width + "-start");
    await button("Open Strategy").click();
    await view("calculator");
    await shot(width + "-choose");
    await button("Buy, renovate and live in it").click();
    await p.waitForFunction(() =>
      document.activeElement?.innerText?.includes("2. Enter your numbers"),
    );
    await shot(width + "-inputs");
    const finish = button("Use this scenario and continue");
    assert.ok(await finish.isDisabled());
    await fill("Purchase price (R)", "1200000");
    await fill("Renovation budget (R)", "200000");
    await fill("Total buying fees", "45000");
    await fill("Rates and taxes", "1250");
    await fill("Levies", "700");
    await fill("Insurance", "550");
    await fill("Water and electricity", "1600");
    await fill("Maintenance reserve", "500");
    await fill("Other monthly costs", "300");
    await button("Review my numbers").click();
    await p.waitForFunction(() =>
      document.activeElement?.innerText?.includes("3. What will it cost"),
    );
    await shot(width + "-costs");
    await finish.click();
    await view("potential");
    const report = await p.evaluate(() => window.projection());
    assert.match(report.headline[0].value.replace(/\D/g, ""), /^385000$/);
    assert.equal(
      report.assumptions.some((x) => /vacancy/i.test(x.label)),
      false,
    );
    await shot(width + "-site");
    const link = p.getByRole("link", { name: "Visit Easy Erf Designs" });
    assert.equal(await link.getAttribute("href"), "https://easyerfdesigns.com/");
    assert.equal(await link.getAttribute("referrerpolicy"), "no-referrer");
    await link.scrollIntoViewIfNeeded();
    await shot(width + "-design");
    await button("Open Site Potential").click();
    await view("site");
    await shot(width + "-rules");
    const checkbox = p.getByLabel(/The outline shown matches/);
    await checkbox.check();
    await button(/^Boundary 1\b/)
      .first()
      .click();
    await p
      .getByRole("button", { name: /Street-facing · Boundary 1/ })
      .first()
      .waitFor();
    await p.getByText("Review inputs and technical details", { exact: true }).click();
    await button(/^My own assumption/).click();
    for (const [label, value] of [
      ["Street (m)", "5"],
      ["Side (m)", "3"],
      ["Rear (m)", "3"],
      ["Max coverage (%)", "50"],
      ["Max height (m)", "8"],
    ]) {
      await p.getByLabel(label, { exact: true }).fill(value);
    }
    await p.getByText("Review inputs and technical details", { exact: true }).click();
    await button("Accept this Site Potential").click();
    await p.locator('[data-site-potential-acceptance="accepted"]').waitFor();
    assert.ok(await button("Save this envelope and continue").isEnabled());
    await p.getByText("Inside the building lines").scrollIntoViewIfNeeded();
    await shot(width + "-envelope");
    await checkbox.uncheck();
    assert.ok(await button("Accept this Site Potential").isDisabled());
    assert.ok(await button("Save this envelope and continue").isDisabled());
    await mode("calculator");
    assert.equal(await p.getByLabel("Renovation budget").inputValue(), "200000");
    await button("Buy and live in it").click();
    await fill("Deposit (%)", "100");
    assert.equal(await p.getByLabel("Bond term").count(), 0);
    await finish.click();
    await view("potential");
    const own = await p.evaluate(() => window.projection());
    assert.match(own.headline[0].value.replace(/\D/g, ""), /^1245000$/);
    assert.equal(
      own.assumptions.some((x) => /Renovation|interest/.test(x.label)),
      false,
    );
    await mode("strategy");
    await p.getByText("Buy and live in it scenario", { exact: true }).waitFor();
    await mode("calculator");
    await button("Buy and hold rental").click();
    await p
      .getByLabel(/^Monthly rent/)
      .first()
      .fill("10500");
    await p.getByLabel("Deposit percent", { exact: true }).fill("10");
    await button("Review my numbers").click();
    await p.getByText("Where the monthly rent goes").waitFor();
    await shot(width + "-invest");
    console.log(
      width,
      "step 4 comparison and skip, renovation and cash buyer calculations, reload, report, rental and site checks passed",
    );
  }
  assert.deepEqual(errors, []);
  assert.deepEqual(out, []);
  console.log("No external requests, uploads or backend writes.");
  await ctx.close();
} finally {
  await browser?.close();
  await server.close();
}
