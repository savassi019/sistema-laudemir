"use client";

import type { ComponentType } from "react";

import {
  ArrowLeft,
  Award,
  Banknote,
  Gauge,
  ChevronRight,
  ClipboardList,
  History,
  Inbox,
  CalendarDays,
  FileCheck2,
  MapPin,
  Receipt,
  Route,
  Search,
  UserPlus,
  WalletCards,
} from "lucide-react";
import { useState } from "react";

import { BilliardForm } from "@/components/modules/billiard-form";
import { BilliardHistoryOverview } from "@/components/modules/billiard-history-overview";
import { BxForm } from "@/components/modules/bx-form";
import { BxPrizeSection } from "@/components/modules/bx-prize-section";
import { CarretaKidsForm } from "@/components/modules/carreta-kids-form";
import { EmployeeDailyCashPanel } from "@/components/modules/employee-daily-cash-panel";
import { MachineContractForm } from "@/components/modules/machine-contract-form";
import { MarketEntryForm } from "@/components/modules/market-entry-form";
import { MarketingCalendar } from "@/components/modules/marketing-calendar";
import { MarketingHome } from "@/components/modules/marketing-home";
import { MarketingCrmView } from "@/components/modules/marketing-crm-view";
import { ModuleAccountsPayable } from "@/components/modules/module-accounts-payable";
import { ModuleClientRegistrationForm } from "@/components/modules/module-client-registration-form";
import { ModuleReceiptCenter } from "@/components/modules/module-receipt-center";
import { MarketingAccounts } from "@/components/modules/marketing-accounts";
import { ModuleFinanceSection } from "@/components/modules/module-finance-section";
import { ModuleHistoryOverview } from "@/components/modules/module-history-overview";
import { PersonalFinanceForm } from "@/components/modules/personal-finance-form";
import { PlatformOnlineForm } from "@/components/modules/platform-online-form";
import { PlushForm } from "@/components/modules/plush-form";
import { RentalForm } from "@/components/modules/rental-form";
import { RoutesSection } from "@/components/modules/routes-section";
import { SlotForm } from "@/components/modules/slot-form";
import { cn } from "@/lib/cn";
import { formatCurrency } from "@/lib/format";
import { MODULE_CAPABILITIES } from "@/lib/module-capabilities";
import type { ModuleFinancialEntryItem } from "@/server/services/finance-service";
import type { ModuleClientItem, ModuleSlug } from "@/server/services/module-record-service";
import type { ModuleScopeSummary } from "@/server/services/module-scope-service";
import type { ClientListItem, ClientVisitSummary } from "@/types/app";

type SectionKey = "operacao" | "visita" | "gastos-equipe" | "premio" | "rotas" | "calendario" | "clientes" | "financeiro" | "contas-pagar" | "comprovantes" | "historico";

type ModuleFormProps = {
  hideFinancials?: boolean;
  startAtRegistration?: boolean;
  initialClientName?: string;
  initialPhone?: string;
  initialClientId?: string;
};

const formMap: Record<string, ComponentType<ModuleFormProps>> = {
  "carreta-kids": CarretaKidsForm,
  locacao: RentalForm,
  "maquinas-de-pelucia": PlushForm,
  bx: BxForm,
  "bilhar-pebolim": BilliardForm,
  "h-caca-niquel": SlotForm,
  "credito-financeiro": MachineContractForm,
  "mercado-autonomo": MarketEntryForm,
  marketing: MarketingCrmView,
  "plataforma-online": PlatformOnlineForm,
  "financas-pessoais": PersonalFinanceForm,
};

type SectionCfg = {
  label: string;
  description: string;
  icon: React.ElementType;
  accent: string;
  accentBg: string;
  accentText: string;
};

