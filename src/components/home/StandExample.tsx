import { useId, useState } from "react";
import { MoveDiagonal, FileSearch } from "lucide-react";
import { stage } from "@/lib/buyerJourney";

function Plot({ x, y, index }: { x: number; y: number; index: number }) {
  const shade = ["#d4ded1", "#cfddcf", "#c7d9c8", "#dbe2d1", "#bed5c6"][index % 5];
  const roof = ["#f6ede0", "#71888c", "#f8f5ed", "#ad8170"][index % 4];
  const mirror = index % 2 === 1;
  return (
    <g transform={"translate(" + x + " " + y + ")"}>
      <rect width="155" height="186" fill={shade} stroke="#fffdf4" strokeWidth="2.2" />
      <g transform={mirror ? "translate(155 0) scale(-1 1)" : undefined}>
        <path fill="#eeeada" d="M95 98h32v88H95zM28 38h70v75H28z" />
        <g transform={"translate(" + (index % 3) * 5 + " " + (index % 4) * 7 + ")"}>
          <path
            fill="#37524a"
            opacity=".18"
            transform="translate(7 6)"
            d="M25 45h93v86H86V95H25z"
          />
          <path fill={roof} stroke="#fff" strokeWidth="1.4" d="M22 42h96v86H82V95H22z" />
          <path fill="#132b38" opacity=".18" d="M22 95l21-26h57l18-27v86l-18-16V69L82 95z" />
          <path
            fill="none"
            stroke="#425563"
            opacity=".35"
            strokeWidth="1"
            d="M22 42l21 27h57v43l-18 16M22 95l21-26m57 0L82 95"
          />
          <rect x="43" y="52" width="35" height="9" fill="#304b5c" opacity=".7" />
        </g>
        {index % 3 === 1 && (
          <rect
            x="24"
            y="148"
            width="43"
            height="18"
            rx="4"
            stroke="#f9fcf9"
            strokeWidth="3"
            fill="#76bdbe"
          />
        )}
        {[
          [17, 27],
          [33, 21],
          [127, 34],
          [136, 51],
          [23, 126],
          [17, 145],
          [62, 167],
          [135, 152],
        ].map(([a, b], i) => (
          <g
            key={i}
            transform={
              "translate(" +
              a +
              " " +
              (b + (index % 6)) +
              ") scale(" +
              (0.63 + ((i * 7 + index) % 6) / 10) +
              ")"
            }
          >
            <circle r="13" cx="5" cy="5" fill="#113e35" opacity=".17" />
            <circle r="13" fill={(i + index) % 2 ? "#679782" : "#88a679"} />
            <circle cx="-4" cy="-3" r="9" fill="#c7dc98" opacity=".38" />
          </g>
        ))}
      </g>
    </g>
  );
}
export function StandExample() {
  const [review, setReview] = useState(false);
  const id = useId();
  return (
    <figure className="relative isolate overflow-hidden rounded-[1.6rem] border border-[#203f4333] bg-[#d1e0da] shadow-[0_20px_48px_-30px_#17483b66]">
      <svg
        className="block w-full"
        viewBox="0 0 540 355"
        role="img"
        aria-label="Fictional street plan with one vacant plot highlighted between two houses"
      >
        <defs>
          <pattern id={id} width="9" height="9" patternUnits="userSpaceOnUse">
            <path d="M0 9L9 0" stroke="#116456" opacity=".22" strokeWidth="2" />
          </pattern>
        </defs>
        <g transform="rotate(-14 270 180)">
          <rect x="-120" y="-140" width="850" height="700" fill="#f4f1e8" />
          <path stroke="#dbd8cc" strokeWidth="43" d="M-100 292H710M-100 46H710M-2 -140V520" />
          <path
            stroke="white"
            strokeDasharray="15 10"
            strokeWidth="2"
            d="M-100 292H710M-100 46H710M-2 -140V520"
          />
          {[-170, 76, 322].map((y, j) =>
            [-185, 37, 192, 347, 502].map((x, i) =>
              i === 2 && j === 1 ? null : <Plot key={i + 10 * j} x={x} y={y} index={i + 5 * j} />,
            ),
          )}
          <rect
            x="192"
            y="76"
            width="155"
            height="186"
            fill={review ? "#b2dbca" : "#ffe1bd"}
            stroke={review ? "#075f55" : "#bd490d"}
            strokeWidth="4"
          />
          <rect x="192" y="76" width="155" height="186" fill={"url(#" + id + ")"} />
          {[
            [192, 76],
            [347, 76],
            [192, 262],
            [347, 262],
          ].map(([x, y]) => (
            <circle
              key={x + "-" + y}
              cx={x}
              cy={y}
              r="5"
              stroke="#102e3c"
              strokeWidth="2"
              fill="white"
            />
          ))}
          <rect x="169" y="278" width="200" height="28" fill="#dbd8cc" />
          <text
            x="269"
            y="298"
            textAnchor="middle"
            fontWeight="600"
            fontSize="14"
            letterSpacing="3"
            fill="#555e5c"
          >
            ACACIA ROAD
          </text>
        </g>
        <g transform="translate(270 170)">
          <rect x="-78" y="-40" width="156" height="80" rx="13" fill="#0e293a" />
          <text
            textAnchor="middle"
            fontSize="13"
            fill="#d5e5ec"
            y="-15"
            fontWeight="600"
            letterSpacing="2"
          >
            ERF 42
          </text>
          <text textAnchor="middle" fontSize="28" fill="white" y="19" fontWeight="650">
            {review ? "750 m²" : "800 m²"}
          </text>
        </g>
      </svg>
      <figcaption>
        <div className="absolute left-4 top-4 rounded-full bg-white px-3 py-1.5 text-xs font-semibold text-[#193648] shadow-sm">
          Fictional example
        </div>
        <div className="bg-white px-4 py-4 sm:px-6 sm:py-5">
          <div
            role="group"
            aria-label="Compare the two sources"
            className="flex gap-1 rounded-xl bg-[#edf1f2] p-1"
          >
            {[false, true].map((v, i) => (
              <button
                key={i}
                type="button"
                aria-pressed={review === v}
                onClick={() => {
                  setReview(v);
                  stage("preview");
                }}
                className="flex min-h-11 flex-1 items-center justify-center gap-2 rounded-lg px-1 text-sm font-semibold text-[#455868] transition-colors aria-pressed:bg-[#102b3c] aria-pressed:text-white"
              >
                {v ? <FileSearch size={16} /> : <MoveDiagonal size={16} />}
                {v ? "Survey diagram" : "Listing"}
              </button>
            ))}
          </div>
          <div aria-live="polite" className="mt-4 min-h-[5.3rem]">
            <p className="text-lg font-semibold tracking-tight">
              {review ? "50 m² less than advertised" : "“800 m² with room for a cottage”"}
            </p>
            <p className="mt-1 text-sm leading-6 text-[#455868]">
              {review
                ? "Ask the seller to explain the difference. A survey diagram alone cannot tell you whether a cottage is allowed."
                : "That’s the seller’s claim. Compare it with the survey diagram before you decide what to offer."}
            </p>
          </div>
        </div>
      </figcaption>
    </figure>
  );
}
