import { ExternalLink } from "lucide-react";

export function DesignLink() {
  return (
    <aside className="flex flex-wrap items-center justify-between gap-5 rounded-2xl bg-[#102638] p-5 text-white sm:p-7">
      <div className="max-w-lg">
        <p className="text-sm font-semibold text-teal-200">Optional · Separate paid service</p>
        <h4 className="mt-1 text-xl font-semibold">Want to see what a home could look like?</h4>
        <p className="mt-2 text-base leading-6 text-slate-200">
          Explore design ideas and 3D views at Easy Erf Designs. It opens in a new tab. Your plot
          and files stay here.
        </p>
      </div>
      <a
        href="https://easyerfdesigns.com/"
        target="_blank"
        rel="noopener noreferrer"
        referrerPolicy="no-referrer"
        className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-teal-200 px-4 py-3 text-base font-semibold text-teal-100 hover:bg-white/10"
      >
        Visit Easy Erf Designs <ExternalLink className="size-4" />
      </a>
    </aside>
  );
}
