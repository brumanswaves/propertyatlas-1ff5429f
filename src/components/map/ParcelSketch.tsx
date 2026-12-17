import { useState } from "react";
import type { IndexedOfficialParcel } from "@/lib/search/officialParcelIndex";
import { outlineFor } from "@/lib/search/parcelOutline";
export function ParcelSketch({ parcel }: { parcel: IndexedOfficialParcel }) {
  const [edge, setEdge] = useState(0);
  const shape = outlineFor(parcel);
  if (!shape)
    return (
      <p className="mx-4 mt-3 text-xs leading-5 text-slate-600">
        Dimensions unavailable. Ask the seller for the Surveyor-General diagram.
      </p>
    );
  const { area, lengths, xy } = shape;
  const i = edge % xy.length,
    a = xy[i],
    b = xy[(i + 1) % xy.length];
  return (
    <details className="mx-4 mt-3 rounded-xl bg-[#eff6f3] p-3 text-sm text-[#13453e]">
      <summary className="cursor-pointer py-1 font-semibold">
        View outline · about {Math.round(area).toLocaleString("en-ZA")} m²
      </summary>
      <svg
        viewBox="0 0 300 168"
        className="mx-auto max-h-48 w-full"
        role="img"
        aria-label="Indicative parcel outline with north at the top"
      >
        <path d="M278 38v-18l-4 8 4-3 4 3-4-8" stroke="currentColor" fill="currentColor" />
        <text x="274" y="15" fontSize="12">
          N
        </text>
        <polygon
          points={xy.map((p) => p.x + "," + p.y).join(" ")}
          fill="#c4e5d7"
          stroke="#1a6256"
          strokeWidth="2"
        />
        <line
          x1={a.x}
          x2={b.x}
          y1={a.y}
          y2={b.y}
          stroke="#c54a09"
          strokeWidth="6"
          strokeLinecap="round"
        />
      </svg>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span aria-live="polite">
          Side {i + 1} of {xy.length} · ≈ {lengths[i].toFixed(1)} m
        </span>
        <button
          type="button"
          className="min-h-11 rounded-lg border border-[#2a685d] bg-white px-3 font-semibold"
          onClick={() => setEdge((i + 1) % xy.length)}
        >
          Next side
        </button>
      </div>
      <p className="mt-2 text-xs leading-5">
        Estimates from the public map outline. Check the registered area and lengths against the
        title deed and survey diagram before relying on them.
      </p>
    </details>
  );
}
