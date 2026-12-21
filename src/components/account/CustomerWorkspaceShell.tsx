import { Link } from "@tanstack/react-router";
import { MapPinned } from "lucide-react";
import type { ReactNode } from "react";
import { Footer } from "@/components/layout/Footer";
import { TopNav } from "@/components/layout/TopNav";

export type CustomerWorkspaceTab = "investigations" | "reports";

export function CustomerWorkspaceShell({
  activeTab,
  children,
}: {
  activeTab: CustomerWorkspaceTab;
  children: ReactNode;
}) {
  return (
    <div className="flex min-h-screen flex-col bg-background">
      <TopNav />
      <main className="ee-workspace mx-auto w-full max-w-6xl flex-1 px-4 pb-16 pt-20 sm:px-6 sm:pt-28">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="mt-2 text-2xl font-semibold tracking-tight md:text-3xl">
              My Properties
            </h1>
            <p className="mt-2 max-w-2xl text-base leading-6 text-slate-700">
              {activeTab === "reports"
                ? "Track your orders here. Once a report is delivered, open it from the matching property."
                : "Open a saved plot to continue your checks. Choose Compare plots to see two properties side by side."}
            </p>
          </div>
          <Link
            to="/"
            className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground shadow-soft hover:bg-primary/90"
          >
            <MapPinned className="h-3.5 w-3.5" /> Find another property
          </Link>
        </div>

        <div
          className="mt-5 grid grid-cols-2 gap-1 rounded-2xl border bg-slate-100 p-1 sm:mt-6 sm:max-w-lg"
          role="tablist"
          aria-label="My Properties sections"
        >
          <Link
            to="/dashboard"
            role="tab"
            aria-selected={activeTab === "investigations"}
            className={`inline-flex min-h-12 items-center justify-center rounded-xl px-2 py-2 text-center text-sm font-semibold transition ${
              activeTab === "investigations"
                ? "bg-primary text-primary-foreground"
                : "text-slate-700 hover:bg-white"
            }`}
          >
            My Investigations
          </Link>
          <Link
            to="/orders"
            role="tab"
            aria-selected={activeTab === "reports"}
            className={`inline-flex min-h-12 items-center justify-center rounded-xl px-2 py-2 text-center text-sm font-semibold transition ${
              activeTab === "reports"
                ? "bg-primary text-primary-foreground"
                : "text-slate-700 hover:bg-white"
            }`}
          >
            Done-for-You Reports
          </Link>
        </div>

        <div className="mt-4 md:mt-8" role="tabpanel">
          {children}
        </div>
      </main>
      <Footer />
    </div>
  );
}