const SECTION_CFG: Record<SectionKey, SectionCfg> = {
  operacao:      { label: "Operação",   description: "Registrar fechamento",    icon: ClipboardList, accent: "#d1a04f", accentBg: "bg-[#d1a04f]/15", accentText: "text-[#f3dfae]" },
  visita:        { label: "Visita",     description: "Fechar ponto e registrar visita", icon: MapPin, accent: "#a78bfa", accentBg: "bg-[#a78bfa]/15", accentText: "text-[#c4b5fd]" },
  "gastos-equipe": { label: "Gastos da equipe", description: "Caixa diário e comprovantes", icon: Banknote, accent: "#fbbf24", accentBg: "bg-[#fbbf24]/15", accentText: "text-[#fde68a]" },
  premio:        { label: "Prêmio",     description: "Dinheiro liberado pela máquina", icon: Award, accent: "#b46c5d", accentBg: "bg-[#b46c5d]/15", accentText: "text-[#f0a08f]" },
  rotas:         { label: "Rotas",      description: "Pontos agrupados por rota", icon: Route,  accent: "#a78bfa", accentBg: "bg-[#a78bfa]/15", accentText: "text-[#c4b5fd]" },
  calendario:    { label: "Calendário", description: "Conteúdos e reuniões do mês", icon: CalendarDays, accent: "#60a5fa", accentBg: "bg-[#60a5fa]/15", accentText: "text-[#93c5fd]" },
  clientes:      { label: "Clientes",   description: "Pontos cadastrados",      icon: UserPlus,      accent: "#60a5fa", accentBg: "bg-[#60a5fa]/15", accentText: "text-[#93c5fd]" },
  financeiro:    { label: "Financeiro", description: "Entradas, saídas e relatório", icon: WalletCards,   accent: "#4ade80", accentBg: "bg-[#4ade80]/15", accentText: "text-[#86efac]" },
  "contas-pagar":{ label: "Contas",     description: "A pagar e receber",       icon: Receipt,       accent: "#fb923c", accentBg: "bg-[#fb923c]/15", accentText: "text-[#fdba74]" },
  comprovantes:  { label: "Comprovantes", description: "Reenviar ou baixar uma via", icon: FileCheck2, accent: "#38bdf8", accentBg: "bg-[#38bdf8]/15", accentText: "text-[#7dd3fc]" },
  historico:     { label: "Histórico",  description: "Registros anteriores",    icon: History,       accent: "#c8bef5", accentBg: "bg-[#c8bef5]/12", accentText: "text-[#ddd6fe]" },
};

const ALL_SECTIONS: SectionKey[] = ["operacao", "visita", "gastos-equipe", "premio", "rotas", "calendario", "clientes", "financeiro", "contas-pagar", "comprovantes", "historico"];

