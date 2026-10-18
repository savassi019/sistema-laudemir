import { AlertTriangle, CheckCircle2, ChevronDown, ChevronRight, CircleDollarSign, ClipboardList, Eye, MapPin, TrendingUp, Users } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";

import { DashboardAlertGroups, type DashboardAlertGroup } from "@/components/dashboard/alert-groups";
import { MetricCard } from "@/components/dashboard/metric-card";
import { NotificationPermissionBanner, PushNotifier } from "@/components/dashboard/push-notifier";
import { requireSession } from "@/lib/auth";
import { formatCurrency } from "@/lib/format";
import { moduleCatalog } from "@/lib/module-catalog";
import { prisma } from "@/lib/prisma";
import { getDashboardOverview } from "@/server/services/dashboard-service";
import { getTodayVisitCount, getUnvisitedClients } from "@/server/services/visit-service";
import { listClients } from "@/server/services/client-service";

export const dynamic = "force-dynamic";

function moduleLabel(module: string) {
  return moduleCatalog.find((item) => item.module === module)?.title
    ?? ({ FINANCE: "Financeiro", GENERAL: "Geral" } as Record<string, string>)[module]
    ?? "Financeiro";
}

function shortDate(date: Date | string) {
  return new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit" }).format(new Date(date));
}

