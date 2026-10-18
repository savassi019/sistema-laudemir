import { ArrowLeftRight, ReceiptText } from "lucide-react";
import { redirect } from "next/navigation";

import { MetricCard } from "@/components/dashboard/metric-card";
import { DailyClosePanel } from "@/components/financeiro/daily-close-panel";
import { FinanceEntries } from "@/components/financeiro/finance-entries";
import { SectionCard } from "@/components/ui/section-card";
import { requireSession } from "@/lib/auth";
import { getFinanceOverview } from "@/server/services/finance-service";
import { getDailyCloseSnapshot } from "@/server/services/daily-close-service";

export const dynamic = "force-dynamic";

export default async function FinancePage({ searchParams }: { searchParams: Promise<{ entry?: string | string[]; module?: string | string[]; status?: string | string[] }> }) {
  const session = await requireSession("FINANCE");

  // Funcionario de campo nao ve valores em lugar nenhum. Nas telas de modulo
  // isso ja valia (hideFinancials), mas esta pagina so checava o modulo —
  // bastava liberar Financeiro pra ele ver o caixa inteiro.
  if (session.role === "STAFF") {
    redirect("/dashboard?denied=1");
  }

  const dailyOnly = session.role === "ADMIN";
  const query = await searchParams;
  const initialEntryId = typeof query.entry === "string" && /^[a-zA-Z0-9_-]{1,128}$/.test(query.entry) ? query.entry : undefined;
  const initialModule = typeof query.module === "string" && /^[A-Z_]{1,40}$/.test(query.module) ? query.module : undefined;
  const initialStatus = query.status === "atrasado" ? "atrasado" : "todos";
  const [finance, dailyClose] = await Promise.all([
    getFinanceOverview(session),
    session.role === "OWNER" ? getDailyCloseSnapshot(session) : Promise.resolve(null),
  ]);

  return (
    <div className="space-y-6">
      <section className="rounded-[32px] border border-[rgba(245,241,232,0.1)] bg-[linear-gradient(135deg,rgba(17,22,20,0.9),rgba(138,161,124,0.13))] p-5 md:p-8">
        <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
          <div className="space-y-3">
            <p className="text-xs uppercase tracking-[0.3em] text-[#9a958b]">
              {dailyOnly ? "Financeiro de hoje" : "Motor financeiro central"}
            </p>
            <h1 className="text-3xl font-semibold tracking-tight text-white md:text-4xl">
              {dailyOnly
                ? "Entradas, despesas e saldo somente do dia atual."
                : "Entradas, saídas, despesas, parciais e dívidas no mesmo histórico."}
            </h1>
            <p className="max-w-3xl text-sm leading-7 text-[#c9c2b4] md:text-base">
              {dailyOnly
                ? "O consolidado de outros dias e o total geral ficam disponíveis apenas para o dono."
                : "O financeiro consolida os dados dos módulos, com histórico, comprovantes e situação de cada lançamento."}
            </p>
          </div>

          <div className="rounded-[28px] border border-[rgba(245,241,232,0.1)] bg-[#0b0f0e]/50 p-5">
            <div className="mb-3 flex items-center gap-2 text-white">
              <ArrowLeftRight className="size-4 text-[#d1a04f]" />
              <p className="font-medium">Regras consideradas</p>
            </div>
            <ul className="space-y-2 text-sm leading-6 text-[#c9c2b4]">
              <li>Pagamentos parciais mantêm saldo restante auditável.</li>
              <li>Descontos e juros ficam separados do valor principal.</li>
              <li>Status visual diferencia pago, parcial, pendente e atrasado.</li>
            </ul>
          </div>
        </div>
      </section>

      <section className="grid gap-4 sm:grid-cols-2 2xl:grid-cols-4">
        {finance.cards.map((metric) => (
          <MetricCard key={metric.label} metric={metric} />
        ))}
      </section>

      {dailyClose ? <DailyClosePanel snapshot={dailyClose} /> : null}

      <SectionCard
        title={dailyOnly ? "Lançamentos de hoje" : "Lançamentos recentes"}
        subtitle={dailyOnly ? "Movimentações registradas no dia atual." : "Histórico financeiro por módulo, cliente e situação."}
        action={
          <div className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] px-4 py-2 text-xs uppercase tracking-[0.22em] text-slate-300">
            <ReceiptText className="size-4" />
            Comprovantes preparados
          </div>
        }
      >
        <div id="lancamentos" className="scroll-mt-24">
          <FinanceEntries key={`${initialEntryId ?? ""}:${initialModule ?? ""}:${initialStatus}`} entries={finance.entries} initialEntryId={initialEntryId} initialModule={initialModule} initialStatus={initialStatus} />
        </div>
      </SectionCard>
    </div>
  );
}
