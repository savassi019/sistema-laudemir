/**
 * Nomes em portugues para os status guardados no banco.
 *
 * Os enums do Prisma sao em ingles e viviam chegando crus na tela: o cartao
 * do contrato mostrava "PENDING_SIGNATURE" para quem so precisa saber que
 * falta assinar. Um lugar so para o texto, para nao corrigir modulo a modulo
 * toda vez que o problema reaparece.
 */

/** SystemModule: nomes usados no financeiro e nos alertas. */
export const MODULE_LABEL: Record<string, string> = {
  CORE: "Sistema", DASHBOARD: "Visão geral", CLIENTS: "Clientes", FINANCE: "Financeiro",
  REPORTS: "Relatórios", SETTINGS: "Configurações", CARRETA_KIDS: "Carreta Kids",
  RENTAL: "Locação", PLUSH: "Máquinas de Pelúcia (GRUA)", BILLIARD: "Bilhar / Pebolim",
  BRASIL_BETS: "Plataforma online", MACHINE: "Crédito financeiro", CONDOMINIUM_MARKET: "Mercado autônomo",
  MARKETING: "Marketing", PERSONAL_FINANCE: "Finanças pessoais", BX: "BX", SLOT_H: "H", GENERAL: "Geral",
};

/** PersonType: cobre os valores PF/PJ do formulário e os enums do banco. */
export const PERSON_TYPE_LABEL: Record<string, string> = {
  PF: "Pessoa física",
  PJ: "Pessoa jurídica",
  INDIVIDUAL: "Pessoa física",
  COMPANY: "Pessoa jurídica",
};

/**
 * PaymentMethod: cobre o vocabulario dos formularios (PIX/DINHEIRO/
 * CARTAO/ABERTO) e o do enum do Prisma (armazenado apos o mapeamento),
 * porque o texto do comprovante usa ora um lado ora o outro.
 */
export const PAYMENT_METHOD_LABEL: Record<string, string> = {
  PIX: "PIX",
  PIX_DINHEIRO: "PIX + Dinheiro",
  PIX_CASH: "PIX + Dinheiro",
  DINHEIRO: "Dinheiro",
  CARTAO: "Cartão",
  ABERTO: "Em aberto",
  CASH: "Dinheiro",
  CREDIT_CARD: "Cartão de crédito",
  DEBIT_CARD: "Cartão de débito",
  BANK_TRANSFER: "Transferência",
  BOLETO: "Boleto",
  CHECK: "Cheque",
  OTHER: "Outro",
};

/** RoofChargeType */
export const ROOF_CHARGE_TYPE_LABEL: Record<string, string> = {
  FIXED: "Parcela fixa da Infinity",
  NEGOTIATED: "Negociado no local",
};

/** MaintenanceStatus */
export const MAINTENANCE_STATUS_LABEL: Record<string, string> = {
  SCHEDULED: "Agendada",
  DONE: "Concluída",
  CANCELLED: "Cancelada",
};

/** BxReceiptStatus */
export const RECEIPT_STATUS_LABEL: Record<string, string> = {
  RECEIVED: "Recebido",
  NOT_RECEIVED: "Não recebido",
  DELIVERED: "Prêmio",
  PRIZE: "Prêmio",
};

/** ContractStatus */
export const CONTRACT_STATUS_LABEL: Record<string, string> = {
  DRAFT: "Rascunho",
  PENDING_SIGNATURE: "Falta assinar",
  ACTIVE: "Ativo",
  CLOSED: "Encerrado",
  DEFAULTED: "Inadimplente",
  CANCELLED: "Cancelado",
};

/** FinancialStatus */
export const FINANCIAL_STATUS_LABEL: Record<string, string> = {
  DRAFT: "Rascunho",
  PENDING: "Pendente",
  PARTIAL: "Parcial",
  PAID: "Pago",
  OVERDUE: "Vencido",
  CANCELLED: "Cancelado",
};

/** EmployeeCashStatus */
export const EMPLOYEE_CASH_STATUS_LABEL: Record<string, string> = {
  OPEN: "Em preenchimento",
  SUBMITTED: "Aguardando aprovação",
  APPROVED: "Aprovado",
  RETURNED: "Devolvido para correção",
};

/** EmployeeExpenseCategory */
export const EMPLOYEE_EXPENSE_CATEGORY_LABEL: Record<string, string> = {
  MEAL: "Alimentação",
  FUEL: "Combustível",
  TOLL: "Pedágio",
  OTHER: "Outros gastos",
};

/** EmployeeExpenseFunding */
export const EMPLOYEE_EXPENSE_FUNDING_LABEL: Record<string, string> = {
  COMPANY_ADVANCE: "Dinheiro entregue pela empresa",
  EMPLOYEE_OWN: "Dinheiro do funcionário",
  COMPANY_DIRECT: "Pago diretamente pela empresa",
};

/** FinancialDirection */
export const DIRECTION_LABEL: Record<string, string> = {
  INCOME: "Entrada",
  EXPENSE: "Saída",
  // Alguns formularios (Mercado autonomo) usam esse vocabulario direto,
  // sem passar pelo enum do Prisma.
  ENTRADA: "Entrada",
  SAIDA: "Saída",
};

/** Status proprios da Plataforma Online (nao e um enum do Prisma). */
export const PLATFORM_STATUS_LABEL: Record<string, string> = {
  PENDING: "Pendente",
  PAID: "Pago",
  POSTED: "Lancado",
};

/** PersonalEntryType */
export const PERSONAL_ENTRY_TYPE_LABEL: Record<string, string> = {
  INCOME: "Entrada",
  EXPENSE: "Saida",
  PAYABLE: "A pagar",
  PAID: "Pago",
};

/**
 * Traduz usando o mapa informado. Se aparecer um valor que ninguem previu,
 * devolve algo legivel ("PENDING_SIGNATURE" -> "Pending signature") em vez
 * do grito em maiusculas com underline.
 */
export function rotuloDeStatus(valor: string | null | undefined, mapa: Record<string, string>): string {
  if (!valor) return "";
  const conhecido = mapa[valor];
  if (conhecido) return conhecido;
  const legivel = valor.replace(/_/g, " ").toLowerCase();
  return legivel.charAt(0).toUpperCase() + legivel.slice(1);
}
