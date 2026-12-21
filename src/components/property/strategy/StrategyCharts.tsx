import type { BudgetRow, HomeBudget } from "@/lib/research/homeBudget";

const currency = new Intl.NumberFormat("en-ZA", {
  style: "currency",
  currency: "ZAR",
  maximumFractionDigits: 0,
});
const palette = ["#166c70", "#ef8439", "#465990", "#95aaca"];

function CostBreakdown({
  label,
  total,
  rows,
}: {
  label: string;
  total: number;
  rows: BudgetRow[];
}) {
  return (
    <section className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
      <h5 className="text-base font-semibold text-slate-600">{label}</h5>
      <div className="mt-1 break-words text-3xl font-semibold tracking-tight text-slate-950 tabular-nums">
        {currency.format(total)}
      </div>
      <div aria-hidden="true" className="my-5 flex h-3 overflow-hidden rounded-full bg-slate-100">
        {rows.map(([name, amount], index) => (
          <span key={name} style={{ flex: amount, backgroundColor: palette[index] }} />
        ))}
      </div>
      <dl className="space-y-3">
        {rows.map(([name, amount], index) => (
          <div key={name} className="flex flex-wrap items-baseline justify-between gap-x-2 text-sm">
            <dt className="flex items-center gap-2 text-slate-700">
              <span
                className="size-2.5 shrink-0 rounded-sm"
                style={{ backgroundColor: palette[index] }}
              />
              {name}
            </dt>
            <dd className="font-semibold tabular-nums">{currency.format(amount)}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

export function HomeResults({ budget }: { budget: HomeBudget }) {
  const { totals, excluded } = budget;
  return (
    <section className="rounded-2xl bg-slate-100 p-3 sm:p-5">
      <h4 className="text-xl font-semibold tracking-tight">3. What will it cost to live here?</h4>
      {!totals ? (
        <ul
          className="mt-3 list-disc space-y-1 rounded-xl bg-amber-50 p-4 pl-8 text-base text-amber-950"
          aria-live="polite"
        >
          {budget.issues.map((issue) => (
            <li key={issue}>{issue}</li>
          ))}
        </ul>
      ) : (
        <>
          <p className="mt-2 mb-4 text-base text-slate-700">
            {budget.cash
              ? "Cash purchase. No monthly bond payment."
              : "Estimated bond of " + currency.format(totals.loanAmount) + " after your deposit."}
          </p>
          {excluded.length > 0 && (
            <p className="mb-4 border-l-4 border-orange-400 bg-white p-3 text-sm leading-6 text-slate-700">
              <strong>These estimates exclude blank costs.</strong> Still to check ·{" "}
              {excluded.join(", ")}.
            </p>
          )}
          <div className="grid gap-3 @min-[36rem]/results:grid-cols-2">
            <CostBreakdown
              label="Cash needed upfront"
              total={totals.cashNeeded}
              rows={totals.upfront}
            />
            <CostBreakdown
              label="Monthly home cost"
              total={totals.perMonth}
              rows={totals.monthly}
            />
          </div>
          {!budget.cash && (
            <div className="mt-3 rounded-2xl bg-[#102638] p-5 text-white">
              <h5 className="font-semibold text-teal-200">
                If the interest rate rises by 1 percentage point
              </h5>
              <p className="mt-1 text-base leading-6">
                Your monthly estimate rises to <strong>{currency.format(totals.higherRate)}</strong>
                , an extra {currency.format(totals.higherRate - totals.perMonth)} a month.
              </p>
            </div>
          )}
          <p className="mt-3 text-sm leading-6 text-slate-600">
            Estimates use your inputs, rounded to rand. Check buying costs and bond terms with your
            conveyancer and bank before you commit.
          </p>
        </>
      )}
    </section>
  );
}

export function MoneyComparison({ title, rows }: { title: string; rows: BudgetRow[] }) {
  const scale = Math.max(...rows.map(([, value]) => Math.abs(value)));
  if (!scale || !Number.isFinite(scale)) return null;
  const signed = rows.some(([, value]) => value < 0);
  return (
    <figure className="rounded-2xl border border-slate-200 bg-white p-5">
      <figcaption className="text-lg font-semibold text-slate-900">{title}</figcaption>
      {rows.map(([label, value], index) => (
        <div key={label} className="mt-4">
          <div className="flex flex-wrap justify-between gap-x-2 text-sm text-slate-700">
            <span>{label}</span>
            <strong className="tabular-nums">{currency.format(value)}</strong>
          </div>
          <div
            aria-hidden="true"
            className="relative mt-1.5 h-3 overflow-hidden rounded bg-slate-100"
          >
            {signed && <span className="absolute inset-y-0 left-1/2 w-px bg-slate-500" />}
            <span
              className="absolute inset-y-0 rounded-sm"
              style={{
                width: ((signed ? 50 : 100) * Math.abs(value)) / scale + "%",
                ...(value < 0 ? { right: "50%" } : { left: signed ? "50%" : "0" }),
                backgroundColor: value < 0 ? "#b44338" : palette[index % palette.length],
              }}
            />
          </div>
        </div>
      ))}
      {signed && (
        <p className="mt-3 text-sm text-slate-600">
          Zero is in the middle. Values to the left are negative.
        </p>
      )}
    </figure>
  );
}
