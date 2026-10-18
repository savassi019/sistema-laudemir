import { AlertTriangle, CalendarClock, ChevronDown, ChevronRight } from "lucide-react";
import Link from "next/link";

export type DashboardAlert = {
  id: string;
  title: string;
  description: string;
  priority: "urgent" | "warning" | "info";
  dateLabel?: string;
  href: string;
  action: string;
};

export type DashboardAlertGroup = {
  id: string;
  label: string;
  items: DashboardAlert[];
  summary?: string;
};

const PRIORITIES = {
  urgent: { label: "Urgente", rank: 0, style: "border-red-400/20 bg-red-400/10 text-red-300" },
  warning: { label: "Atenção", rank: 1, style: "border-amber-300/20 bg-amber-300/10 text-amber-200" },
  info: { label: "Programado", rank: 2, style: "border-sky-300/20 bg-sky-300/10 text-sky-200" },
};

export function DashboardAlertGroups({ groups }: { groups: DashboardAlertGroup[] }) {
  const visibleGroups = groups.filter((group) => group.items.length > 0);
  if (visibleGroups.length === 0) return null;

  return (
    <section aria-label="Pendências por módulo" className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2 px-1">
        <h2 className="text-sm font-semibold text-white">Pendências por módulo</h2>
        <p className="text-xs text-[#9a958b]">Toque para conferir os detalhes</p>
      </div>
      {visibleGroups.map((group) => {
        const items = [...group.items].sort((a, b) => PRIORITIES[a.priority].rank - PRIORITIES[b.priority].rank);
        const urgent = items.filter((item) => item.priority === "urgent").length;
        const warning = items.filter((item) => item.priority === "warning").length;
        return (
          <details key={group.id} className="group overflow-hidden rounded-2xl border border-white/10 bg-[#101412]">
            <summary className="flex min-h-16 cursor-pointer list-none items-center gap-3 p-3.5 active:bg-white/[0.04] [&::-webkit-details-marker]:hidden">
              <span className={`flex size-10 shrink-0 items-center justify-center rounded-xl ${urgent ? "bg-red-400/10 text-red-300" : warning ? "bg-amber-300/10 text-amber-200" : "bg-sky-300/10 text-sky-200"}`}>
                {urgent || warning ? <AlertTriangle className="size-4" aria-hidden="true" /> : <CalendarClock className="size-4" aria-hidden="true" />}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold text-white">{group.label}</span>
                <span className="mt-0.5 block text-xs text-[#9a958b]">
                  {items.length} {items.length === 1 ? "pendência" : "pendências"}
                  {urgent ? ` · ${urgent} urgente${urgent === 1 ? "" : "s"}` : warning ? " · precisa de atenção" : " · próximos dias"}
                </span>
              </span>
              <ChevronDown className="size-4 shrink-0 text-[#9a958b] transition-transform group-open:rotate-180" aria-hidden="true" />
            </summary>
            <div className="divide-y divide-white/[0.06] border-t border-white/[0.07]">
              {items.map((item) => (
                <Link key={item.id} href={item.href} className="flex min-h-20 items-center gap-3 px-3.5 py-3 active:bg-white/[0.04]">
                  <span className="min-w-0 flex-1 space-y-1">
                    <span className="block break-words text-sm font-medium text-white">{item.title}</span>
                    <span className="block break-words text-xs text-[#9a958b]">{item.description}</span>
                    <span className="flex flex-wrap items-center gap-2 pt-1">
                      <span className={`rounded-md border px-2 py-0.5 text-[10px] font-semibold ${PRIORITIES[item.priority].style}`}>{PRIORITIES[item.priority].label}</span>
                      {item.dateLabel ? <span className="text-[11px] text-[#9a958b]">{item.dateLabel}</span> : null}
                    </span>
                    <span className="block pt-1 text-xs font-medium text-[#d1b77f]">{item.action}</span>
                  </span>
                  <ChevronRight className="size-4 shrink-0 text-[#7e786d]" aria-hidden="true" />
                </Link>
              ))}
            </div>
            {group.summary ? <p className="border-t border-white/[0.07] px-3.5 py-3 text-xs text-[#c9c2b4]">{group.summary}</p> : null}
          </details>
        );
      })}
    </section>
  );
}
