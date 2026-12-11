import { formatCurrency, formatShortDate } from "@/lib/format";
import { canViewCalculatedFinancials } from "@/lib/access-policy";
import { currentBusinessDayRange } from "@/lib/business-date";
import {
  calculateBxFinancials,
  calculateSlotMachineSplit,
} from "@/lib/module-calculations";
import { prisma } from "@/lib/prisma";
import { formatClosingReceiptId } from "@/lib/receipt";
import {
  FINANCIAL_STATUS_LABEL,
  PAYMENT_METHOD_LABEL,
  RECEIPT_STATUS_LABEL,
  ROOF_CHARGE_TYPE_LABEL,
  rotuloDeStatus,
} from "@/lib/status-labels";
import type { ModuleSlug } from "@/server/services/module-record-service";
import type { SessionData } from "@/types/app";

export const receiptModuleSlugs: ModuleSlug[] = [
  "bilhar-pebolim",
  "bx",
  "h-caca-niquel",
  "carreta-kids",
  "maquinas-de-pelucia",
  "locacao",
];

export type ModuleReceiptItem = {
  id: string;
  receiptCode: string;
  title: string;
  subtitle: string;
  phone: string;
  paymentMethod: string;
  occurredAt: string;
  closedAt: string;
  message: string;
  lastEvent?: "GENERATED" | "SHARED" | "DOWNLOADED" | "WHATSAPP_OPENED" | null;
  lastEventAt?: string | null;
  lastEventBy?: string | null;
  lastPhone?: string | null;
};

function paymentLabel(value: string | null | undefined) {
  return value
    ? rotuloDeStatus(value, PAYMENT_METHOD_LABEL)
    : "Não informado";
}

function receiptId(id: string, occurredAt: Date) {
  return formatClosingReceiptId(id, occurredAt.toISOString());
}