export function ModuleWorkspace({
  slug,
  moduleTitle,
  summary,
  clients = [],
  overdueClients = [],
  moduleClients = [],
  financialEntries = [],
  financeInitialFrom,
  financeInitialTo,
  financeDailyOnly = false,
  hideFinancials = false,
  canReviewEmployeeCash = false,
  initialMarketingContentId,
}: {
  slug: string;
  moduleTitle: string;
  summary: ModuleScopeSummary;
  clients?: ClientListItem[];
  overdueClients?: ClientVisitSummary[];
  moduleClients?: ModuleClientItem[];
  financialEntries?: ModuleFinancialEntryItem[];
  financeInitialFrom?: string;
  financeInitialTo?: string;
  financeDailyOnly?: boolean;
  hideFinancials?: boolean;
  canReviewEmployeeCash?: boolean;
  initialMarketingContentId?: string;
}) {
  const capabilities = MODULE_CAPABILITIES[slug as ModuleSlug];
  const hasClientConcept = capabilities?.clients ?? false;
  const hasVisitTracking = capabilities?.visit ?? false;
  const hasRoutes = capabilities?.routes ?? false;
  const hasCalendar = capabilities?.calendar ?? false;
  const hasPremio = capabilities?.prize ?? false;
  const hasEmployeeCash = capabilities?.employeeCash ?? false;
  const needsClientPreselect = hasVisitTracking;
  // No Marketing o calendario e a tela principal: o menu de abas na frente
  // fazia o modulo parecer generico, igual aos de campo.
  const [activeSection, setActiveSection] = useState<SectionKey | null>(
    hasCalendar ? "calendario" : null,
  );
  const [showRegisterForm, setShowRegisterForm] = useState(false);
  const [visitPreset, setVisitPreset] = useState<{ id?: string; name: string; phone: string } | null>(null);
  const [clientSearch, setClientSearch] = useState("");
  const [rotaVisita, setRotaVisita] = useState<number | null>(null);

  const Form = formMap[slug];

  function resetVisitFlow() {
    setVisitPreset(null);
    setClientSearch("");
    setRotaVisita(null);
  }

  function openSection(key: SectionKey) {
    if (key === "visita") resetVisitFlow();
    setActiveSection(key);
  }

  function closeActiveSection() {
    if (activeSection === "visita") resetVisitFlow();
    setActiveSection(null);
  }

  const visibleSections = ALL_SECTIONS.filter((k) => {
    if (k === "operacao"      && hasVisitTracking)    return false; // Visita absorve o fechamento
    if (k === "visita"        && !hasVisitTracking)   return false;
    if (k === "gastos-equipe" && !hasEmployeeCash)    return false;
    if (k === "premio"        && (!hasPremio || hideFinancials)) return false;
    if (k === "rotas"         && !hasRoutes)          return false;
    if (k === "calendario"    && !hasCalendar)        return false;
    // "Contratos" e uma lista generica compartilhada com os outros modulos:
    // cards sem clique, e o botao "Novo" nem abre um cadastro de verdade --
    // embute a tela inteira de Clientes e funil (formMap.marketing e o
    // MarketingCrmView completo, que nao aceita startAtRegistration).
    // Reportado pelo usuario: "nao tem como fazer nada nem visualizar os
    // contratos, apenas criar um novo". Tudo que ela deveria fazer ja existe,
    // completo (buscar, ver, editar, excluir), em Clientes e funil.
    if (k === "clientes"      && (!hasClientConcept || hasCalendar)) return false;
    // "Financeiro" generico ficou escondido no Marketing: usa a MESMA
    // tabela dos Lancamentos por cliente sem se falar com eles (um
    // lancamento feito ali nao aparecia no relatorio de nenhum cliente).
    // "Contas" o usuario pediu de volta -- agora renderiza MarketingAccounts
    // (abaixo), uma tela dedicada que le a mesma tabela dos Lancamentos
    // (cliente + despesas da agencia juntos), entao nao reabre o problema.
    if (k === "financeiro"    && (hideFinancials || !capabilities?.finance)) return false;
    if (k === "contas-pagar"  && hideFinancials)                  return false;
    if (k === "comprovantes"  && (!capabilities?.receipts || hideFinancials)) return false;
    return true;
  });

  const pendingCount = financialEntries.filter(
    (e) => e.status === "PENDING" || e.status === "PARTIAL",
  ).length;

  /*
   * Barra de navegacao do Marketing.
   *
   * As abas so chamavam setActiveSection(key), nunca null -- entrando em
   * qualquer uma delas o painel (funil, atrasados, contadores) ficava
   * inalcancavel ate recarregar a pagina. O chip "Painel" e o caminho de
   * volta, e a mesma barra aparece nas duas telas para a navegacao nao
   * sumir do nada.
   */
  const navChips = hasCalendar ? (
    <div className="flex gap-1.5 overflow-x-auto pb-0.5">
      {[null, ...visibleSections].map((key) => {
        const c = key === null
          ? { label: "Painel", icon: Gauge }
          : rotuloDaSecao(SECTION_CFG[key], key, true);
        const Ic = c.icon;
        const ativo = key === activeSection;
        return (
          <button
            key={key ?? "painel"}
            type="button"
            onClick={() => setActiveSection(key)}
            className={cn(
              "flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl border px-3 text-xs font-medium transition",
              ativo
                // Marketing usa roxo (a identidade que ja existia em Clientes
                // e funil), nao o dourado dos modulos de campo -- pedido do
                // usuario: "nao tem nada a ver com os outros modulos".
                ? "border-[#7b6fc0]/40 bg-[#7b6fc0]/12 text-[#c8bef5]"
                : "border-white/10 bg-white/[0.03] text-[#9a958b] active:bg-white/[0.07]",
            )}
          >
            <Ic className="size-3.5" />
            {c.label}
          </button>
        );
      })}
    </div>
  ) : null;

  // ── SECTION DETAIL VIEW ────────────────────────────────────────────────────
  if (activeSection) {
    const cfg = SECTION_CFG[activeSection];
    const Icon = cfg.icon;

    return (
      <section className="space-y-3">
        {/* Cabeçalho da seção */}
        {hasCalendar ? (
          navChips
        ) : (
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={closeActiveSection}
              /* Voltar e usado o tempo todo no celular; 32px era alvo pequeno demais. */
              className="flex size-11 shrink-0 items-center justify-center rounded-xl border border-[rgba(245,241,232,0.1)] bg-white/[0.03] text-[#9a958b] transition hover:text-white active:scale-95"
            >
              <ArrowLeft className="size-4" />
            </button>
            <div className={cn("flex size-8 shrink-0 items-center justify-center rounded-xl", cfg.accentBg)}>
              <Icon className={cn("size-4", cfg.accentText)} />
            </div>
            <h2 className="text-base font-bold text-white">{cfg.label}</h2>
          </div>
        )}

        {/* Conteúdo da seção */}
        {activeSection === "operacao" ? (
          <div className="rounded-2xl border border-[rgba(245,241,232,0.08)] bg-[#0b0f0e]/35 p-4">
            {Form ? (
              <Form hideFinancials={hideFinancials} />
            ) : (
              <p className="text-sm text-[#9a958b]">Formulário pendente.</p>
            )}
          </div>
        ) : null}

        {activeSection === "calendario" ? <MarketingCalendar hideFinancials={hideFinancials} initialContentId={initialMarketingContentId} /> : null}

        {activeSection === "rotas" ? (
          <RoutesSection
            hideFinancials={hideFinancials}
            onAbrirPonto={(p) => {
              // Vai direto pro fechamento daquele ponto, sem passar pela
              // lista da Visita — o ponto ja foi escolhido aqui.
              setVisitPreset({ id: p.id, name: p.name, phone: p.phone ?? "" });
              setActiveSection("visita");
            }}
          />
        ) : null}

        {activeSection === "visita" ? (
          <div className="space-y-3">
            {/* Etapa 1 – Selecionar ponto (lista unificada com badges de atraso) */}
            {needsClientPreselect && visitPreset === null ? (() => {
              const overdueMap = new Map(overdueClients.map((c) => [c.clientId, c.daysSinceVisit]));
              const filtered = clients.filter((c) => {
                const busca =
                  c.name.toLowerCase().includes(clientSearch.toLowerCase()) ||
                  c.city?.toLowerCase().includes(clientSearch.toLowerCase());
                const naRota =
                  rotaVisita === null || (c.routeNumber ?? 0) === rotaVisita;
                return busca && naRota;
              });
              const overdueCount = clients.filter((c) => overdueMap.has(c.id)).length;
              // O funcionario faz uma rota por vez: agrupar encurta a lista.
              const rotasDaLista = hasRoutes
                ? [...new Set(clients.map((c) => c.routeNumber ?? 0))]
                    .filter((n) => n > 0)
                    .sort((a, b) => a - b)
                : [];
              return (
                <div className="space-y-2">
                  <div className="flex items-center gap-2 px-1">
                    <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#9a958b]">
                      Selecionar ponto
                    </p>
                    {overdueCount > 0 && (
                      <span className="flex items-center gap-1 rounded-full bg-[#f87171]/12 px-2 py-0.5 text-[10px] font-semibold text-[#f87171]">
                        <span className="size-1.5 animate-pulse rounded-full bg-[#f87171]" />
                        {overdueCount} sem fechamento
                      </span>
                    )}
                  </div>

                  {rotasDaLista.length > 1 && (
                    <div className="flex gap-1.5 overflow-x-auto pb-1">
                      <button
                        type="button"
                        onClick={() => setRotaVisita(null)}
                        className={cn(
                          "inline-flex min-h-11 shrink-0 items-center rounded-full border px-3.5 text-xs transition",
                          rotaVisita === null
                            ? "border-[#a78bfa]/40 bg-[#a78bfa]/15 text-[#c4b5fd]"
                            : "border-white/10 bg-white/[0.03] text-[#c9c2b4]",
                        )}
                      >
                        Todas ({clients.length})
                      </button>
                      {rotasDaLista.map((n) => (
                        <button
                          key={n}
                          type="button"
                          onClick={() => setRotaVisita(n)}
                          className={cn(
                            "inline-flex min-h-11 shrink-0 items-center rounded-full border px-3.5 text-xs transition",
                            rotaVisita === n
                              ? "border-[#a78bfa]/40 bg-[#a78bfa]/15 text-[#c4b5fd]"
                              : "border-white/10 bg-white/[0.03] text-[#c9c2b4]",
                          )}
                        >
                          Rota {String(n).padStart(2, "0")} (
                          {clients.filter((c) => (c.routeNumber ?? 0) === n).length})
                        </button>
                      ))}
                    </div>
                  )}

                  <input
                    type="search"
                    placeholder="Buscar pelo nome..."
                    value={clientSearch}
                    onChange={(e) => setClientSearch(e.target.value)}
                    className="w-full rounded-xl border border-[rgba(245,241,232,0.1)] bg-white/[0.04] px-3 py-3 text-base text-white placeholder:text-[#9a958b] focus:border-[#a78bfa]/40 focus:outline-none md:text-sm"
                  />
                  <div className="space-y-1.5">
                    {filtered.map((c) => {
                      const days = overdueMap.get(c.id);
                      const isOverdue = days !== undefined;
                      return (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => { setVisitPreset({ id: c.id, name: c.name, phone: c.phone }); setClientSearch(""); }}
                          className={cn(
                            "flex w-full items-center gap-3 rounded-xl border px-4 py-3 text-left transition active:scale-[0.99]",
                            isOverdue
                              ? "border-[#f87171]/18 bg-[#1a0f0f]/60 hover:bg-[#1a0f0f]/90"
                              : "border-[rgba(245,241,232,0.08)] bg-white/[0.025] hover:bg-white/[0.05]",
                          )}
                        >
                          <MapPin className={cn("size-4 shrink-0", isOverdue ? "text-[#f87171]" : "text-[#a78bfa]")} />
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-semibold text-white">{c.name}</p>
                            {c.city ? <p className="text-xs text-[#9a958b]">{c.city}</p> : null}
                          </div>
                          {isOverdue ? (
                            <span className="shrink-0 rounded-lg bg-[#f87171]/15 px-2 py-0.5 text-xs font-semibold text-[#f87171]">
                              {days! >= 999 ? "nunca" : `${days}d`}
                            </span>
                          ) : (
                            <ChevronRight className="size-4 shrink-0 text-[#5a544c]" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                  <button
                    type="button"
                    onClick={() => setVisitPreset({ name: "", phone: "" })}
                    className="min-h-11 w-full pt-1 text-center text-xs text-[#9a958b] underline underline-offset-2 transition hover:text-white active:text-white"
                  >
                    + Novo ponto não cadastrado
                  </button>
                </div>
              );
            })() : (
              /* Etapa 2 – Formulário */
              <div className="space-y-2">
                <div className="flex items-center gap-2 px-1">
                  <span className="flex size-5 items-center justify-center rounded-full bg-[#a78bfa]/20 text-[10px] font-bold text-[#c4b5fd]">2</span>
                  <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#9a958b]">Fechamento</p>
                  {needsClientPreselect ? (
                    <button
                      type="button"
                      onClick={() => setVisitPreset(null)}
                      className="ml-auto inline-flex min-h-11 items-center text-[11px] text-[#9a958b] underline underline-offset-2 transition hover:text-white active:text-white"
                    >
                      ← Voltar
                    </button>
                  ) : null}
                </div>
                {visitPreset?.name ? (
                  <div className="flex items-center gap-3 rounded-xl border border-[#a78bfa]/25 bg-[#a78bfa]/8 px-4 py-2.5">
                    <MapPin className="size-3.5 shrink-0 text-[#c4b5fd]" />
                    <p className="flex-1 text-sm font-semibold text-[#c4b5fd]">{visitPreset.name}</p>
                  </div>
                ) : null}
                <div className="rounded-2xl border border-[rgba(245,241,232,0.08)] bg-[#0b0f0e]/35 p-4">
                  {Form ? (
                    <Form
                      key={visitPreset?.id ?? visitPreset?.name ?? "no-preset"}
                      hideFinancials={hideFinancials}
                      initialClientName={visitPreset?.name}
                      initialPhone={visitPreset?.phone}
                      initialClientId={visitPreset?.id}
                    />
                  ) : (
                    <p className="text-sm text-[#9a958b]">Formulário pendente.</p>
                  )}
                </div>
              </div>
            )}
          </div>
        ) : null}

        {activeSection === "premio" ? (
          <BxPrizeSection hideFinancials={hideFinancials} />
        ) : null}

        {activeSection === "gastos-equipe" ? (
          <EmployeeDailyCashPanel slug={slug} canReview={canReviewEmployeeCash} />
        ) : null}

        {activeSection === "clientes" ? (
          <ClientesSection
            slug={slug}
            moduleClients={moduleClients}
            showRegisterForm={showRegisterForm}
            setShowRegisterForm={setShowRegisterForm}
            hideFinancials={hideFinancials}
          />
        ) : null}

        {activeSection === "financeiro" ? (
          <ModuleFinanceSection
            slug={slug}
            moduleTitle={moduleTitle}
            initialEntries={financialEntries}
            initialFromDate={financeInitialFrom}
            initialToDate={financeInitialTo}
            dailyOnly={financeDailyOnly}
          />
        ) : null}

        {activeSection === "contas-pagar" ? (
          hasCalendar ? (
            <MarketingAccounts hideFinancials={hideFinancials} />
          ) : (
            <ModuleAccountsPayable slug={slug} initialEntries={financialEntries} />
          )
        ) : null}

        {activeSection === "comprovantes" ? (
          <ModuleReceiptCenter slug={slug} />
        ) : null}

        {activeSection === "historico" ? (
          slug === "bilhar-pebolim" ? (
            <BilliardHistoryOverview hideFinancials={hideFinancials} />
          ) : (
            <ModuleHistoryOverview slug={slug} clients={moduleClients} hideFinancials={hideFinancials} />
          )
        ) : null}
      </section>
    );
  }

  // ── HOME DO MÓDULO ─────────────────────────────────────────────────────────
  return (
    <section className="space-y-3">
      {navChips}

      {/* Marketing tem painel proprio: funil, atrasados e semana valem mais
          que Entradas/Despesas/Resultado, que aqui vivem zerados. */}
      {hasCalendar ? (
        <MarketingHome
          hideFinancials={hideFinancials}
          onAbrirCalendario={() => setActiveSection("calendario")}
          onAbrirClientes={() => setActiveSection("operacao")}
        />
      ) : null}

      {/* Stats compactos */}
      {!hasCalendar && !hideFinancials ? (
        <div className="grid grid-cols-3 gap-2">
          {[
            { label: financeDailyOnly ? "Entradas hoje" : "Entradas",  value: formatCurrency(Number(summary.incomeAmount)),  accent: "#4ade80", dim: "text-[#86efac]" },
            { label: financeDailyOnly ? "Despesas hoje" : "Despesas",  value: formatCurrency(Number(summary.expenseAmount)), accent: "#f87171", dim: "text-[#fca5a5]" },
            { label: financeDailyOnly ? "Resultado hoje" : "Resultado", value: formatCurrency(Number(summary.balanceAmount)), accent: "#60a5fa", dim: "text-[#93c5fd]" },
          ].map((s) => (
            <div
              key={s.label}
              className="rounded-2xl border border-[rgba(245,241,232,0.08)] bg-[#0c100f]/80 px-3 py-3"
              style={{ borderTopColor: s.accent, borderTopWidth: 2 }}
            >
              <p className="text-[9px] font-semibold uppercase tracking-[0.15em] text-[#9a958b]">{s.label}</p>
              <p className={cn("mt-1 text-sm font-bold leading-tight", s.dim)}>{s.value}</p>
            </div>
          ))}
        </div>
      ) : null}

      {/* Pendencias financeiras ficam visiveis ja na entrada do modulo. */}
      {pendingCount > 0 ? (
        <button
          type="button"
          onClick={() => openSection("contas-pagar")}
          className="flex min-h-16 w-full items-center gap-3 rounded-2xl border border-[#fbbf24]/30 bg-[#211a0b]/80 px-4 py-3 text-left active:scale-[0.99]"
        >
          <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[#fbbf24]/12 text-[#fcd34d]">
            <Inbox className="size-5" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-[#fde68a]">
              {pendingCount} {pendingCount === 1 ? "conta pendente" : "contas pendentes"}
            </p>
            <p className="mt-0.5 text-xs text-[#c8ad68]">Abra para receber, pagar ou conferir o saldo.</p>
          </div>
          <ChevronRight className="size-4 shrink-0 text-[#fbbf24]/60" />
        </button>
      ) : null}

      {/* Alerta de visitas atrasadas */}
      {hasVisitTracking && overdueClients.length > 0 ? (
        <button
          type="button"
          onClick={() => openSection("visita")}
          className="flex w-full items-center gap-3 rounded-2xl border border-[#f87171]/25 bg-[#1a0f0f]/70 px-4 py-3 text-left transition hover:bg-[#1a0f0f]/90 active:scale-[0.99]"
        >
          <span className="flex size-2 shrink-0">
            <span className="absolute inline-flex size-2 animate-ping rounded-full bg-[#f87171] opacity-75" />
            <span className="relative inline-flex size-2 rounded-full bg-[#f87171]" />
          </span>
          <p className="flex-1 text-sm font-semibold text-[#f87171]">
            {overdueClients.length} {overdueClients.length === 1 ? "ponto" : "pontos"} sem fechamento há +15 dias
          </p>
          <ChevronRight className="size-4 shrink-0 text-[#f87171]/60" />
        </button>
      ) : null}

      {/* Lista de secoes: menu vertical usado pelos modulos de campo, que nao
          tem barra de chips no topo. No Marketing os chips (navChips, logo
          acima) ja sao a navegacao -- esta lista repetia exatamente as
          mesmas 5 opcoes de novo, so em formato diferente. Reportado pelo
          usuario com print (duas navegacoes iguais na mesma tela). */}
      {!hasCalendar && (
      <div className="overflow-hidden rounded-2xl border border-[rgba(245,241,232,0.08)] bg-[#0b0f0e]/35">
        {visibleSections.map((key, idx) => {
          const cfg = rotuloDaSecao(SECTION_CFG[key], key, hasCalendar);
          const Icon = cfg.icon;
          const isLast = idx === visibleSections.length - 1;
          const badge =
            key === "clientes" ? String(summary.clientsCount) :
            key === "contas-pagar" && pendingCount > 0 ? String(pendingCount) :
            null;
          const hasAlert = key === "visita" && overdueClients.length > 0;

          return (
            <button
              key={key}
              type="button"
              onClick={() => openSection(key)}
              className={cn(
                "flex w-full items-center gap-4 px-4 py-4 text-left transition-colors hover:bg-white/[0.03] active:scale-[0.99]",
                !isLast && "border-b border-[rgba(245,241,232,0.06)]",
              )}
            >
              <div
                className={cn("flex size-9 shrink-0 items-center justify-center rounded-xl", cfg.accentBg)}
              >
                <Icon className={cn("size-4", cfg.accentText)} />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-white">{cfg.label}</p>
                <p className="mt-0.5 text-xs text-[#9a958b]">{cfg.description}</p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                {hasAlert ? (
                  <span className="flex size-2">
                    <span className="absolute inline-flex size-2 animate-ping rounded-full bg-[#f87171] opacity-75" />
                    <span className="relative inline-flex size-2 rounded-full bg-[#f87171]" />
                  </span>
                ) : null}
                {badge ? (
                  <span
                    className="rounded-full border px-2 py-0.5 text-[11px] font-semibold"
                    style={{ borderColor: `${cfg.accent}40`, color: cfg.accentText.replace("text-[", "").replace("]", "") }}
                  >
                    {badge}
                  </span>
                ) : null}
                <ChevronRight className="size-4 text-[#5a544c]" />
              </div>
            </button>
          );
        })}
      </div>
      )}
    </section>
  );
}

// ── Aba Clientes com busca ────────────────────────────────────────────────────

function ClientesSection({
  slug,
  moduleClients,
  showRegisterForm,
  setShowRegisterForm,
  hideFinancials,
}: {
  slug: string;
  moduleClients: ModuleClientItem[];
  showRegisterForm: boolean;
  setShowRegisterForm: (fn: (x: boolean) => boolean) => void;
  hideFinancials: boolean;
}) {
  const [query, setQuery] = useState("");
  const filtered = query.trim()
    ? moduleClients.filter((c) =>
        c.name.toLowerCase().includes(query.toLowerCase()) ||
        c.subtitle?.toLowerCase().includes(query.toLowerCase()),
      )
    : moduleClients;

  // No H, um cliente pode ter varias maquinas -- cada uma virava um card
  // inteiro repetindo o mesmo nome e telefone (reportado como "bagunçado").
  // Agrupa por nome aqui; em modulos com 1 cliente = 1 registro isso nao
  // muda nada (cada grupo continua com 1 item so).
  const groups = Array.from(
    filtered.reduce((map, item) => {
      const arr = map.get(item.name) ?? [];
      arr.push(item);
      map.set(item.name, arr);
      return map;
    }, new Map<string, ModuleClientItem[]>()),
  ).map(([name, items]) => ({ name, items }));

  return (
    <div className="space-y-3">
      <div className="rounded-2xl border border-[rgba(245,241,232,0.08)] bg-[#0b0f0e]/35 p-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-white">Clientes cadastrados</h3>
            <p className="mt-0.5 text-xs text-[#9a958b]">Cadastre aqui mesmo, sem trocar de tela.</p>
          </div>
          <button
            type="button"
            onClick={() => setShowRegisterForm((x) => !x)}
            className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl bg-[#d1a04f] px-3 py-2 text-xs font-semibold text-[#0d0a05] shadow-[0_4px_14px_rgba(209,160,79,0.28)] transition hover:bg-[#daa855] active:scale-95 active:bg-[#daa855]"
          >
            <UserPlus className="size-3.5" />
            {showRegisterForm ? "Ocultar" : "Novo"}
          </button>
        </div>
        {showRegisterForm ? (
          <div className="mt-4 border-t border-[rgba(245,241,232,0.08)] pt-4">
            <ModuleClientRegistrationForm
              slug={slug}
              onSaved={() => setShowRegisterForm(() => false)}
            />
          </div>
        ) : null}
      </div>

      {moduleClients.length > 4 ? (
        <div className="relative">
          <Search className="absolute left-3.5 top-1/2 size-3.5 -translate-y-1/2 text-[#5a544c]" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar por nome ou código..."
            className="min-h-11 w-full rounded-xl border border-[rgba(245,241,232,0.1)] bg-white/[0.04] py-2.5 pl-9 pr-4 text-base text-white outline-none placeholder:text-[#5a544c] focus:border-[#d1a04f]/40 focus:ring-1 focus:ring-[#d1a04f]/20"
          />
        </div>
      ) : null}

      {groups.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[rgba(245,241,232,0.14)] bg-white/[0.02] px-4 py-10 text-center">
          <Inbox className="mb-3 size-7 text-[#5a544c]" />
          <p className="text-sm text-[#9a958b]">
            {query ? "Nenhum cliente encontrado para essa busca." : "Nenhum cliente cadastrado ainda."}
          </p>
        </div>
      ) : (
        <div className="grid gap-2">
          {groups.map(({ name, items }) => {
            const first = items[0];
            const tags = [...new Set(items.flatMap((i) => i.tags))];
            return (
              <article key={name} className="rounded-2xl border border-[rgba(245,241,232,0.08)] bg-white/[0.025] p-3.5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-white">{name}</p>
                    {first.subtitle ? <p className="mt-0.5 truncate text-xs text-[#9a958b]">{first.subtitle}</p> : null}
                  </div>
                  {items.length > 1 ? (
                    <span className="shrink-0 rounded-full border border-[#d1a04f]/25 bg-[#d1a04f]/10 px-2 py-1 text-[11px] font-medium text-[#f3dfae]">
                      {items.length} máquinas
                    </span>
                  ) : first.badge && !hideFinancials ? (
                    <span className="shrink-0 rounded-full border border-[#d1a04f]/25 bg-[#d1a04f]/10 px-2 py-1 text-[11px] font-medium text-[#f3dfae]">
                      {first.badge}
                    </span>
                  ) : null}
                </div>
                {tags.length > 0 ? (
                  <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-[#9a958b]">
                    {tags.map((tag) => <span key={tag}>{tag}</span>)}
                  </div>
                ) : null}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}

/**
 * O catalogo de secoes fala a lingua da operacao de campo ("fechamento",
 * "pontos"). No Marketing isso confunde: nao ha ponto nem fechamento.
 */
function rotuloDaSecao(cfg: SectionCfg, key: SectionKey, ehMarketing: boolean): SectionCfg {
  if (!ehMarketing) return cfg;
  if (key === "operacao") return { ...cfg, label: "Clientes e funil", description: "Contratos, etapas e conteúdos" };
  if (key === "clientes") return { ...cfg, label: "Contratos", description: "Cadastrados no módulo" };
  if (key === "historico") return { ...cfg, label: "Histórico", description: "Contratos anteriores" };
  return cfg;
}
