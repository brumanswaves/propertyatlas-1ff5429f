import { AlertTriangle, CheckCircle2, HelpCircle, Lightbulb, ListChecks } from "lucide-react";
import type { FiveQuestionReportContent } from "@/lib/reports/fiveQuestionReport";

const SECTIONS = [
  { key: "known", eyebrow: "Available evidence", title: "What do we know?", icon: CheckCircle2 },
  { key: "potential", eyebrow: "Potential", title: "What appears possible?", icon: Lightbulb },
  { key: "risks", eyebrow: "Risks", title: "What could be a problem?", icon: AlertTriangle },
  {
    key: "unknowns",
    eyebrow: "Unknowns & conflicts",
    title: "What do we not know yet?",
    icon: HelpCircle,
  },
  {
    key: "nextSteps",
    eyebrow: "Next actions",
    title: "What should be verified next?",
    icon: ListChecks,
  },
] as const;

export function FiveQuestionReportGrid({ content }: { content: FiveQuestionReportContent }) {
  return (
    <div className="grid gap-4 md:grid-cols-2 print:block">
      {SECTIONS.map((section) => {
        const Icon = section.icon;
        const items = content[section.key];
        return (
          <section
            key={section.key}
            className="rounded-2xl border border-[#0D1B2A]/15 bg-white p-4 last:col-span-full sm:p-5 print:mb-3 print:p-3"
          >
            <div className="flex items-start gap-3">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[#0D1B2A] text-white">
                <Icon className="h-4 w-4" />
              </span>
              <div>
                <div className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#a33c0a]">
                  {section.eyebrow}
                </div>
                <h3 className="mt-1 text-lg font-semibold tracking-tight text-[#0D1B2A]">
                  {section.title}
                </h3>
              </div>
            </div>
            <ul className="mt-4 space-y-2">
              {items.map((item, index) => (
                <li
                  key={index}
                  className="whitespace-pre-line border-t border-slate-200 pt-3 text-[15px] leading-6 text-[#273d50] [overflow-wrap:anywhere] print:break-inside-avoid print:text-sm"
                >
                  {item}
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