export async function listModuleReceipts(
  session: SessionData,
  slug: ModuleSlug,
  take = 50,
): Promise<ModuleReceiptItem[]> {
  if (!receiptModuleSlugs.includes(slug)) return [];
  const showFinancials = canViewCalculatedFinancials(session.role);
  const adminDay = session.role === "ADMIN" ? currentBusinessDayRange() : null;
  const createdAtScope = adminDay
    ? { createdAt: { gte: adminDay.from, lte: adminDay.to } }
    : {};

  switch (slug) {
    case "carreta-kids": {
      const records = await prisma.carretaKidsRecord.findMany({
        where: { organizationId: session.organizationId, ...createdAtScope },
        orderBy: { createdAt: "desc" },
        take,
      });
      return records.map((record) => ({
        id: record.id,
        receiptCode: receiptId(record.id, record.serviceDate),
        title: record.locationName,
        subtitle: `Ficha ${record.sheetName}`,
        phone: record.phone ?? "",
        paymentMethod: paymentLabel(record.paymentMethod),
        occurredAt: record.serviceDate.toISOString(),
        closedAt: record.createdAt.toISOString(),
        message: [
          "*Fechamento Carreta Kids*",
          `Comprovante: ${receiptId(record.id, record.serviceDate)}`,
          `Local: ${record.locationName}`,
          `Ficha: ${record.sheetName}`,
          `Data: ${formatShortDate(record.serviceDate)}`,
          `Tempo: ${record.minutesCharged} min`,
          ...(record.entryTime ? [`Entrada: ${record.entryTime}`] : []),
          ...(record.exitTime ? [`Saída: ${record.exitTime}`] : []),
          `Pagamento: ${paymentLabel(record.paymentMethod)}`,
          ...(showFinancials
            ? [
                `Despesa: ${formatCurrency(Number(record.expenseAmount ?? 0))}`,
                `*Total: ${formatCurrency(Number(record.totalAmount))}*`,
              ]
            : []),
          "Situação: Fechamento concluído",
        ].join("\n"),
      }));
    }
    case "maquinas-de-pelucia": {
      const records = await prisma.plushCollection.findMany({
        where: { organizationId: session.organizationId, ...createdAtScope },
        include: { plushMachine: true },
        orderBy: { createdAt: "desc" },
        take,
      });
      return records.map((record) => ({
        id: record.id,
        receiptCode: receiptId(record.id, record.createdAt),
        title: record.plushMachine.clientName ?? record.plushMachine.name,
        subtitle: `${record.plushMachine.name} #${record.plushMachine.machineNumber}`,
        phone: record.plushMachine.phone ?? "",
        paymentMethod: paymentLabel(record.paymentMethod),
        occurredAt: record.createdAt.toISOString(),
        closedAt: record.createdAt.toISOString(),
        message: [
          "*Fechamento Máquinas de Pelúcia (GRUA)*",
          `Comprovante: ${receiptId(record.id, record.createdAt)}`,
          `Cliente: ${record.plushMachine.clientName ?? "-"}`,
          `Código: ${record.plushMachine.code}`,
          `Máquina: ${record.plushMachine.name} #${record.plushMachine.machineNumber}`,
          `Data: ${formatShortDate(record.createdAt)}`,
          `Pelúcias: ${record.plushCountOut}`,
          `Pagamento: ${paymentLabel(record.paymentMethod)}`,
          ...(showFinancials
            ? [
                `Bruto: ${formatCurrency(Number(record.grossAmount))}`,
                `Dinheiro retirado: ${formatCurrency(Number(record.cashInMachineAmount ?? 0))}`,
                `Repasse ao cliente: ${formatCurrency(Number(record.clientAmount))}`,
                ...(Number(record.clientPixAmount ?? 0) > 0
                  ? [`Pago em PIX: ${formatCurrency(Number(record.clientPixAmount))}`]
                  : []),
                ...(Number(record.clientCashAmount ?? 0) > 0
                  ? [`Pago em dinheiro: ${formatCurrency(Number(record.clientCashAmount))}`]
                  : []),
                `*Líquido: ${formatCurrency(Number(record.companyAmount))}*`,
              ]
            : []),
          "Situação: Fechamento concluído",
        ].join("\n"),
      }));
    }
    case "bilhar-pebolim": {
      const records = await prisma.billiardCollection.findMany({
        where: { organizationId: session.organizationId, ...createdAtScope },
        include: { billiardPoint: true },
        orderBy: { createdAt: "desc" },
        take,
      });
      return records.map((record) => {
        const isLegacyRoofEntry = record.roofPaidAmount === null;
        const roofPaidAmount = isLegacyRoofEntry ? 0 : Number(record.roofPaidAmount ?? 0);
        return {
          id: record.id,
          receiptCode: receiptId(record.id, record.collectionDate),
          title: record.billiardPoint.clientName ?? record.billiardPoint.name,
          subtitle: record.billiardPoint.name,
          phone: record.billiardPoint.phone ?? "",
          paymentMethod: roofPaidAmount > 0
            ? paymentLabel(record.roofPaymentMethod)
            : isLegacyRoofEntry
              ? "Não informado"
              : "Não houve pagamento",
          occurredAt: record.collectionDate.toISOString(),
          closedAt: record.createdAt.toISOString(),
          message: [
            "*Fechamento Bilhar / Pebolim*",
            `Comprovante: ${receiptId(record.id, record.collectionDate)}`,
            `Cliente: ${record.billiardPoint.clientName ?? "-"}`,
            `Ponto: ${record.billiardPoint.name}`,
            `Data: ${formatShortDate(record.collectionDate)}`,
            ...(record.previousReading != null && record.currentReading != null
              ? [
                  `Leitura anterior: ${record.previousReading}`,
                  `Leitura atual: ${record.currentReading}`,
                ]
              : []),
            `Fichas: ${record.quantityOfChips}`,
            ...(record.clothChanged ? ["Pano trocado nesta visita"] : []),
            ...(Number(record.percentage ?? 0) > 0
              ? [
                  `Total: ${formatCurrency(Number(record.grossAmount))}`,
                  `*Cliente (${Number(record.percentage)}%): ${formatCurrency(
                    Number(record.grossAmount) * (Number(record.percentage) / 100),
                  )}*`,
                  `*Infinity (${100 - Number(record.percentage)}%): ${formatCurrency(
                    Number(record.grossAmount) * (1 - Number(record.percentage) / 100),
                  )}*`,
                ]
              : [`*Total das fichas: ${formatCurrency(Number(record.grossAmount))}*`]),
            ...(!isLegacyRoofEntry &&
            (Number(record.roofAmount ?? 0) > 0 || roofPaidAmount > 0)
              ? [
                  `Telhado: ${rotuloDeStatus(record.roofChargeType, ROOF_CHARGE_TYPE_LABEL)}`,
                  `Parcela cobrada: ${formatCurrency(Number(record.roofAmount ?? 0))}`,
                  `Pago agora: ${formatCurrency(roofPaidAmount)}`,
                  `Pagamento do telhado: ${
                    roofPaidAmount > 0
                      ? paymentLabel(record.roofPaymentMethod)
                      : "Não houve pagamento"
                  }`,
                ]
              : []),
            ...(showFinancials
              ? [
                  ...(!isLegacyRoofEntry &&
                  (Number(record.roofAmount ?? 0) > 0 ||
                    roofPaidAmount > 0 ||
                    Number(record.roofPreviousBalance ?? 0) > 0)
                    ? [
                        `Saldo anterior do telhado: ${formatCurrency(Number(record.roofPreviousBalance ?? 0))}`,
                        `Saldo restante do telhado: ${formatCurrency(Number(record.roofBalanceAfter ?? 0))}`,
                      ]
                    : []),
                ]
              : []),
            "Situação: Fechamento concluído",
          ].join("\n"),
        };
      });
    }
    case "bx": {
      const records = await prisma.bxTransaction.findMany({
        where: { organizationId: session.organizationId, ...createdAtScope },
        orderBy: { createdAt: "desc" },
        take,
      });
      return records.map((record) => {
        const totals = calculateBxFinancials({
          incomeAmount: Number(record.incomeAmount ?? 0),
          expenseAmount: Number(record.expenseAmount ?? 0),
          deliveredAmount: Number(record.deliveredAmount ?? 0),
          discountAmount: Number(record.discountAmount ?? 0),
          receiptStatus: record.receiptStatus,
        });
        return {
          id: record.id,
          receiptCode: receiptId(record.id, record.occurredAt),
          title: record.clientName,
          subtitle: rotuloDeStatus(record.receiptStatus, RECEIPT_STATUS_LABEL),
          phone: record.phone ?? "",
          paymentMethod: paymentLabel(record.paymentMethod),
          occurredAt: record.occurredAt.toISOString(),
          closedAt: record.createdAt.toISOString(),
          message: [
            "*Fechamento BX*",
            `Comprovante: ${receiptId(record.id, record.occurredAt)}`,
            `Cliente: ${record.clientName}`,
            `Atendido por: ${record.agentName ?? record.receiverName ?? "-"}`,
            `Data: ${formatShortDate(record.occurredAt)}`,
            `Pagamento: ${paymentLabel(record.paymentMethod)}`,
            ...(showFinancials
              ? [
                  ...(totals.prizeExpenseAmount > 0
                    ? [`Prêmio da máquina: ${formatCurrency(totals.prizeExpenseAmount)}`]
                    : []),
                  `Despesas e gastos: ${formatCurrency(totals.operatingExpenseAmount)}`,
                  `Desconto: ${formatCurrency(totals.discountAmount)}`,
                  `*Resultado da operação: ${formatCurrency(totals.netAmount)}*`,
                ]
              : []),
            "Situação: Fechamento concluído",
            `Status: ${rotuloDeStatus(record.receiptStatus, RECEIPT_STATUS_LABEL)}`,
          ].join("\n"),
        };
      });
    }
    case "locacao": {
      const records = await prisma.rentalOrder.findMany({
        where: { organizationId: session.organizationId, ...createdAtScope },
        orderBy: { createdAt: "desc" },
        take,
      });
      return records.map((record) => ({
        id: record.id,
        receiptCode: receiptId(record.id, record.eventDate),
        title: record.clientName ?? record.localName,
        subtitle: record.localName,
        phone: record.phone ?? "",
        paymentMethod: paymentLabel(record.paymentMethod),
        occurredAt: record.eventDate.toISOString(),
        closedAt: record.createdAt.toISOString(),
        message: [
          "*Fechamento Locação*",
          `Comprovante: ${receiptId(record.id, record.eventDate)}`,
          `Cliente: ${record.clientName ?? "-"}`,
          `Local: ${record.localName}`,
          `Data: ${formatShortDate(record.eventDate)}`,
          `Pagamento: ${paymentLabel(record.paymentMethod)}`,
          ...(showFinancials
            ? [
                `*Total: ${formatCurrency(Number(record.totalAmount))}*`,
                `Sinal: ${formatCurrency(Number(record.signalAmount ?? 0))}`,
                `Despesa: ${formatCurrency(Number(record.expenseAmount ?? 0))}`,
                `*Saldo: ${formatCurrency(Number(record.balanceAmount ?? 0))}*`,
              ]
            : []),
          "Situação: Fechamento concluído",
          `Status: ${rotuloDeStatus(record.paymentStatus, FINANCIAL_STATUS_LABEL)}`,
        ].join("\n"),
      }));
    }
    case "h-caca-niquel": {
      const records = await prisma.slotCollection.findMany({
        where: { organizationId: session.organizationId, ...createdAtScope },
        include: { slotMachine: true },
        orderBy: [{ occurredAt: "desc" }, { createdAt: "desc" }],
        take: Math.max(take * 8, 100),
      });
      const grouped = new Map<string, typeof records>();
      for (const record of records) {
        const key = record.visitKey ?? record.id;
        grouped.set(key, [...(grouped.get(key) ?? []), record]);
      }

      return [...grouped.entries()].slice(0, take).map(([key, visit]) => {
        const first = visit[0]!;
        const totalClient = visit.reduce((sum, record) => {
          const split = calculateSlotMachineSplit({
            currentIncome: Number(record.currentIncome),
            previousIncome: Number(record.previousIncome),
            currentExpense: Number(record.currentExpense),
            previousExpense: Number(record.previousExpense),
            percentageSplit: Number(record.percentageSplit),
            previousMachineDebt: Number(record.previousMachineDebt ?? 0),
            finalMachineDebt: Number(record.negativeAmount ?? 0),
            feedingNegativeAmount: Number(record.feedingNegativeAmount ?? 0),
            optionalGreedAmount: Number(record.optionalGreedAmount ?? 0),
            customerDebtDiscounted: Number(record.customerDebtDiscounted ?? 0),
            generatedDebtAmount: Number(record.generatedDebtAmount ?? 0),
          });
          return sum + split.clientShareFinal;
        }, 0);
        const finalDebt = Number(first.finalCustomerDebt ?? 0);
        const machines = visit
          .map((record) => record.slotMachine.clientMachineNumber)
          .sort((a, b) => a - b);
        const closedAt = visit.reduce(
          (latest, record) => (record.createdAt > latest ? record.createdAt : latest),
          first.createdAt,
        );
        return {
          id: key,
          receiptCode: receiptId(key, first.occurredAt),
          title: first.slotMachine.clientName ?? "Cliente",
          subtitle: `Máquinas ${machines.join(", ")}`,
          phone: first.slotMachine.phone ?? "",
          paymentMethod: paymentLabel(first.paymentMethod),
          occurredAt: first.occurredAt.toISOString(),
          closedAt: closedAt.toISOString(),
          message: [
            "*Fechamento H*",
            `Comprovante: ${receiptId(key, first.occurredAt)}`,
            `Cliente: ${first.slotMachine.clientName ?? "-"}`,
            `Data: ${formatShortDate(first.occurredAt)}`,
            `Máquinas fechadas: ${machines.join(", ")}`,
            ...(showFinancials
              ? [
                  `*Repasse ao cliente: ${formatCurrency(totalClient)}*`,
                  `*Saldo final da dívida: ${formatCurrency(finalDebt)}*`,
                ]
              : []),
            `Pagamento: ${paymentLabel(first.paymentMethod)}`,
            "Situação: Fechamento concluído",
          ].join("\n"),
        };
      });
    }
    default:
      return [];
  }
}