export default async function DashboardPage() {
  const session = await requireSession();
  if (session.role !== "OWNER") redirect("/modulos");

  const orgId = session.organizationId;
  const now = new Date();
  const dateStr = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", weekday: "long", day: "numeric", month: "long" }).format(now);

  // Existing organization scopes and financial sources are preserved.
  const [overview, clients, todayVisitCount] = await Promise.all([
    getDashboardOverview(session),
    listClients(session),
    getTodayVisitCount(session),
  ]);
  const [overdueByModule, delinquentCount, unvisitedClients, overdueContent, soonContent] = await Promise.all([
    prisma.financialEntry.groupBy({
      by: ["module"],
      where: { organizationId: orgId, status: "OVERDUE" },
      _sum: { remainingAmount: true },
      _count: { id: true },
    }).catch(() => []),
    prisma.client.count({ where: { organizationId: orgId, status: "DELINQUENT" } }).catch(() => 0),
    getUnvisitedClients(session, clients, 15),
    prisma.marketingContent.findMany({
      where: { organizationId: orgId, status: "PENDING", contentDate: { lt: now } },
      include: { contract: { select: { name: true } } },
      orderBy: { contentDate: "asc" },
      take: 8,
    }).catch(() => []),
    prisma.marketingContent.findMany({
      where: { organizationId: orgId, status: "PENDING", contentDate: { gte: now, lte: new Date(now.getTime() + 3 * 86_400_000) } },
      include: { contract: { select: { name: true } } },
      orderBy: { contentDate: "asc" },
      take: 8,
    }).catch(() => []),
  ]);

  const overdueModules = overdueByModule
    .map((record) => ({ module: record.module, label: moduleLabel(record.module), total: Number(record._sum.remainingAmount ?? 0), count: record._count.id }))
    .filter((record) => record.total > 0)
    .sort((a, b) => b.total - a.total);
  const totalOverdue = overdueModules.reduce((sum, record) => sum + record.total, 0);
  const openReminders = overview.reminders.filter((reminder) => reminder.status === "aberto");
  const totalAlerts = unvisitedClients.length + overdueContent.length + openReminders.length;
  const allClear = totalAlerts === 0 && soonContent.length === 0 && totalOverdue === 0;
  const groups = new Map<string, DashboardAlertGroup>();
  function group(id: string, label: string) {
    let value = groups.get(id);
    if (!value) { value = { id, label, items: [] }; groups.set(id, value); }
    return value;
  }

  for (const content of overdueContent) {
    group("MARKETING", "Marketing").items.push({
      id: content.id, title: content.title, description: content.contract.name,
      priority: "warning", dateLabel: `Atrasado · ${shortDate(content.contentDate)}`,
      href: `/modulos/marketing?content=${encodeURIComponent(content.id)}`, action: "Ver conteúdo",
    });
  }
  for (const content of soonContent) {
    group("MARKETING", "Marketing").items.push({
      id: content.id, title: content.title, description: content.contract.name,
      priority: "info", dateLabel: `Previsto para ${shortDate(content.contentDate)}`,
      href: `/modulos/marketing?content=${encodeURIComponent(content.id)}`, action: "Ver conteúdo",
    });
  }
  for (const client of unvisitedClients) {
    group("CLIENTS", "Clientes").items.push({
      id: client.clientId, title: client.clientName,
      description: [client.clientCode, client.city].filter(Boolean).join(" · "),
      priority: "warning", dateLabel: client.daysSinceVisit >= 999 ? "Sem visita registrada" : `${client.daysSinceVisit} dias sem visita`,
      href: `/clientes/${encodeURIComponent(client.clientId)}`, action: "Abrir cliente",
    });
  }
  for (const reminder of openReminders) {
    group(reminder.module ?? "FINANCE", moduleLabel(reminder.module ?? "FINANCE")).items.push({
      id: reminder.id, title: reminder.title, description: "Cobrança em aberto",
      priority: new Date(reminder.dueAt) < now ? "urgent" : "warning",
      dateLabel: `Vencimento · ${shortDate(reminder.dueAt)}`,
      href: reminder.href ?? "/financeiro", action: "Conferir lançamento",
    });
  }
  const alertGroups = [...groups.values()].sort((a, b) =>
    Number(b.items.some((item) => item.priority === "urgent")) - Number(a.items.some((item) => item.priority === "urgent")),
  );
  const urgentCount = openReminders.filter((reminder) => new Date(reminder.dueAt) < now).length;
  const hasUrgent = urgentCount > 0 || totalOverdue > 0;

  return (
    <div className="space-y-4">
      <PushNotifier alertCount={totalAlerts} unvisitedCount={unvisitedClients.length} overdueContentCount={overdueContent.length} openRemindersCount={openReminders.length} />

      <section className="rounded-2xl border border-white/10 bg-[#101412] p-4 md:p-5">
        <p className="text-xs capitalize text-[#9a958b]">{dateStr}</p>
        <div className="mt-2 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-2xl font-bold tracking-tight text-white">{allClear ? "Tudo em dia" : "Seu dia, organizado"}</h1>
            <p className="mt-1 text-sm text-[#aab4ad]">{allClear ? "Nenhuma pendência nos indicadores abaixo." : "Confira as pendências de cada módulo e abra o registro para resolver."}</p>
          </div>
          {allClear ? <CheckCircle2 className="size-7 shrink-0 text-emerald-300" aria-hidden="true" /> : <AlertTriangle className={`size-7 shrink-0 ${hasUrgent ? "text-red-300" : "text-amber-200"}`} aria-hidden="true" />}
        </div>
        <div className="mt-4 grid grid-cols-3 gap-2">
          {[
            { value: String(todayVisitCount), label: "visitas hoje", Icon: MapPin, color: "text-emerald-300" },
            { value: String(totalAlerts), label: "alertas", Icon: AlertTriangle, color: hasUrgent ? "text-red-300" : totalAlerts ? "text-amber-200" : "text-emerald-300" },
            { value: String(clients.length), label: "clientes", Icon: Users, color: "text-sky-300" },
          ].map(({ value, label, Icon, color }) => (
            <div key={label} className="rounded-xl border border-white/[0.06] bg-white/[0.02] px-2 py-3 text-center">
              <Icon className={`mx-auto mb-1 size-4 ${color}`} aria-hidden="true" />
              <p className="text-lg font-bold leading-none text-white">{value}</p>
              <p className="mt-1 text-[11px] text-[#9a958b]">{label}</p>
            </div>
          ))}
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          {[
            { href: "/modulos", label: "Módulos", Icon: ClipboardList },
            { href: "/financeiro", label: "Financeiro", Icon: CircleDollarSign },
            { href: "/clientes", label: "Clientes", Icon: Users },
            { href: "/relatorio", label: "Relatório", Icon: TrendingUp },
          ].map(({ href, label, Icon }) => (
            <Link key={href} href={href} className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-white/10 px-3 text-xs font-medium text-[#c9c2b4] active:bg-white/5">
              <Icon className="size-3.5" aria-hidden="true" />{label}
            </Link>
          ))}
        </div>
      </section>

      <DashboardAlertGroups groups={alertGroups} />

      {totalOverdue > 0 ? (
        <details className="group overflow-hidden rounded-2xl border border-white/10 bg-[#101412]">
          <summary className="flex min-h-16 cursor-pointer list-none items-center gap-3 p-3.5 active:bg-white/[0.04] [&::-webkit-details-marker]:hidden">
            <CircleDollarSign className="size-5 shrink-0 text-red-300" aria-hidden="true" />
            <span className="min-w-0 flex-1"><span className="block text-sm font-semibold text-white">Valores em atraso</span><span className="mt-0.5 block text-xs text-[#9a958b]">{delinquentCount > 0 ? `${delinquentCount} clientes inadimplentes · por módulo` : "Cobranças pendentes por módulo"}</span></span>
            <span className="text-sm font-semibold text-red-300">{formatCurrency(totalOverdue)}</span>
            <ChevronDown className="size-4 shrink-0 text-[#9a958b] group-open:rotate-180" aria-hidden="true" />
          </summary>
          <div className="divide-y divide-white/[0.06] border-t border-white/[0.07]">
            {overdueModules.map((item) => (
              <Link key={item.module} href={`/financeiro?module=${encodeURIComponent(item.module)}&status=atrasado#lancamentos`} className="flex min-h-16 items-center gap-3 px-3.5 py-3 active:bg-white/5">
                <span className="min-w-0 flex-1"><span className="block text-sm font-medium text-white">{item.label}</span><span className="block text-xs text-[#9a958b]">{item.count} lançamentos · Conferir cobranças</span></span>
                <span className="text-sm text-red-300">{formatCurrency(item.total)}</span><ChevronRight className="size-4 shrink-0 text-[#9a958b]" />
              </Link>
            ))}
          </div>
        </details>
      ) : null}

      <NotificationPermissionBanner />

      <section>
        <h2 className="mb-2 px-1 text-sm font-semibold text-white">Resumo financeiro</h2>
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">{overview.metrics.map((metric) => <MetricCard key={metric.label} metric={metric} />)}</div>
      </section>
      <section>
        <div className="mb-2 flex items-center justify-between px-1">
          <h2 className="text-sm font-semibold text-white">Acesso rápido</h2>
          <Link href="/modulos" className="inline-flex min-h-11 items-center gap-1 text-xs text-[#9a958b] active:text-white">Ver todos <ChevronRight className="size-3" /></Link>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {[
            { href: "/modulos/bilhar-pebolim", emoji: "🎱", label: "Bilhar / Pebolim" },
            { href: "/modulos/maquinas-de-pelucia", emoji: "🧸", label: "Pelúcia (GRUA)" },
            { href: "/modulos/h-caca-niquel", emoji: "🎰", label: "H" },
            { href: "/modulos/bx", emoji: "📦", label: "BX" },
            { href: "/modulos/marketing", emoji: "📣", label: "Marketing" },
            { href: "/modulos/carreta-kids", emoji: "🎠", label: "Carreta Kids" },
          ].map(({ href, emoji, label }) => (
            <Link key={href} href={href} className="flex min-h-16 items-center gap-2 rounded-2xl border border-white/10 bg-white/[0.02] px-3 py-3 active:bg-white/5">
              <span className="text-xl" aria-hidden="true">{emoji}</span><span className="min-w-0 flex-1 text-sm font-medium text-[#c9c2b4]">{label}</span><Eye className="size-3.5 shrink-0 text-[#7e786d]" aria-hidden="true" />
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}
