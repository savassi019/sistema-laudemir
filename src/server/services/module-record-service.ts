import {
  Prisma,
  type ContractStatus,
  type FinancialDirection,
  type FinancialStatus,
  type PaymentMethod,
  type PersonalEntryType,
} from "@prisma/client";
import { randomUUID } from "crypto";
import { z } from "zod";

import { generateAssetCode } from "@/lib/asset-code";
import { currentBusinessDayRange } from "@/lib/business-date";
import { calculateCreditTerms, isCreditOverdue } from "@/lib/credit-finance";
import { formatCurrency, formatMachineCounter, formatShortDate } from "@/lib/format";
import {
  calculateBilliardFinancials,
  calculateBilliardRoofBalance,
  calculateCounterReadingDifference,
  calculateBxFinancials,
  calculateCarretaFinancials,
  calculatePlushFinancials,
  calculateRentalFinancials,
  calculateSlotMachineSplit,
  validatePlushClientPayment,
  type PlushClientPaymentMethod,
} from "@/lib/module-calculations";
import { prisma } from "@/lib/prisma";
import { calculateSlotCustomerDebt } from "@/lib/slot-finance";
import {
  CONTRACT_STATUS_LABEL,
  DIRECTION_LABEL,
  FINANCIAL_STATUS_LABEL,
  PAYMENT_METHOD_LABEL,
  PERSON_TYPE_LABEL,
  PERSONAL_ENTRY_TYPE_LABEL,
  RECEIPT_STATUS_LABEL,
  rotuloDeStatus,
} from "@/lib/status-labels";
import type { ClientListItem, SessionData } from "@/types/app";

export type ModuleSlug =
  | "carreta-kids"
  | "maquinas-de-pelucia"
  | "bilhar-pebolim"
  | "bx"
  | "h-caca-niquel"
  | "credito-financeiro"
  | "mercado-autonomo"
  | "marketing"
  | "plataforma-online"
  | "locacao"
  | "financas-pessoais";

export const moduleSlugs: ModuleSlug[] = [
  "carreta-kids",
  "maquinas-de-pelucia",
  "bilhar-pebolim",
  "bx",
  "h-caca-niquel",
  "credito-financeiro",
  "mercado-autonomo",
  "marketing",
  "plataforma-online",
  "locacao",
  "financas-pessoais",
];

export type ModuleRecordItem = {
  id: string;
  title: string;
  summary: string;
  details: string[];
  amount?: string;
  amountValue?: number;
  incomeValue?: number;
  expenseValue?: number;
  operatorName?: string;
  paymentMethod?: string | null;
  financialBreakdown?: ModuleFinancialBreakdownItem[];
  attachments?: { id: string; label: string }[];
  badge?: string;
  reviewStatus?: "CORRECTED" | "CANCELLED";
  reviewReason?: string;
  createdAt: string;
};

export type ModuleFinancialBreakdownItem = {
  direction: "INCOME" | "EXPENSE";
  category: string;
  categoryLabel: string;
  amount: number;
  status?: "PENDING" | "PAID";
};

export type DateRange = { from?: Date; to?: Date };

type SaveResult = {
  record: ModuleRecordItem;
  source: "database" | "local";
};

const paymentMethodMap: Record<string, PaymentMethod> = {
  PIX: "PIX",
  PIX_DINHEIRO: "PIX_CASH",
  DINHEIRO: "CASH",
  CARTAO: "CREDIT_CARD",
  ABERTO: "OTHER",
};

const contractStatusMap: Record<string, ContractStatus> = {
  DRAFT: "DRAFT",
  PENDING: "PENDING_SIGNATURE",
  OPEN: "PENDING_SIGNATURE",
  ACTIVE: "ACTIVE",
  CLOSED: "CLOSED",
};

const marketDirectionMap: Record<string, FinancialDirection> = {
  ENTRADA: "INCOME",
  SAIDA: "EXPENSE",
};

const financialStatusMap: Record<string, FinancialStatus> = {
  PENDING: "PENDING",
  PAID: "PAID",
  POSTED: "PARTIAL",
};

const personalEntryTypeMap: Record<string, PersonalEntryType> = {
  RECEITA: "INCOME",
  DESPESA: "EXPENSE",
  CONTA_A_PAGAR: "PAYABLE",
  PAGO: "PAID",
};

const createCarretaSchema = z.object({
  localName: z.string(),
  serviceDate: z.string(),
  sheetName: z.string(),
  phone: z.string().optional(),
  minutesCharged: z.string(),
  paymentMethod: z.string(),
  entryTime: z.string().optional(),
  exitTime: z.string().optional(),
  expenseAmount: z.number().optional(),
  notes: z.string().optional(),
});

const createPlushSchema = z.object({
  clientName: z.string(),
  cpf: z.string().optional(),
  phone: z.string().optional(),
  code: z.string(),
  name: z.string(),
  machineNumber: z.string(),
  payBlue: z.string().trim().max(100).optional(),
  macAddress: z.string().trim().max(100).optional(),
  noteNumber: z.string().optional(),
  noteiroFixed: z.string().optional(),
  collectionDate: z.string(),
  grossAmount: z.number().finite().min(0).max(99_999_999.99),
  cashInMachineAmount: z.number().finite().min(0).max(99_999_999.99).optional(),
  commissionPercentage: z.number().finite().min(0).max(100),
  plushCountOut: z.number().int().min(0).max(1_000_000),
  paymentMethod: z.enum(["PIX", "DINHEIRO", "PIX_DINHEIRO", "CARTAO", "ABERTO"]),
  clientPixAmount: z.number().finite().min(0).max(99_999_999.99).optional(),
  clientCashAmount: z.number().finite().min(0).max(99_999_999.99).optional(),
  discountAmount: z.number().finite().min(0).max(99_999_999.99).optional(),
  discountReason: z.string().optional(),
  ownerExpenseAmount: z.number().finite().min(0).max(99_999_999.99).optional(),
  compensationStatus: z.enum(["WORTH_IT", "NOT_WORTH_IT"]),
  noteiro: z.string().optional(),
  notes: z.string().optional(),
  coinPhotoFileId: z.string().nullish(),
  giftPhotoFileId: z.string().nullish(),
  pixProofFileId: z.string().nullish(),
});

const createBilliardSchema = z.object({
  clientName: z.string(),
  cpf: z.string().optional(),
  cnpj: z.string().optional(),
  pointCode: z.string().optional(),
  pointName: z.string(),
  phone: z.string().optional(),
  cep: z.string().optional(),
  street: z.string().optional(),
  city: z.string(),
  neighborhood: z.string(),
  state: z.string(),
  tableModel: z.string(),
  chipValue: z.number(),
  collectionDate: z.string().optional(),
  fortnight: z.string().optional(),
  quantityOfChips: z.number().int().min(0),
  // Leitura do relógio da mesa. Quando as duas vêm, o servidor recalcula as
  // fichas da visita (atual - anterior) em vez de confiar no formulário.
  // Texto para preservar zeros a esquerda (ex.: 04736).
  previousReading: z.string().trim().regex(/^\d{1,9}$/, "Leitura inválida.").nullish(),
  currentReading: z.string().trim().regex(/^\d{1,9}$/, "Leitura inválida.").nullish(),
  // Fichas já jogadas no pano atual (editável para mesas já em andamento).
  accumulatedChips: z.number().int().min(0).optional(),
  // Pano trocado nesta visita: o contador do pano volta a zero.
  clothChanged: z.boolean().optional(),
  // Percentual do dono do ponto sobre o total das fichas. Ausente = 0
  // (formulários antigos/offline, que cobravam integralmente por ficha).
  percentage: z.number().min(0).max(100).optional(),
  discountAmount: z.number().optional(),
  discountReason: z.string().optional(),
  // roofDebt continua aceito para sincronizar formulários antigos que
  // estavam na fila offline antes do controle de parcela/pagamento parcial.
  roofDebt: z.number().optional(),
  roofChargeType: z.enum(["FIXED", "NEGOTIATED"]).optional(),
  roofInstallmentAmount: z.number().min(0).optional(),
  roofPaidAmount: z.number().min(0).optional(),
  roofPaymentMethod: z.enum(["PIX", "DINHEIRO", "CARTAO", "ABERTO"]).optional(),
  contractType: z.string().optional(),
  contractStatus: z.string().optional(),
  structureCost: z.number().optional(),
  employeeCost: z.number(),
  installationCost: z.number(),
  maintenanceCost: z.number(),
  otherCost: z.number(),
  routeNumber: z.number(),
  partialRoute: z.string().optional(),
  maintenanceDate: z.string().optional(),
  nextMaintenanceDate: z.string().optional(),
  materials: z.string().optional(),
  photoNames: z.array(z.string()).optional(),
  photoFileIds: z.array(z.string()).optional(),
  notes: z.string().optional(),
});

const createBxSchema = z
  .object({
    clientName: z.string(),
    phone: z.string().optional(),
    cpf: z.string().optional(),
    cep: z.string().optional(),
    street: z.string().optional(),
    neighborhood: z.string().optional(),
    city: z.string().optional(),
    state: z.string().optional(),
    // Quem fez a operacao passou a vir do login (session.name), nao mais de
    // um numero digitado -- opcional so pra nao quebrar quem ainda manda.
    // O funcionario responsavel e quem entregou ao cliente sao a mesma pessoa que fez o
    // fechamento -- tambem vem do login, o form nao manda mais esses campos.
    collectNumber: z.string().optional(),
    occurredAt: z.string(),
    sentToAgentAmount: z.number(),
    deliveredAmount: z.number(),
    incomeAmount: z.number(),
    expenseAmount: z.number(),
    discountAmount: z.number(),
    customerDebt: z.number().optional(),
    generatedDebtAmount: z.number().optional(),
    paymentMethod: z.string().optional(),
    receiptStatus: z.enum(["RECEIVED", "NOT_RECEIVED", "DELIVERED", "PRIZE"]),
    exceptionClient: z.boolean(),
    notes: z.string().optional(),
    screenPhotoFileId: z.string().nullish(),
    paperPhotoFileId: z.string().nullish(),
  })
  .superRefine((data, ctx) => {
    if (
      (data.receiptStatus === "DELIVERED" || data.receiptStatus === "PRIZE") &&
      data.deliveredAmount <= 0
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["deliveredAmount"],
        message: "Informe o valor do premio.",
      });
    }
  });

const createSlotSchema = z.object({
  // Presente so quando volta numa maquina ja existente (veio do
  // initialClientId, que e o id real da SlotMachine). Ausente = maquina
  // nova, numero pro cliente e gerado pelo servidor.
  machineId: z.string().optional(),
  newClient: z.boolean().optional(),
  clientName: z.string().optional(),
  phone: z.string().optional(),
  cpf: z.string().optional(),
  cep: z.string().optional(),
  street: z.string().optional(),
  neighborhood: z.string().optional(),
  city: z.string().optional(),
  state: z.string().optional(),
  customerDebt: z.number().optional(),
  ppValue: z.number().optional(),
  initialAmount: z.number().optional(),
  initialAmountMode: z.enum(["NONE", "DEBT", "NEGATIVE"]),
  optionalGreedAmount: z.number().optional(),
  active: z.boolean().optional(),
  occurredAt: z.string(),
  currentIncome: z.number(),
  previousIncome: z.number(),
  currentExpense: z.number(),
  previousExpense: z.number(),
  percentageSplit: z.number(),
  negativeAmount: z.number().optional(),
  feedingNegativeAmount: z.number().optional(),
  customerDebtDiscounted: z.number().optional(),
  generatedDebtAmount: z.number().optional(),
  paymentMethod: z.string().optional(),
  screenPhotoFileId: z.string().nullish(),
  notes: z.string().optional(),
});

const slotMoneySchema = z.number().finite().min(0).max(999_999_999_999.99);

const slotVisitMachineSchema = z.object({
  machineId: z.string().min(1),
  previousIncome: slotMoneySchema,
  currentIncome: slotMoneySchema,
  previousExpense: slotMoneySchema,
  currentExpense: slotMoneySchema,
  percentageSplit: z.number().finite().min(0).max(100),
  optionalGreedAmount: slotMoneySchema,
  previousMachineDebt: slotMoneySchema,
  finalMachineDebt: slotMoneySchema,
  screenPhotoFileId: z.string().min(1, "A foto da tela e obrigatoria."),
  notes: z.string().max(2_000).optional(),
});

const createSlotVisitSchema = z
  .object({
    visitKey: z.string().uuid("Identificador da visita invalido."),
    clientName: z.string().min(1, "Cliente nao informado."),
    occurredAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data invalida."),
    paymentMethod: z.enum(["PIX", "DINHEIRO", "CARTAO", "ABERTO"]),
    // O saldo pertence ao fechamento do cliente, nao a cada maquina. O saldo
    // anterior e opcional apenas para reconhecermos abas antigas e devolvermos
    // uma mensagem pedindo atualizacao, sem gravar nada.
    previousCustomerDebt: slotMoneySchema.optional(),
    // Campo legado aceito por compatibilidade. O servidor sempre recalcula o
    // desconto automaticamente e ignora qualquer valor enviado pelo navegador.
    customerDebtDiscounted: slotMoneySchema.optional(),
    machines: z.array(slotVisitMachineSchema).min(1).max(200),
  })
  .superRefine((data, ctx) => {
    const ids = new Set<string>();
    data.machines.forEach((machine, index) => {
      if (ids.has(machine.machineId)) {
        ctx.addIssue({
          code: "custom",
          path: ["machines", index, "machineId"],
          message: "A mesma maquina foi enviada duas vezes.",
        });
      }
      ids.add(machine.machineId);
    });
  });

export class SlotVisitConflictError extends Error {}

/**
 * Erro de regra de negocio causado por um envio invalido do cliente.
 * A rota HTTP transforma este erro em 400, evitando que a fila offline tente
 * reenviar para sempre uma operacao que precisa ser corrigida pelo usuario.
 */
export class ModuleRecordValidationError extends Error {}

export type SlotVisitMachineResult = {
  recordId: string;
  closedAt: string;
  clientMachineNumber: number;
  clientShareFinal?: number;
  houseAmount?: number;
  previousMachineDebt?: number;
  finalMachineDebt?: number;
  previousCustomerDebt?: number;
  finalCustomerDebt?: number;
};

export type SlotVisitSaveResult = {
  visitKey: string;
  duplicate: boolean;
  clientName: string;
  results: SlotVisitMachineResult[];
};

const registerSlotClientSchema = z.object({
  clientName: z.string().trim().min(1, "Informe o cliente."),
  phone: z.string().optional(),
  cpf: z.string().optional(),
  cep: z.string().optional(),
  street: z.string().optional(),
  neighborhood: z.string().optional(),
  city: z.string().optional(),
  state: z.string().optional(),
  machineCount: z.number().int().min(1).max(999),
  allowExisting: z.boolean().optional(),
});

/**
 * Cadastro do H: a quantidade de maquinas do cliente e decidida aqui, nao
 * uma por uma depois -- cria todas de uma vez, vazias, numeradas 1..N (ou
 * continuando de onde parou, se o cliente ja tinha maquinas). O fechamento
 * de cada uma acontece na visita, nao aqui.
 */
export async function registerSlotClient(
  session: SessionData,
  payload: Record<string, unknown>,
): Promise<{ clientName: string; created: number }> {
  const data = registerSlotClientSchema.parse(payload);
  const existingClient = await prisma.slotMachine.findFirst({
    where: {
      organizationId: session.organizationId,
      clientName: { equals: data.clientName, mode: "insensitive" },
    },
    orderBy: { clientMachineNumber: "asc" },
  });

  if (existingClient && !data.allowExisting) {
    throw new Error("Este cliente já está cadastrado. Abra o cliente para adicionar novas máquinas.");
  }

  const clientName = existingClient?.clientName ?? data.clientName;
  const existentes = await prisma.slotMachine.count({
    where: { organizationId: session.organizationId, clientName },
  });

  await prisma.slotMachine.createMany({
    data: Array.from({ length: data.machineCount }, (_, i) => ({
      organizationId: session.organizationId,
      uniqueMachineNumber: randomUUID(),
      clientMachineNumber: existentes + i + 1,
      clientSequenceNumber: "1",
      clientName,
      phone: data.phone ?? existingClient?.phone,
      cpf: data.cpf ?? existingClient?.cpf,
      cep: data.cep ?? existingClient?.cep,
      street: data.street ?? existingClient?.street,
      neighborhood: data.neighborhood ?? existingClient?.neighborhood,
      city: data.city ?? existingClient?.city,
      state: data.state ?? existingClient?.state,
      customerDebt: 0,
      machineDebt: 0,
      ppValue: 0,
      initialAmount: 0,
      initialAmountMode: "NONE" as const,
      optionalGreedAmount: 0,
      active: true,
    })),
  });

  return { clientName, created: data.machineCount };
}

const registerModuleClientSchema = z.object({
  clientName: z.string().trim().min(2, "Informe o nome do cliente."),
  phone: z.string().trim().optional(),
  document: z.string().trim().optional(),
  cpf: z.string().trim().optional(),
  cep: z.string().trim().optional(),
  street: z.string().trim().optional(),
  neighborhood: z.string().trim().optional(),
  city: z.string().trim().optional(),
  state: z.string().trim().optional(),
  localName: z.string().trim().optional(),
  code: z.string().trim().optional(),
  machineName: z.string().trim().optional(),
  machineNumber: z.string().trim().optional(),
  payBlue: z.string().trim().max(100).optional(),
  macAddress: z.string().trim().max(100).optional(),
  tableModel: z.string().trim().optional(),
  routeNumber: z.coerce.number().int().min(1).optional(),
  chipValue: z.coerce.number().min(0).optional(),
  machineCount: z.coerce.number().int().min(1).max(100).optional(),
  exceptionClient: z.boolean().optional(),
});

function moduleClientKey(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLocaleLowerCase("pt-BR")
    .replace(/\s+/g, " ");
}

export class ModuleClientValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ModuleClientValidationError";
  }
}

/** Cadastro isolado: cria cliente/ativo sem inventar um fechamento financeiro. */
export async function registerModuleClient(
  session: SessionData,
  slug: ModuleSlug,
  payload: Record<string, unknown>,
): Promise<{ id: string; name: string }> {
  const data = registerModuleClientSchema.parse(payload);
  const organizationId = session.organizationId;
  const nameKey = moduleClientKey(data.clientName);

  try {
    switch (slug) {
      case "bilhar-pebolim": {
        const pointName = data.localName || data.clientName;
        const routeNumber = data.routeNumber ?? 1;
        const code = data.code || generateAssetCode(`R${String(routeNumber).padStart(2, "0")}`, pointName);
        const result = await prisma.$queryRaw<[{ next: number }]>`
          SELECT COALESCE(MAX("registrationNumber"), 0) + 1 AS next
          FROM "BilliardPoint"
          WHERE "organizationId" = ${organizationId}
        `;
        const point = await prisma.billiardPoint.create({
          data: {
            organizationId,
            createdById: session.userId,
            registrationNumber: result[0]?.next ?? 1,
            code,
            name: pointName,
            clientName: data.clientName,
            phone: data.phone,
            cpf: data.cpf || data.document,
            city: data.city,
            tableModel: data.tableModel,
            chipValue: data.chipValue ?? 0,
            routeNumber,
            accumulatedChips: 0,
          },
        });
        return { id: point.id, name: data.clientName };
      }
      case "maquinas-de-pelucia": {
        const machineName = data.machineName || data.localName || "GRUA";
        const machineNumber = data.machineNumber || "1";
        const code = data.code || generateAssetCode("GRUA", `${data.clientName}-${machineNumber}`);
        const machine = await prisma.plushMachine.create({
          data: {
            organizationId,
            clientName: data.clientName,
            phone: data.phone,
            cpf: data.cpf || data.document,
            code,
            name: machineName,
            machineNumber,
            ...(data.payBlue !== undefined ? { payBlue: data.payBlue || null } : {}),
            ...(data.macAddress !== undefined ? { macAddress: data.macAddress || null } : {}),
            coinPhotoRule: true,
            giftPhotoRule: true,
            active: true,
          },
        });
        return { id: machine.id, name: data.clientName };
      }
      case "h-caca-niquel": {
        await registerSlotClient(session, {
          clientName: data.clientName,
          phone: data.phone,
          cpf: data.cpf || data.document,
          cep: data.cep,
          street: data.street,
          neighborhood: data.neighborhood,
          city: data.city,
          state: data.state,
          machineCount: data.machineCount ?? 1,
        });
        const first = await prisma.slotMachine.findFirstOrThrow({
          where: { organizationId, clientName: data.clientName },
          orderBy: { clientMachineNumber: "asc" },
        });
        return { id: first.id, name: data.clientName };
      }
      case "bx": {
        const client = await prisma.bxClient.create({
          data: {
            organizationId,
            createdById: session.userId,
            nameKey,
            clientName: data.clientName,
            phone: data.phone,
            cpf: data.cpf || data.document,
            cep: data.cep,
            street: data.street,
            neighborhood: data.neighborhood,
            city: data.city,
            state: data.state,
            exceptionClient: data.exceptionClient ?? false,
          },
        });
        return { id: client.id, name: client.clientName };
      }
      case "carreta-kids": {
        const client = await prisma.carretaKidsClient.create({
          data: {
            organizationId,
            createdById: session.userId,
            nameKey,
            locationName: data.localName || data.clientName,
            sheetName: data.clientName,
            phone: data.phone,
          },
        });
        return { id: client.id, name: client.sheetName };
      }
      case "locacao": {
        const client = await prisma.rentalClient.create({
          data: {
            organizationId,
            createdById: session.userId,
            nameKey,
            clientName: data.clientName,
            phone: data.phone,
            document: data.document || data.cpf,
            localName: data.localName,
          },
        });
        return { id: client.id, name: client.clientName };
      }
      default:
        throw new ModuleClientValidationError("Este módulo não usa o cadastro rápido de clientes.");
    }
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw new ModuleClientValidationError("Este cliente, código ou número de máquina já está cadastrado neste módulo.");
    }
    throw error;
  }
}

export type SlotClientMachine = {
  id: string;
  clientMachineNumber: number;
  previousIncome: number;
  previousExpense: number;
  percentageSplit: number;
  customerDebt: number;
  machineDebt: number;
  optionalGreedAmount: number;
  active: boolean;
};

/**
 * Todas as maquinas de um cliente do H, prontas pra visita em bloco --
 * cada uma ja vem com o "anterior" puxado sozinho do ultimo fechamento
 * dela. Ver [[project_slot_machine_per_client_numbering]].
 */
export async function getSlotClientMachines(
  session: SessionData,
  clientName: string,
): Promise<{
  clientName: string;
  phone: string;
  customerDebt: number;
  machines: SlotClientMachine[];
}> {
  const machines = await prisma.slotMachine.findMany({
    where: { organizationId: session.organizationId, clientName },
    orderBy: { clientMachineNumber: "asc" },
  });

  const results = await Promise.all(
    machines.map(async (m) => {
      const ultima = await prisma.slotCollection.findFirst({
        where: { slotMachineId: m.id },
        orderBy: [{ occurredAt: "desc" }, { createdAt: "desc" }],
        select: { currentIncome: true, currentExpense: true, percentageSplit: true },
      });
      return {
        id: m.id,
        clientMachineNumber: m.clientMachineNumber,
        previousIncome: Number(ultima?.currentIncome ?? 0),
        previousExpense: Number(ultima?.currentExpense ?? 0),
        percentageSplit: Number(ultima?.percentageSplit ?? 50),
        customerDebt: Number(m.customerDebt ?? 0),
        machineDebt: Number(m.machineDebt ?? 0),
        optionalGreedAmount: Number(m.optionalGreedAmount ?? 0),
        active: m.active,
      };
    }),
  );

  return {
    clientName,
    phone: machines[0]?.phone ?? "",
    // Registros antigos guardavam a divida em apenas uma das maquinas. Ate
    // que o proximo fechamento sincronize todas, o maior saldo preserva o
    // valor existente em vez de troca-lo por zero vindo de outra maquina.
    customerDebt: Math.max(0, ...results.map((machine) => machine.customerDebt)),
    machines: results,
  };
}

// ASVS v5.0.0-2.2.1/2.2.2: o endpoint valida formato, faixa e lista
// permitida no servidor; a validacao do formulario serve apenas para UX.
const createMachineContractSchema = z.object({
  clientCode: z.string().trim().min(1).max(80),
  clientName: z.string().trim().min(2).max(160),
  amount: z.number().positive(),
  contractDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  year: z.number().int().min(2000).max(2200),
  percentage: z.number().min(0).max(100).optional(),
  monthlyInterest: z.number().min(0).max(100).optional(),
  installmentsCount: z.number().int().min(1).max(120),
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  installmentFixed: z.boolean(),
  guaranteeEnabled: z.boolean(),
  signatureLink: z.union([z.url().max(2_048), z.literal("")]).optional(),
  signatureFileId: z.string().min(1).max(191).nullish(),
  streetLoanAmount: z.number().min(0).optional(),
  monthlyInterestTotal: z.number().min(0).optional(),
  generalPercentageAvg: z.number().min(0).max(100).optional(),
  expenseAmount: z.number().min(0).optional(),
  paymentMethod: z.enum(["PIX", "DINHEIRO", "CARTAO", "ABERTO"]).optional(),
  status: z.enum(["DRAFT", "OPEN", "ACTIVE", "CLOSED"]),
  notes: z.string().trim().max(4_000).optional(),
});

const createMarketSchema = z.object({
  movementDate: z.string(),
  description: z.string(),
  direction: z.string(),
  amount: z.number(),
  expenseAmount: z.number(),
  paymentMethod: z.string().optional(),
  notes: z.string().optional(),
});

const createMarketingSchema = z.object({
  name: z.string(),
  personType: z.string(),
  cpf: z.string().optional(),
  cnpj: z.string().optional(),
  serviceType: z.string(),
  contractValue: z.number(),
  contractDate: z.string(),
  address: z.string().optional(),
  phone: z.string().optional(),
  email: z.string().optional(),
  signatureLink: z.string().optional(),
  signatureFileId: z.string().nullish(),
  expenseAmount: z.number().optional(),
  paymentMethod: z.string().optional(),
  contractFileId: z.string().nullish(),
  status: z.string(),
  notes: z.string().optional(),
});

const createPlatformSchema = z.object({
  movementDate: z.string(),
  description: z.string(),
  direction: z.string(),
  status: z.string(),
  amount: z.number(),
  expenseAmount: z.number().optional(),
  paymentMethod: z.string().optional(),
  notes: z.string().optional(),
});

const createRentalSchema = z.object({
  clientName: z.string(),
  phone: z.string().optional(),
  localName: z.string(),
  document: z.string().optional(),
  eventDate: z.string(),
  totalAmount: z.number(),
  signalEnabled: z.boolean().optional(),
  signalPercentage: z.number(),
  expenseAmount: z.number().optional(),
  paymentMethod: z.string().optional(),
  paymentStatus: z.string(),
  contractNumber: z.string().optional(),
  notes: z.string().optional(),
});

const createPersonalFinanceSchema = z.object({
  title: z.string(),
  category: z.string(),
  type: z.string(),
  amount: z.number(),
  dueDate: z.string(),
  paymentMethod: z.string().optional(),
  notes: z.string().optional(),
});

function toDate(value: string) {
  return new Date(value.includes("T") ? value : `${value}T12:00:00Z`);
}

async function logFieldVisitForModuleRecord(params: {
  organizationId: string;
  createdById: string;
  targetId: string;
  visitType: "BILLIARD" | "PLUSH" | "BX" | "SLOT_H" | "CARRETA_KIDS" | "RENTAL";
  occurredAt: Date;
  incomeAmount: number;
  expenseAmount: number;
  clientName?: string | null;
  clientPhone?: string | null;
}) {
  await prisma.fieldVisit.create({
    data: {
      organizationId: params.organizationId,
      targetId: params.targetId,
      createdById: params.createdById,
      visitType: params.visitType,
      occurredAt: params.occurredAt,
      checkedItems: [],
      incomeAmount: params.incomeAmount,
      expenseAmount: params.expenseAmount,
      clientName: params.clientName ?? undefined,
      clientPhone: params.clientPhone ?? undefined,
    },
  });
}

function mapPaymentMethod(value: string) {
  return paymentMethodMap[value] ?? "OTHER";
}

function mapContractStatus(value: string) {
  return contractStatusMap[value] ?? "DRAFT";
}

function mapDirection(value: string) {
  return marketDirectionMap[value] ?? "INCOME";
}

function mapFinancialStatus(value: string) {
  return financialStatusMap[value] ?? "PENDING";
}

function mapPersonalEntryType(value: string) {
  return personalEntryTypeMap[value] ?? "EXPENSE";
}

function buildBilliardPointCode(data: z.infer<typeof createBilliardSchema>) {
  if (data.pointCode?.trim()) {
    return data.pointCode.trim();
  }

  const normalizedPoint = data.pointName
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "")
    .slice(0, 16)
    .toUpperCase();

  return `R${String(data.routeNumber).padStart(2, "0")}-${normalizedPoint || "PONTO"}`;
}

function buildBilliardNotes(data: z.infer<typeof createBilliardSchema>) {
  return [
    data.notes,
    data.discountAmount ? `Desconto: ${formatCurrency(data.discountAmount)} - ${data.discountReason ?? "sem motivo"}` : null,
    data.contractType && data.contractType !== "NENHUM"
      ? `Contrato: ${data.contractType} / ${data.contractStatus ?? "NAO_APLICA"}`
      : null,
    data.nextMaintenanceDate ? `Proxima manutencao: ${formatShortDate(data.nextMaintenanceDate)}` : null,
    data.photoNames?.length ? `Anexos: ${data.photoNames.join(", ")}` : null,
  ]
    .filter(Boolean)
    .join("\n");
}


type SlotSplitInput = {
  currentIncome: number;
  previousIncome: number;
  currentExpense: number;
  previousExpense: number;
  percentageSplit: number;
  previousMachineDebt?: number;
  finalMachineDebt?: number;
  /** Registros antigos guardavam o saldo final neste campo. */
  negativeAmount?: number;
  feedingNegativeAmount?: number;
  optionalGreedAmount?: number;
  customerDebtDiscounted?: number;
  generatedDebtAmount?: number;
};

function computeSlotSplit(data: SlotSplitInput) {
  return calculateSlotMachineSplit({
    ...data,
    finalMachineDebt: data.finalMachineDebt ?? data.negativeAmount ?? 0,
  });
}

type SlotCollectionWithMachine = Prisma.SlotCollectionGetPayload<{
  include: { slotMachine: true };
}>;

function roundMoney(value: number) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function sameMoney(left: number, right: number) {
  return Math.round(left * 100) === Math.round(right * 100);
}

function mapSlotVisitMachineResult(
  session: SessionData,
  record: SlotCollectionWithMachine,
): SlotVisitMachineResult {
  const previousMachineDebt = Number(record.previousMachineDebt ?? 0);
  const finalMachineDebt = Number(record.negativeAmount ?? 0);
  const previousCustomerDebt = Number(record.previousCustomerDebt ?? 0);
  const finalCustomerDebt = Number(
    record.finalCustomerDebt ??
      Math.max(
        previousCustomerDebt +
          Number(record.generatedDebtAmount ?? 0) -
          Number(record.customerDebtDiscounted ?? 0),
        0,
      ),
  );
  const split = computeSlotSplit({
    currentIncome: Number(record.currentIncome),
    previousIncome: Number(record.previousIncome),
    currentExpense: Number(record.currentExpense),
    previousExpense: Number(record.previousExpense),
    percentageSplit: Number(record.percentageSplit),
    previousMachineDebt,
    finalMachineDebt,
    feedingNegativeAmount: Number(record.feedingNegativeAmount ?? 0),
    optionalGreedAmount: Number(record.optionalGreedAmount ?? 0),
    customerDebtDiscounted: Number(record.customerDebtDiscounted ?? 0),
    generatedDebtAmount: Number(record.generatedDebtAmount ?? 0),
  });
  const financials =
    session.role === "STAFF"
      ? {}
      : {
          clientShareFinal: split.clientShareFinal,
          houseAmount: split.houseAmount,
          previousMachineDebt,
          finalMachineDebt,
          previousCustomerDebt,
          finalCustomerDebt,
        };

  return {
    recordId: record.id,
    closedAt: record.createdAt.toISOString(),
    clientMachineNumber: record.slotMachine.clientMachineNumber,
    ...financials,
  };
}

function mapSlotCollectionRecord(
  session: SessionData,
  record: SlotCollectionWithMachine,
  operatorName: string,
): ModuleRecordItem {
  const previousMachineDebt = Number(record.previousMachineDebt ?? 0);
  const finalMachineDebt = Number(record.negativeAmount ?? 0);
  const previousCustomerDebt = Number(record.previousCustomerDebt ?? 0);
  const generatedDebt = Number(record.generatedDebtAmount ?? 0);
  const discountedDebt = Number(record.customerDebtDiscounted ?? 0);
  const finalCustomerDebt = Number(
    record.finalCustomerDebt ??
      Math.max(previousCustomerDebt + generatedDebt - discountedDebt, 0),
  );
  const currentIncome = Number(record.currentIncome);
  const previousIncome = Number(record.previousIncome);
  const currentExpense = Number(record.currentExpense);
  const previousExpense = Number(record.previousExpense);
  const split = computeSlotSplit({
    currentIncome,
    previousIncome,
    currentExpense,
    previousExpense,
    percentageSplit: Number(record.percentageSplit ?? 0),
    optionalGreedAmount: Number(record.optionalGreedAmount ?? 0),
    previousMachineDebt,
    finalMachineDebt,
    feedingNegativeAmount: Number(record.feedingNegativeAmount ?? 0),
    customerDebtDiscounted: discountedDebt,
    generatedDebtAmount: generatedDebt,
  });
  const paymentLabel = record.paymentMethod
    ? rotuloDeStatus(record.paymentMethod, PAYMENT_METHOD_LABEL)
    : "Não informado";
  const commonDetails = [
    `Conferência: ${record.conferenceCount}`,
    `Funcionário: ${operatorName}`,
    `Pagamento: ${paymentLabel}`,
    record.screenPhotoId ? "Foto da tela: anexada" : "Foto da tela: não anexada",
  ];
  const financialDetails = [
    `Leitura da entrada: ${formatMachineCounter(previousIncome)} → ${formatMachineCounter(currentIncome)}`,
    `Movimento da entrada: ${formatMachineCounter(split.incomeDifference)}`,
    `Leitura da saída: ${formatMachineCounter(previousExpense)} → ${formatMachineCounter(currentExpense)}`,
    `Movimento da saída: ${formatMachineCounter(split.expenseDifference)}`,
    `Negativo da máquina: ${formatCurrency(previousMachineDebt)} → ${formatCurrency(finalMachineDebt)}`,
    `Variação automática do negativo: ${formatCurrency(split.machineDebtChange)}`,
    ...(Number(record.feedingNegativeAmount ?? 0) > 0
      ? [`Ajuste antigo da alimentação: ${formatCurrency(Number(record.feedingNegativeAmount))}`]
      : []),
    `Dívida do cliente: ${formatCurrency(previousCustomerDebt)} → ${formatCurrency(finalCustomerDebt)}`,
    `Dívida gerada: ${formatCurrency(generatedDebt)}`,
    `Dívida descontada: ${formatCurrency(discountedDebt)}`,
    `Repasse do cliente: ${formatCurrency(split.clientShareFinal)}`,
    `Resultado da Infinity: ${formatCurrency(split.houseAmount)}`,
  ];
  const financialBreakdown: ModuleFinancialBreakdownItem[] =
    split.houseAmount >= 0
      ? [
          {
            direction: "INCOME",
            category: "SLOT_INFINITY_RESULT",
            categoryLabel: "Resultado da Infinity",
            amount: split.houseAmount,
            status: record.paymentMethod === "OTHER" ? "PENDING" : "PAID",
          },
        ]
      : [
          {
            direction: "EXPENSE",
            category: "SLOT_NEGATIVE_RESULT",
            categoryLabel: "Resultado negativo da máquina",
            amount: Math.abs(split.houseAmount),
            status: "PAID",
          },
        ];
  const financialData =
    session.role === "STAFF"
      ? {}
      : {
          amount: formatCurrency(split.houseAmount),
          amountValue: split.houseAmount,
          incomeValue: Math.max(split.houseAmount, 0),
          expenseValue: Math.max(-split.houseAmount, 0),
          financialBreakdown,
        };

  return {
    id: record.id,
    title: record.slotMachine.clientName || `Máquina ${record.slotMachine.clientMachineNumber}`,
    summary: `Máquina ${record.slotMachine.clientMachineNumber}`,
    details:
      session.role === "STAFF" ? commonDetails : [...commonDetails, ...financialDetails],
    operatorName,
    paymentMethod: record.paymentMethod,
    attachments: record.screenPhotoId
      ? [{ id: record.screenPhotoId, label: "Foto da tela da máquina" }]
      : [],
    badge: `Máquina ${record.slotMachine.clientMachineNumber}`,
    createdAt: record.occurredAt.toISOString(),
    ...financialData,
  };
}

/**
 * Fecha todas as maquinas selecionadas em uma unica transacao. A visitKey e
 * persistida em cada coleta: se o celular repetir a requisicao, devolvemos o
 * mesmo resultado sem criar outro fechamento.
 */
export async function saveSlotVisit(
  session: SessionData,
  payload: Record<string, unknown>,
): Promise<SlotVisitSaveResult> {
  const data = createSlotVisitSchema.parse(payload);
  if (data.previousCustomerDebt === undefined) {
    throw new SlotVisitConflictError(
      "Esta tela de visita esta desatualizada. Atualize a pagina e abra o fechamento novamente.",
    );
  }
  const submittedPreviousCustomerDebt = data.previousCustomerDebt;
  const clientShareBeforeDebt = roundMoney(
    data.machines.reduce(
      (sum, machine) =>
        sum +
        computeSlotSplit({
          currentIncome: machine.currentIncome,
          previousIncome: machine.previousIncome,
          currentExpense: machine.currentExpense,
          previousExpense: machine.previousExpense,
          percentageSplit: machine.percentageSplit,
          optionalGreedAmount: machine.optionalGreedAmount,
          previousMachineDebt: machine.previousMachineDebt,
          finalMachineDebt: machine.finalMachineDebt,
          feedingNegativeAmount: 0,
          customerDebtDiscounted: 0,
          generatedDebtAmount: 0,
        }).clientShareFinal,
      0,
    ),
  );
  const machineIds = data.machines.map((machine) => machine.machineId);
  const sortedMachineIds = [...machineIds].sort();

  return prisma.$transaction(
    async (tx) => {
      const visitLockKey = `slot-visit-key:${session.organizationId}:${data.visitKey}`;
      await tx.$queryRaw(
        Prisma.sql`SELECT pg_advisory_xact_lock(hashtext(${visitLockKey}))::text AS "lock"`,
      );
      // A divida e unica por cliente. Este lock impede que duas visitas do
      // mesmo cliente, mesmo envolvendo maquinas diferentes, alterem o saldo
      // ao mesmo tempo.
      const clientLockKey = `slot-client-debt:${session.organizationId}:${data.clientName.trim().toLocaleLowerCase("pt-BR")}`;
      await tx.$queryRaw(
        Prisma.sql`SELECT pg_advisory_xact_lock(hashtext(${clientLockKey}))::text AS "lock"`,
      );
      // Serializa qualquer fechamento que envolva a mesma maquina. Assim duas
      // abas/celulares nao conseguem usar a mesma leitura anterior ao mesmo tempo.
      for (const machineId of sortedMachineIds) {
        const lockKey = `slot-visit:${session.organizationId}:${machineId}`;
        await tx.$queryRaw(
          Prisma.sql`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))::text AS "lock"`,
        );
      }

      const alreadySaved = await tx.slotCollection.findMany({
        where: {
          organizationId: session.organizationId,
          visitKey: data.visitKey,
        },
        include: { slotMachine: true },
      });
      if (alreadySaved.length > 0) {
        const savedIds = new Set(alreadySaved.map((record) => record.slotMachineId));
        const sameVisit =
          alreadySaved.length === machineIds.length &&
          machineIds.every((machineId) => savedIds.has(machineId));
        if (!sameVisit) {
          throw new SlotVisitConflictError(
            "Este identificador de visita ja foi usado em outro fechamento.",
          );
        }
        const byMachine = new Map(
          alreadySaved.map((record) => [record.slotMachineId, record]),
        );
        return {
          visitKey: data.visitKey,
          duplicate: true,
          clientName: alreadySaved[0]?.slotMachine.clientName ?? data.clientName,
          results: machineIds.map((machineId) =>
            mapSlotVisitMachineResult(session, byMachine.get(machineId)!),
          ),
        };
      }

      const machines = await tx.slotMachine.findMany({
        where: {
          organizationId: session.organizationId,
          id: { in: machineIds },
        },
      });
      if (machines.length !== machineIds.length) {
        throw new SlotVisitConflictError(
          "Uma ou mais maquinas nao existem ou nao pertencem a esta empresa.",
        );
      }

      const machineById = new Map(machines.map((machine) => [machine.id, machine]));
      for (const machine of machines) {
        if ((machine.clientName ?? "") !== data.clientName) {
          throw new SlotVisitConflictError(
            "As maquinas selecionadas nao pertencem ao mesmo cliente.",
          );
        }
        if (!machine.active) {
          throw new SlotVisitConflictError(
            `A maquina ${machine.clientMachineNumber} esta inativa e nao pode ser fechada.`,
          );
        }
      }

      const clientMachines = await tx.slotMachine.findMany({
        where: {
          organizationId: session.organizationId,
          clientName: data.clientName,
        },
        select: { id: true, customerDebt: true },
      });
      const currentCustomerDebt = roundMoney(
        Math.max(
          0,
          ...clientMachines.map((machine) => Number(machine.customerDebt ?? 0)),
        ),
      );
      if (!sameMoney(submittedPreviousCustomerDebt, currentCustomerDebt)) {
        throw new SlotVisitConflictError(
          "A divida deste cliente mudou enquanto a visita estava aberta. Atualize a pagina e confira o fechamento novamente.",
        );
      }
      // Se a parte do cliente ficar negativa, o valor vira divida nova. Se
      // ficar positiva, ela abate automaticamente a divida antiga.
      const {
        generatedDebtAmount,
        customerDebtDiscounted,
        finalCustomerDebt,
      } = calculateSlotCustomerDebt({
        clientShareBeforeDebt,
        previousCustomerDebt: currentCustomerDebt,
      });
      const debtCarrierMachineId = data.machines[0]!.machineId;

      const photoIds = data.machines.map((machine) => machine.screenPhotoFileId);
      if (new Set(photoIds).size !== photoIds.length) {
        throw new SlotVisitConflictError("Cada maquina precisa ter sua propria foto da tela.");
      }
      const photos = await tx.fileAsset.findMany({
        where: {
          organizationId: session.organizationId,
          id: { in: photoIds },
          category: "PHOTO",
          uploadedById: session.userId,
          entityId: null,
        },
        select: { id: true },
      });
      if (photos.length !== photoIds.length) {
        throw new SlotVisitConflictError(
          "Uma das fotos nao foi encontrada. Tire as fotos novamente e tente salvar.",
        );
      }

      const occurredAt = toDate(data.occurredAt);
      const dayStart = new Date(occurredAt);
      dayStart.setHours(0, 0, 0, 0);
      const dayEnd = new Date(occurredAt);
      dayEnd.setHours(23, 59, 59, 999);
      const persisted: SlotCollectionWithMachine[] = [];

      for (const input of data.machines) {
        const machine = machineById.get(input.machineId)!;
        const latest = await tx.slotCollection.findFirst({
          where: { slotMachineId: machine.id },
          orderBy: [{ occurredAt: "desc" }, { createdAt: "desc" }],
          select: { currentIncome: true, currentExpense: true },
        });
        const expectedPreviousIncome = Number(latest?.currentIncome ?? 0);
        const expectedPreviousExpense = Number(latest?.currentExpense ?? 0);
        const previousMachineDebt = Number(machine.machineDebt ?? 0);

        if (
          !sameMoney(input.previousIncome, expectedPreviousIncome) ||
          !sameMoney(input.previousExpense, expectedPreviousExpense) ||
          !sameMoney(input.previousMachineDebt, previousMachineDebt)
        ) {
          throw new SlotVisitConflictError(
            `A maquina ${machine.clientMachineNumber} recebeu outro fechamento enquanto esta tela estava aberta. Volte e abra a visita novamente.`,
          );
        }
        if (input.currentIncome < expectedPreviousIncome) {
          throw new SlotVisitConflictError(
            `Na maquina ${machine.clientMachineNumber}, a entrada atual nao pode ser menor que a anterior.`,
          );
        }
        if (input.currentExpense < expectedPreviousExpense) {
          throw new SlotVisitConflictError(
            `Na maquina ${machine.clientMachineNumber}, a saida atual nao pode ser menor que a anterior.`,
          );
        }

        const finalMachineDebt = roundMoney(input.finalMachineDebt);
        const carriesCustomerDebt = machine.id === debtCarrierMachineId;

        const conferenceCount =
          (await tx.slotCollection.count({
            where: {
              slotMachineId: machine.id,
              occurredAt: { gte: dayStart, lte: dayEnd },
            },
          })) + 1;

        await tx.slotMachine.update({
          where: { id: machine.id },
          data: {
            machineDebt: finalMachineDebt,
            optionalGreedAmount: input.optionalGreedAmount,
          },
        });

        const record = await tx.slotCollection.create({
          data: {
            organizationId: session.organizationId,
            createdById: session.userId,
            slotMachineId: machine.id,
            visitKey: data.visitKey,
            occurredAt,
            currentIncome: input.currentIncome,
            previousIncome: expectedPreviousIncome,
            incomeDifference: roundMoney(input.currentIncome - expectedPreviousIncome),
            currentExpense: input.currentExpense,
            previousExpense: expectedPreviousExpense,
            expenseDifference: roundMoney(input.currentExpense - expectedPreviousExpense),
            percentageSplit: input.percentageSplit,
            optionalGreedAmount: input.optionalGreedAmount,
            conferenceCount,
            previousMachineDebt,
            negativeAmount: finalMachineDebt,
            // Campo legado preservado no banco para o historico antigo. Nos
            // novos fechamentos o negativo e somente o saldo da maquina.
            feedingNegativeAmount: 0,
            previousCustomerDebt: currentCustomerDebt,
            customerDebtDiscounted: carriesCustomerDebt ? customerDebtDiscounted : 0,
            generatedDebtAmount: carriesCustomerDebt ? generatedDebtAmount : 0,
            finalCustomerDebt,
            paymentMethod: mapPaymentMethod(data.paymentMethod),
            screenPhotoId: input.screenPhotoFileId,
            notes: input.notes,
          },
          include: { slotMachine: true },
        });

        const split = computeSlotSplit({
          currentIncome: input.currentIncome,
          previousIncome: expectedPreviousIncome,
          currentExpense: input.currentExpense,
          previousExpense: expectedPreviousExpense,
          percentageSplit: input.percentageSplit,
          previousMachineDebt,
          finalMachineDebt,
          feedingNegativeAmount: 0,
          optionalGreedAmount: input.optionalGreedAmount,
          customerDebtDiscounted: carriesCustomerDebt ? customerDebtDiscounted : 0,
          generatedDebtAmount: carriesCustomerDebt ? generatedDebtAmount : 0,
        });

        await tx.fieldVisit.create({
          data: {
            organizationId: session.organizationId,
            targetId: machine.id,
            createdById: session.userId,
            visitType: "SLOT_H",
            occurredAt,
            checkedItems: [],
            incomeAmount: Math.max(split.houseAmount, 0),
            expenseAmount: split.houseAmount < 0 ? Math.abs(split.houseAmount) : 0,
            clientName: machine.clientName ?? undefined,
            clientPhone: machine.phone ?? undefined,
          },
        });
        await tx.fileAsset.updateMany({
          where: {
            id: input.screenPhotoFileId,
            organizationId: session.organizationId,
          },
          data: { entityType: "SLOT_COLLECTION", entityId: record.id },
        });
        persisted.push(record);
      }

      // Mantem uma unica divida logica do cliente mesmo que ela ainda esteja
      // armazenada nas maquinas por compatibilidade com o modelo existente.
      await tx.slotMachine.updateMany({
        where: {
          organizationId: session.organizationId,
          clientName: data.clientName,
        },
        data: { customerDebt: finalCustomerDebt },
      });

      await tx.auditLog.create({
        data: {
          organizationId: session.organizationId,
          userId: session.userId,
          module: "SLOT_H",
          action: "SLOT_VISIT_CREATED",
          entityType: "SLOT_COLLECTION",
          entityId: data.visitKey,
          newData: {
            clientName: data.clientName,
            occurredAt: data.occurredAt,
            machineIds,
            collectionIds: persisted.map((record) => record.id),
            previousCustomerDebt: currentCustomerDebt,
            generatedDebtAmount,
            customerDebtDiscounted,
            finalCustomerDebt,
          },
        },
      });

      return {
        visitKey: data.visitKey,
        duplicate: false,
        clientName: data.clientName,
        results: persisted.map((record) => mapSlotVisitMachineResult(session, record)),
      };
    },
    { maxWait: 5_000, timeout: 30_000 },
  );
}


async function saveWithPrisma(
  session: SessionData,
  slug: ModuleSlug,
  payload: Record<string, unknown>,
): Promise<SaveResult> {
  switch (slug) {
    case "carreta-kids": {
      const data = createCarretaSchema.parse(payload);
      const basePrice = data.minutesCharged === "15" ? 20 : data.minutesCharged === "30" ? 30 : 40;
      const { totalAmount } = calculateCarretaFinancials(basePrice, data.expenseAmount ?? 0);
      const nameKey = moduleClientKey(data.sheetName);
      await prisma.carretaKidsClient.upsert({
        where: { organizationId_nameKey: { organizationId: session.organizationId, nameKey } },
        create: {
          organizationId: session.organizationId,
          createdById: session.userId,
          nameKey,
          locationName: data.localName,
          sheetName: data.sheetName,
          phone: data.phone,
        },
        update: { locationName: data.localName, sheetName: data.sheetName, phone: data.phone },
      });
      const record = await prisma.carretaKidsRecord.create({
        data: {
          organizationId: session.organizationId,
          createdById: session.userId,
          locationName: data.localName,
          serviceDate: toDate(data.serviceDate),
          sheetName: data.sheetName,
          phone: data.phone,
          minutesCharged: Number(data.minutesCharged),
          tablePrice: basePrice,
          totalAmount,
          paymentMethod: mapPaymentMethod(data.paymentMethod),
          entryTime: data.entryTime,
          exitTime: data.exitTime,
          expenseAmount: data.expenseAmount ?? 0,
          notes: data.notes,
        },
      });

      await logFieldVisitForModuleRecord({
        organizationId: session.organizationId,
        createdById: session.userId,
        targetId: record.id,
        visitType: "CARRETA_KIDS",
        occurredAt: record.serviceDate,
        incomeAmount: basePrice,
        expenseAmount: data.expenseAmount ?? 0,
        clientPhone: data.phone ?? null,
      }).catch((e) => console.error("[module-record-service] logFieldVisit carreta-kids falhou:", e));

      return {
        record: {
          id: record.id,
          title: record.locationName,
          summary: `Ficha ${record.sheetName}`,
          details: [
            `Data: ${formatShortDate(record.serviceDate)}`,
            `Pagamento: ${rotuloDeStatus(data.paymentMethod, PAYMENT_METHOD_LABEL)}`,
            ...(record.entryTime ? [`Entrada: ${record.entryTime}`] : []),
            ...(record.exitTime ? [`Saida: ${record.exitTime}`] : []),
            `Despesa: ${formatCurrency(Number(record.expenseAmount ?? 0))}`,
          ],
          amount: formatCurrency(Number(record.totalAmount)),
          badge: `${record.minutesCharged} min`,
          createdAt: record.createdAt.toISOString(),
        },
        source: "database",
      };
    }
    case "maquinas-de-pelucia": {
      const data = createPlushSchema.parse(payload);
      const savedMachine = await prisma.plushMachine.findUnique({
        where: {
          organizationId_code: {
            organizationId: session.organizationId,
            code: data.code,
          },
        },
        select: {
          id: true,
          coinPhotoRule: true,
          giftPhotoRule: true,
          active: true,
        },
      });

      // A configuracao vem exclusivamente do cadastro salvo. Um funcionario
      // pode adulterar o JSON do navegador; isso nunca pode tornar a foto
      // opcional nem reativar uma maquina durante o fechamento.
      const coinPhotoRequired = savedMachine?.coinPhotoRule ?? true;
      const giftPhotoRequired = savedMachine?.giftPhotoRule ?? true;
      if (savedMachine && !savedMachine.active) {
        throw new ModuleRecordValidationError(
          "Esta maquina esta inativa. Reative-a no cadastro antes de fechar a visita.",
        );
      }
      if (coinPhotoRequired && !data.coinPhotoFileId) {
        throw new ModuleRecordValidationError("A foto das moedas e obrigatoria nesta maquina.");
      }
      if (giftPhotoRequired && !data.giftPhotoFileId) {
        throw new ModuleRecordValidationError("A foto dos brindes e obrigatoria nesta maquina.");
      }
      if (
        data.coinPhotoFileId &&
        data.giftPhotoFileId &&
        data.coinPhotoFileId === data.giftPhotoFileId
      ) {
        throw new ModuleRecordValidationError(
          "Use uma foto das moedas e outra foto dos brindes.",
        );
      }

      const plushTotals = calculatePlushFinancials({
        grossAmount: data.grossAmount,
        commissionPercentage: data.commissionPercentage,
        discountAmount: data.discountAmount,
        ownerExpenseAmount: data.ownerExpenseAmount,
      });
      const clientAmount = plushTotals.clientAmount;
      const companyAmount = plushTotals.netAmount;
      const clientPixAmount = data.paymentMethod === "PIX"
        ? clientAmount
        : data.paymentMethod === "PIX_DINHEIRO"
          ? (data.clientPixAmount ?? 0)
          : 0;
      const clientCashAmount = data.paymentMethod === "DINHEIRO"
        ? clientAmount
        : data.paymentMethod === "PIX_DINHEIRO"
          ? (data.clientCashAmount ?? 0)
          : 0;
      const paymentValidation = validatePlushClientPayment({
        paymentMethod: data.paymentMethod as PlushClientPaymentMethod,
        clientAmount,
        pixAmount: clientPixAmount,
        cashAmount: clientCashAmount,
        hasPixProof: Boolean(data.pixProofFileId),
      });
      if (!paymentValidation.valid) {
        throw new ModuleRecordValidationError(paymentValidation.message);
      }

      const submittedPhotoIds = [data.coinPhotoFileId, data.giftPhotoFileId].filter(
        (id): id is string => Boolean(id),
      );
      if (submittedPhotoIds.length > 0) {
        const validPhotos = await prisma.fileAsset.findMany({
          where: {
            id: { in: submittedPhotoIds },
            organizationId: session.organizationId,
            category: "PHOTO",
            uploadedById: session.userId,
            entityId: null,
          },
          select: { id: true },
        });
        if (new Set(validPhotos.map((photo) => photo.id)).size !== new Set(submittedPhotoIds).size) {
          throw new ModuleRecordValidationError(
            "Uma das fotos nao pertence a esta empresa ou nao e uma foto valida.",
          );
        }
      }

      if (data.pixProofFileId) {
        const validProof = await prisma.fileAsset.findFirst({
          where: {
            id: data.pixProofFileId,
            organizationId: session.organizationId,
            category: "PROOF",
            uploadedById: session.userId,
            entityId: null,
          },
          select: { id: true },
        });
        if (!validProof) {
          throw new ModuleRecordValidationError(
            "O comprovante do PIX nao pertence a este usuario ou ja foi utilizado.",
          );
        }
      }

      const record = await prisma.$transaction(async (tx) => {
        const machine = await tx.plushMachine.upsert({
          where: {
            organizationId_code: {
              organizationId: session.organizationId,
              code: data.code,
            },
          },
          create: {
            organizationId: session.organizationId,
            clientName: data.clientName,
            cpf: data.cpf,
            phone: data.phone,
            code: data.code,
            name: data.name,
            machineNumber: data.machineNumber,
            payBlue: data.payBlue || null,
            macAddress: data.macAddress || null,
            noteNumber: data.noteNumber,
            noteiroFixed: data.noteiroFixed,
            coinPhotoRule: true,
            giftPhotoRule: true,
            active: true,
          },
          update: {
            clientName: data.clientName,
            cpf: data.cpf,
            phone: data.phone,
            name: data.name,
            machineNumber: data.machineNumber,
            ...(data.payBlue !== undefined ? { payBlue: data.payBlue || null } : {}),
            ...(data.macAddress !== undefined ? { macAddress: data.macAddress || null } : {}),
            noteNumber: data.noteNumber,
            noteiroFixed: data.noteiroFixed,
          },
        });

        const collection = await tx.plushCollection.create({
          data: {
            organizationId: session.organizationId,
            createdById: session.userId,
            plushMachineId: machine.id,
            grossAmount: data.grossAmount,
            cashInMachineAmount: data.cashInMachineAmount ?? 0,
            commissionPercentage: data.commissionPercentage,
            clientAmount,
            companyAmount,
            clientPixAmount,
            clientCashAmount,
            plushCountOut: data.plushCountOut,
            paymentMethod: mapPaymentMethod(data.paymentMethod),
            discountAmount: data.discountAmount ?? 0,
            discountReason: data.discountReason,
            ownerExpenseAmount: data.ownerExpenseAmount ?? 0,
            compensationStatus: data.compensationStatus,
            noteiro: data.noteiro,
            coinPhotoId: data.coinPhotoFileId,
            giftPhotoId: data.giftPhotoFileId,
            pixProofId: data.pixProofFileId,
            notes: data.notes,
          },
          include: {
            plushMachine: true,
          },
        });

        const attachmentIds = [
          data.coinPhotoFileId,
          data.giftPhotoFileId,
          data.pixProofFileId,
        ].filter((id): id is string => Boolean(id));
        if (attachmentIds.length > 0) {
          const attached = await tx.fileAsset.updateMany({
            where: {
              id: { in: attachmentIds },
              organizationId: session.organizationId,
              uploadedById: session.userId,
              entityId: null,
            },
            data: {
              entityType: "PLUSH_COLLECTION",
              entityId: collection.id,
            },
          });
          if (attached.count !== new Set(attachmentIds).size) {
            throw new ModuleRecordValidationError(
              "Nao foi possivel vincular todos os anexos a este fechamento.",
            );
          }
        }

        return collection;
      });

      await logFieldVisitForModuleRecord({
        organizationId: session.organizationId,
        createdById: session.userId,
        targetId: record.plushMachineId,
        visitType: "PLUSH",
        occurredAt: record.createdAt,
        incomeAmount: data.grossAmount,
        expenseAmount: data.ownerExpenseAmount ?? 0,
        clientName: record.plushMachine.clientName ?? null,
        clientPhone: record.plushMachine.phone ?? null,
      }).catch((e) => console.error("[module-record-service] logFieldVisit pelucia falhou:", e));

      return {
        record: {
          id: record.id,
          title: record.plushMachine.name,
          summary: `Maquina ${record.plushMachine.machineNumber}`,
          details: [
            `Cliente: ${record.plushMachine.clientName ?? "-"}`,
            `Codigo: ${record.plushMachine.code}`,
            `Fichas: ${record.plushCountOut}`,
            `Comissao: ${record.commissionPercentage}%`,
            `Pagamento: ${rotuloDeStatus(record.paymentMethod, PAYMENT_METHOD_LABEL)}`,
            `Dinheiro retirado: ${formatCurrency(Number(record.cashInMachineAmount ?? 0))}`,
            `Compensacao: ${record.compensationStatus === "WORTH_IT" ? "Compensa" : "Não compensa"}`,
          ],
          amount: formatCurrency(Number(record.companyAmount)),
          paymentMethod: record.paymentMethod,
          attachments: [
            ...(record.coinPhotoId ? [{ id: record.coinPhotoId, label: "Foto das moedas" }] : []),
            ...(record.giftPhotoId ? [{ id: record.giftPhotoId, label: "Foto dos brindes" }] : []),
            ...(record.pixProofId ? [{ id: record.pixProofId, label: "Comprovante do PIX" }] : []),
          ],
          badge: record.plushMachine.active ? "Ativa" : "Inativa",
          createdAt: record.createdAt.toISOString(),
        },
        source: "database",
      };
    }
    case "bilhar-pebolim": {
      const parsedBilliard = createBilliardSchema.parse(payload);
      const hasReadings =
        parsedBilliard.previousReading != null && parsedBilliard.currentReading != null;
      const readingDifference = hasReadings
        ? calculateCounterReadingDifference(
            parsedBilliard.previousReading as string,
            parsedBilliard.currentReading as string,
          )
        : null;
      if (readingDifference && !readingDifference.ok) {
        throw new Error(readingDifference.error);
      }
      const data = {
        ...parsedBilliard,
        quantityOfChips:
          readingDifference && readingDifference.ok
            ? readingDifference.chips
            : parsedBilliard.quantityOfChips,
      };
      const billiardPercentage = data.percentage ?? 0;
      const pointCode = buildBilliardPointCode(data);
      // Pano trocado nesta visita: as fichas desta visita ficaram no pano
      // antigo, entao o contador do pano novo comeca do zero.
      const accumulatedChips = data.clothChanged
        ? 0
        : (data.accumulatedChips ?? 0) + data.quantityOfChips;
      const existingPoint = await prisma.billiardPoint.findUnique({
        where: {
          organizationId_code: {
            organizationId: session.organizationId,
            code: pointCode,
          },
        },
        select: { id: true },
      });
      const usesStructuredRoofPayment =
        data.roofInstallmentAmount !== undefined || data.roofPaidAmount !== undefined;
      const roofInstallmentAmount = Math.max(data.roofInstallmentAmount ?? 0, 0);
      const roofPaidAmount = Math.max(data.roofPaidAmount ?? 0, 0);
      const roofChargeType = data.roofChargeType ?? "FIXED";
      let registrationNumber: number | undefined;
      if (!existingPoint) {
        // Usa MAX atômico em vez de findFirst+1 para evitar race condition com múltiplos usuários simultâneos.
        const result = await prisma.$queryRaw<[{ next: number }]>`
          SELECT COALESCE(MAX("registrationNumber"), 0) + 1 AS next
          FROM "BilliardPoint"
          WHERE "organizationId" = ${session.organizationId}
        `;
        registrationNumber = result[0]?.next ?? 1;
      }
      const grossAmount = data.quantityOfChips * data.chipValue;
      const collectionDate = data.collectionDate || data.maintenanceDate || new Date().toISOString();
      const installationTotal = data.installationCost + (data.structureCost ?? 0);
      const { point, record } = await prisma.$transaction(async (tx) => {
        // Trava o ponto durante o calculo para duas visitas simultaneas nao
        // sobrescreverem o saldo parcial uma da outra.
        const currentRows = await tx.$queryRaw<
          Array<{ roofOpenDebt: unknown; roofFixedInstallment: unknown }>
        >`
          SELECT "roofOpenDebt", "roofFixedInstallment"
          FROM "BilliardPoint"
          WHERE "organizationId" = ${session.organizationId}
            AND "code" = ${pointCode}
          FOR UPDATE
        `;
        const currentPoint = currentRows[0];
        const roofPreviousBalance = Number(currentPoint?.roofOpenDebt ?? 0);
        const roofBalance = calculateBilliardRoofBalance({
          previousBalance: roofPreviousBalance,
          installmentAmount: roofInstallmentAmount,
          paidAmount: roofPaidAmount,
        });
        if (
          usesStructuredRoofPayment &&
          roofPaidAmount > roofPreviousBalance + roofInstallmentAmount + 0.005
        ) {
          throw new Error("O valor pago não pode ser maior que o saldo do telhado.");
        }
        const roofBalanceAfter = usesStructuredRoofPayment
          ? roofBalance.balanceAfter
          : Math.max(data.roofDebt ?? roofPreviousBalance, 0);
        const roofFixedInstallment =
          usesStructuredRoofPayment && roofChargeType === "FIXED" && roofInstallmentAmount > 0
            ? roofInstallmentAmount
            : Number(currentPoint?.roofFixedInstallment ?? 0);

        const point = await tx.billiardPoint.upsert({
          where: {
            organizationId_code: {
              organizationId: session.organizationId,
              code: pointCode,
            },
          },
          create: {
            organizationId: session.organizationId,
            createdById: session.userId,
            registrationNumber,
            code: pointCode,
            name: data.pointName,
            clientName: data.clientName,
            cep: data.cep,
            street: data.street,
            city: data.city,
            neighborhood: data.neighborhood,
            state: data.state,
            phone: data.phone,
            cpf: data.cpf,
            cnpj: data.cnpj,
            tableModel: data.tableModel,
            chipValue: data.chipValue,
            roofOpenDebt: roofBalanceAfter,
            roofFixedInstallment,
            routeNumber: data.routeNumber,
            partialRoute: data.partialRoute,
            accumulatedChips,
            ...(hasReadings ? { lastCounterReading: data.currentReading } : {}),
            ...(data.percentage !== undefined ? { clientPercentage: data.percentage } : {}),
          },
          update: {
            name: data.pointName,
            clientName: data.clientName,
            cep: data.cep,
            street: data.street,
            city: data.city,
            neighborhood: data.neighborhood,
            state: data.state,
            phone: data.phone,
            cpf: data.cpf,
            cnpj: data.cnpj,
            tableModel: data.tableModel,
            chipValue: data.chipValue,
            roofOpenDebt: roofBalanceAfter,
            roofFixedInstallment,
            routeNumber: data.routeNumber,
            partialRoute: data.partialRoute,
            accumulatedChips,
            ...(hasReadings ? { lastCounterReading: data.currentReading } : {}),
            ...(data.percentage !== undefined ? { clientPercentage: data.percentage } : {}),
          },
        });

        const record = await tx.billiardCollection.create({
          data: {
            organizationId: session.organizationId,
            createdById: session.userId,
            billiardPointId: point.id,
            collectionDate: toDate(collectionDate),
            quantityOfChips: data.quantityOfChips,
            previousReading: hasReadings ? data.previousReading : null,
            currentReading: hasReadings ? data.currentReading : null,
            clothChanged: data.clothChanged ?? false,
            grossAmount,
            percentage: billiardPercentage,
            discountAmount: data.discountAmount ?? 0,
            roofAmount: usesStructuredRoofPayment
              ? roofInstallmentAmount
              : (data.roofDebt ?? roofBalanceAfter),
            roofChargeType: usesStructuredRoofPayment ? roofChargeType : null,
            roofPreviousBalance: usesStructuredRoofPayment ? roofPreviousBalance : null,
            roofPaidAmount: usesStructuredRoofPayment ? roofPaidAmount : null,
            roofBalanceAfter: usesStructuredRoofPayment ? roofBalanceAfter : null,
            roofPaymentMethod:
              usesStructuredRoofPayment && roofPaidAmount === 0
                ? null
                : mapPaymentMethod(data.roofPaymentMethod ?? "ABERTO"),
            employeeCost: data.employeeCost,
            installationCost: installationTotal,
            maintenanceCost: data.maintenanceCost,
            otherCost: data.otherCost,
            registerNumber: pointCode,
          },
          include: { billiardPoint: true },
        });

        return { point, record };
      });

      if (data.photoFileIds && data.photoFileIds.length > 0) {
        await prisma.fileAsset.updateMany({
          where: { id: { in: data.photoFileIds }, organizationId: session.organizationId },
          data: { entityType: "BILLIARD_COLLECTION", entityId: record.id },
        });
      }

      const maintenanceDate = data.maintenanceDate || data.nextMaintenanceDate;
      const maintenanceNotes = buildBilliardNotes(data);

      if (maintenanceDate || data.materials || maintenanceNotes) {
        await prisma.billiardMaintenance.create({
          data: {
            organizationId: session.organizationId,
            createdById: session.userId,
            billiardPointId: point.id,
            maintenanceDate: toDate(maintenanceDate || collectionDate),
            materials: data.materials,
            notes: maintenanceNotes,
            status: data.maintenanceDate ? "DONE" : "SCHEDULED",
          },
        });
      }

      const billiardTotals = calculateBilliardFinancials({
        quantityOfChips: data.quantityOfChips,
        chipValue: data.chipValue,
        percentage: billiardPercentage,
        employeeCost: data.employeeCost,
        installationCost: installationTotal,
        maintenanceCost: data.maintenanceCost,
        otherCost: data.otherCost,
        roofPaidAmount: usesStructuredRoofPayment ? roofPaidAmount : 0,
        roofDebt: usesStructuredRoofPayment ? 0 : data.roofDebt,
        discountAmount: data.discountAmount,
      });
      const companyShare = billiardTotals.finalValue;

      await logFieldVisitForModuleRecord({
        organizationId: session.organizationId,
        createdById: session.userId,
        targetId: record.billiardPointId,
        visitType: "BILLIARD",
        occurredAt: record.collectionDate,
        incomeAmount: grossAmount + (usesStructuredRoofPayment ? roofPaidAmount : 0),
        expenseAmount:
          data.employeeCost +
          installationTotal +
          data.maintenanceCost +
          data.otherCost +
          (usesStructuredRoofPayment ? 0 : (data.roofDebt ?? 0)) +
          (data.discountAmount ?? 0) +
          billiardTotals.clientShare,
        clientName: record.billiardPoint.clientName ?? null,
        clientPhone: record.billiardPoint.phone ?? null,
      }).catch((e) => console.error("[module-record-service] logFieldVisit bilhar falhou:", e));

      return {
        record: {
          id: record.id,
          title: record.billiardPoint.name,
          summary: record.billiardPoint.tableModel ?? "Mesa de bilhar",
          details: [
            `Ponto nº: ${record.billiardPoint.registrationNumber ?? "-"}`,
            `Cidade: ${record.billiardPoint.city ?? "-"}`,
            `Rota: ${record.billiardPoint.routeNumber ?? "-"}`,
            ...(hasReadings
              ? [`Leitura: ${data.previousReading} → ${data.currentReading}`]
              : []),
            `Fichas: ${record.quantityOfChips}`,
            data.clothChanged ? "Pano trocado nesta visita" : `Acumulado: ${accumulatedChips}/1500`,
            `Manutencao: ${formatShortDate(record.collectionDate)}`,
          ],
          amount: formatCurrency(companyShare),
          badge: accumulatedChips >= 1500 ? "Trocar pano" : "OK",
          createdAt: record.createdAt.toISOString(),
        },
        source: "database",
      };
    }
    case "bx": {
      const data = createBxSchema.parse(payload);
      // DELIVERED fica como codigo canonico do premio; PRIZE continua aceito para
      // compatibilidade com formularios/rascunhos antigos.
      const receiptStatus = data.receiptStatus === "PRIZE" ? "DELIVERED" : data.receiptStatus;
      const bxTotals = calculateBxFinancials({
        incomeAmount: data.incomeAmount,
        expenseAmount: data.expenseAmount,
        deliveredAmount: data.deliveredAmount,
        discountAmount: data.discountAmount,
        receiptStatus,
      });
      const nameKey = moduleClientKey(data.clientName);
      await prisma.bxClient.upsert({
        where: { organizationId_nameKey: { organizationId: session.organizationId, nameKey } },
        create: {
          organizationId: session.organizationId,
          createdById: session.userId,
          nameKey,
          clientName: data.clientName,
          phone: data.phone,
          cpf: data.cpf,
          cep: data.cep,
          street: data.street,
          neighborhood: data.neighborhood,
          city: data.city,
          state: data.state,
          exceptionClient: data.exceptionClient,
        },
        update: {
          clientName: data.clientName,
          phone: data.phone,
          cpf: data.cpf,
          cep: data.cep,
          street: data.street,
          neighborhood: data.neighborhood,
          city: data.city,
          state: data.state,
          exceptionClient: data.exceptionClient,
        },
      });
      const record = await prisma.bxTransaction.create({
        data: {
          organizationId: session.organizationId,
          createdById: session.userId,
          clientName: data.clientName,
          phone: data.phone,
          cpf: data.cpf,
          cep: data.cep,
          street: data.street,
          neighborhood: data.neighborhood,
          city: data.city,
          state: data.state,
          collectNumber: data.collectNumber,
          // O funcionario responsavel e quem entregou ao cliente sao sempre quem fez o
          // fechamento -- ver [[project_bx_operator_from_login]].
          agentName: session.name,
          receiverName: session.name,
          occurredAt: toDate(data.occurredAt),
          sentToAgentAmount: data.sentToAgentAmount,
          deliveredAmount: data.deliveredAmount,
          incomeAmount: data.incomeAmount,
          expenseAmount: data.expenseAmount,
          totalAmount: bxTotals.netAmount,
          discountAmount: data.discountAmount,
          customerDebt: data.customerDebt ?? 0,
          generatedDebtAmount:
            receiptStatus === "NOT_RECEIVED" ? (data.generatedDebtAmount ?? 0) : 0,
          paymentMethod: data.paymentMethod ? mapPaymentMethod(data.paymentMethod) : undefined,
          exceptionClient: data.exceptionClient,
          receiptStatus,
          screenPhotoId: data.screenPhotoFileId,
          paperPhotoId: data.paperPhotoFileId,
          notes: data.notes,
        },
      });

      await logFieldVisitForModuleRecord({
        organizationId: session.organizationId,
        createdById: session.userId,
        targetId: record.id,
        visitType: "BX",
        occurredAt: record.occurredAt,
        incomeAmount: Number(record.incomeAmount),
        expenseAmount: bxTotals.expenseAmount,
        clientName: record.clientName ?? null,
        clientPhone: record.phone ?? null,
      }).catch((e) => console.error("[module-record-service] logFieldVisit bx falhou:", e));

      return {
        record: {
          id: record.id,
          title: record.clientName,
          // Quem fez a operacao vem do login, nao de um numero digitado --
          // aqui e a propria criacao, entao o nome ja esta na sessao.
          summary: `Funcionário: ${session.name}`,
          details: [
            `Funcionário responsável: ${record.agentName ?? record.receiverName ?? "-"}`,
            `Status: ${rotuloDeStatus(record.receiptStatus, RECEIPT_STATUS_LABEL)}`,
            data.exceptionClient ? "Cliente excecao" : "Fluxo padrao",
          ],
          amount: formatCurrency(Number(record.totalAmount)),
          badge: rotuloDeStatus(record.receiptStatus, RECEIPT_STATUS_LABEL),
          createdAt: record.createdAt.toISOString(),
        },
        source: "database",
      };
    }
    case "h-caca-niquel": {
      const data = createSlotSchema.parse(payload);
      const existingMachine = data.machineId
        ? await prisma.slotMachine.findFirst({
            where: { id: data.machineId, organizationId: session.organizationId },
          })
        : null;

      const clientSequenceNumber = !existingMachine
        ? "1"
        : data.newClient
          ? String((Number(existingMachine.clientSequenceNumber) || 0) + 1)
          : existingMachine.clientSequenceNumber;

      const resetDebtForNewClient = !existingMachine || data.newClient;

      // Numero da maquina PARA O CLIENTE (1, 2, 3...) -- conta quantas
      // maquinas esse cliente ja tem e usa a proxima. So recalcula quando a
      // maquina e nova ou trocou de cliente (newClient); senao mantem o
      // numero que ja tinha.
      let clientMachineNumber = existingMachine?.clientMachineNumber ?? 1;
      if (resetDebtForNewClient) {
        const outrasMaquinasDoCliente = await prisma.slotMachine.count({
          where: {
            organizationId: session.organizationId,
            clientName: data.clientName ?? "",
            ...(existingMachine ? { id: { not: existingMachine.id } } : {}),
          },
        });
        clientMachineNumber = outrasMaquinasDoCliente + 1;
      }
      const baseDebt = resetDebtForNewClient
        ? data.initialAmountMode === "DEBT"
          ? data.initialAmount ?? 0
          : 0
        : data.customerDebt ?? 0;
      // P.P (pagamento pendente) abate do saldo permanente da divida, separado do desconto pos-split (customerDebtDiscounted).
      const previousCustomerDebt = Math.max(baseDebt - (data.ppValue ?? 0), 0);

      // Valor inicial em modo "Negativo" entra no negativo deste fechamento, igual um negativo manual.
      const initialNegativeBonus =
        resetDebtForNewClient && data.initialAmountMode === "NEGATIVE" ? data.initialAmount ?? 0 : 0;
      const effectiveNegativeAmount = (data.negativeAmount ?? 0) + initialNegativeBonus;
      const previousMachineDebt = resetDebtForNewClient
        ? 0
        : Number(existingMachine?.machineDebt ?? 0);
      // "Negativo" agora e um saldo lembrado (igual a divida do cliente): o
      // valor enviado pelo funcionario JA E o novo saldo da maquina, nao um
      // lancamento avulso que se perde no fim do fechamento.
      const machineDebt = effectiveNegativeAmount;
      const automaticGeneratedDebt = roundMoney(
        Math.max(
          -computeSlotSplit({
            ...data,
            previousMachineDebt,
            finalMachineDebt: effectiveNegativeAmount,
            feedingNegativeAmount: 0,
            customerDebtDiscounted: 0,
            generatedDebtAmount: 0,
          }).clientShareFinal,
          0,
        ),
      );
      const customerDebt = Math.max(
        previousCustomerDebt +
          automaticGeneratedDebt -
          (data.customerDebtDiscounted ?? 0),
        0,
      );

      // newClient force-clears cadastro fields not resent, so the old client's data never lingers under the new one.
      const clientFields = resetDebtForNewClient
        ? {
            clientName: data.clientName ?? "",
            phone: data.phone ?? "",
            cpf: data.cpf ?? "",
            cep: data.cep ?? "",
            street: data.street ?? "",
            neighborhood: data.neighborhood ?? "",
            city: data.city ?? "",
            state: data.state ?? "",
          }
        : {
            clientName: data.clientName,
            phone: data.phone,
            cpf: data.cpf,
            cep: data.cep,
            street: data.street,
            neighborhood: data.neighborhood,
            city: data.city,
            state: data.state,
          };

      // Antes era upsert por um numero digitado pelo funcionario -- agora a
      // maquina existente e sempre achada pelo id real (machineId, que veio
      // do initialClientId da tela), nunca por um numero que ele digitou.
      const machine = existingMachine
        ? await prisma.slotMachine.update({
            where: { id: existingMachine.id },
            data: {
              clientSequenceNumber,
              clientMachineNumber,
              ...clientFields,
              customerDebt,
              machineDebt,
              ppValue: data.ppValue ?? 0,
              initialAmount: data.initialAmount ?? 0,
              initialAmountMode: data.initialAmountMode,
              optionalGreedAmount: data.optionalGreedAmount ?? 0,
              active: data.active ?? true,
            },
          })
        : await prisma.slotMachine.create({
            data: {
              organizationId: session.organizationId,
              uniqueMachineNumber: randomUUID(),
              clientSequenceNumber,
              clientMachineNumber,
              ...clientFields,
              customerDebt,
              machineDebt,
              ppValue: data.ppValue ?? 0,
              initialAmount: data.initialAmount ?? 0,
              initialAmountMode: data.initialAmountMode,
              optionalGreedAmount: data.optionalGreedAmount ?? 0,
              active: data.active ?? true,
            },
      });

      // "Conferencias" = quantos fechamentos essa maquina ja teve HOJE --
      // automatico, nao e mais digitado pelo funcionario. Se essa e a 2a
      // vez que fecha a mesma maquina no mesmo dia, vira "2" sozinho.
      const occurredAtDate = toDate(data.occurredAt);
      const dayStart = new Date(occurredAtDate);
      dayStart.setHours(0, 0, 0, 0);
      const dayEnd = new Date(occurredAtDate);
      dayEnd.setHours(23, 59, 59, 999);
      const conferenceCount =
        (await prisma.slotCollection.count({
          where: { slotMachineId: machine.id, occurredAt: { gte: dayStart, lte: dayEnd } },
        })) + 1;

      const record = await prisma.slotCollection.create({
        data: {
          organizationId: session.organizationId,
          createdById: session.userId,
          slotMachineId: machine.id,
          occurredAt: occurredAtDate,
          currentIncome: data.currentIncome,
          previousIncome: data.previousIncome,
          incomeDifference: data.currentIncome - data.previousIncome,
          currentExpense: data.currentExpense,
          previousExpense: data.previousExpense,
          expenseDifference: data.currentExpense - data.previousExpense,
          percentageSplit: data.percentageSplit,
          optionalGreedAmount: data.optionalGreedAmount,
          conferenceCount,
          previousMachineDebt,
          negativeAmount: effectiveNegativeAmount,
          feedingNegativeAmount: 0,
          previousCustomerDebt,
          customerDebtDiscounted: data.customerDebtDiscounted,
          generatedDebtAmount: automaticGeneratedDebt,
          finalCustomerDebt: customerDebt,
          paymentMethod: data.paymentMethod ? mapPaymentMethod(data.paymentMethod) : undefined,
          screenPhotoId: data.screenPhotoFileId,
          notes: data.notes,
        },
        include: { slotMachine: true },
      });

      const { houseAmount, clientShareFinal } = computeSlotSplit({
        ...data,
        previousMachineDebt,
        finalMachineDebt: effectiveNegativeAmount,
        feedingNegativeAmount: 0,
        generatedDebtAmount: automaticGeneratedDebt,
      });

      await logFieldVisitForModuleRecord({
        organizationId: session.organizationId,
        createdById: session.userId,
        targetId: record.slotMachineId,
        visitType: "SLOT_H",
        occurredAt: record.occurredAt,
        incomeAmount: Math.max(houseAmount, 0),
        expenseAmount: Math.max(-houseAmount, 0),
        clientName: record.slotMachine.clientName ?? null,
        clientPhone: record.slotMachine.phone ?? null,
      }).catch((e) => console.error("[module-record-service] logFieldVisit h-caca-niquel falhou:", e));

      return {
        record: {
          id: record.id,
          title: record.slotMachine.clientName || `Máquina ${record.slotMachine.clientMachineNumber}`,
          summary: record.slotMachine.clientName
            ? `${record.slotMachine.clientName} · Máquina ${record.slotMachine.clientMachineNumber}`
            : `Máquina ${record.slotMachine.clientMachineNumber}`,
          details: [
            `Conferencias: ${record.conferenceCount}`,
            `Entrada: ${formatCurrency(Number(record.currentIncome))}`,
            `Cliente: ${formatCurrency(clientShareFinal)}`,
            `Casa: ${formatCurrency(houseAmount)}`,
          ],
          amount: formatCurrency(houseAmount),
          badge: record.slotMachine.active ? "Ativa" : "Inativa",
          createdAt: record.createdAt.toISOString(),
        },
        source: "database",
      };
    }
    case "credito-financeiro": {
      const data = createMachineContractSchema.parse(payload);
      const credit = calculateCreditTerms(
        data.amount,
        data.monthlyInterest ?? 0,
        data.installmentsCount,
      );
      const issueDate = toDate(data.contractDate);
      const dueDate = toDate(data.dueDate);
      if (dueDate.getTime() < issueDate.getTime()) {
        throw new ModuleRecordValidationError(
          "O vencimento nao pode ser anterior a data do emprestimo.",
        );
      }

      if (data.signatureFileId) {
        const signatureFile = await prisma.fileAsset.findFirst({
          where: {
            id: data.signatureFileId,
            organizationId: session.organizationId,
            category: "CONTRACT",
          },
          select: { id: true },
        });
        if (!signatureFile) {
          throw new ModuleRecordValidationError(
            "O contrato anexado nao pertence a esta empresa ou nao e valido.",
          );
        }
      }

      const record = await prisma.$transaction(async (tx) => {
        const contract = await tx.machineContract.create({
          data: {
            organizationId: session.organizationId,
            createdById: session.userId,
            clientCode: data.clientCode,
            clientName: data.clientName,
            amount: credit.principal,
            contractDate: issueDate,
            year: data.year,
            percentage: data.percentage,
            monthlyInterest: credit.monthlyInterestRate,
            installmentFixed: data.installmentFixed,
            guaranteeEnabled: data.guaranteeEnabled,
            signatureLink: data.signatureLink,
            signatureFileId: data.signatureFileId,
            streetLoanAmount: data.streetLoanAmount,
            monthlyInterestTotal: credit.totalInterest,
            generalPercentageAvg: data.generalPercentageAvg,
            expenseAmount: data.expenseAmount ?? 0,
            paymentMethod: data.paymentMethod ? mapPaymentMethod(data.paymentMethod) : undefined,
            status: mapContractStatus(data.status),
            notes: data.notes,
          },
        });

        await tx.financialEntry.create({
          data: {
            organizationId: session.organizationId,
            module: "MACHINE",
            kind: "RECEIVABLE",
            direction: "INCOME",
            status: "PENDING",
            description: `Cobranca de ${contract.clientName}`,
            referenceCode: `CRED-${contract.clientCode}`,
            sourceEntityType: "MACHINE_CONTRACT",
            sourceEntityId: contract.id,
            issueDate,
            dueDate,
            totalAmount: credit.totalReceivable,
            paidAmount: 0,
            interestAmount: credit.totalInterest,
            remainingAmount: credit.totalReceivable,
            installmentsCount: credit.installmentsCount,
            notes: data.notes,
            createdById: session.userId,
          },
        });

        const operationExpense = data.expenseAmount ?? 0;
        if (operationExpense > 0) {
          const expense = await tx.financialEntry.create({
            data: {
              organizationId: session.organizationId,
              module: "MACHINE",
              kind: "EXPENSE",
              direction: "EXPENSE",
              status: "PAID",
              description: `Despesa do emprestimo de ${contract.clientName}`,
              referenceCode: `CRED-${contract.clientCode}-DESP`,
              sourceEntityType: "MACHINE_CONTRACT",
              sourceEntityId: contract.id,
              issueDate,
              paidAt: issueDate,
              totalAmount: operationExpense,
              paidAmount: operationExpense,
              remainingAmount: 0,
              paymentMethod: data.paymentMethod ? mapPaymentMethod(data.paymentMethod) : undefined,
              createdById: session.userId,
            },
          });
          await tx.payment.create({
            data: {
              organizationId: session.organizationId,
              financialEntryId: expense.id,
              amount: operationExpense,
              paymentDate: issueDate,
              method: data.paymentMethod ? mapPaymentMethod(data.paymentMethod) : "OTHER",
              notes: "Despesa registrada junto ao emprestimo",
              createdById: session.userId,
            },
          });
        }

        return contract;
      });

      const signed = Boolean(record.signatureLink || record.signatureFileId);

      return {
        record: {
          id: record.id,
          title: record.clientName,
          summary: `Contrato ${record.clientCode}`,
          details: [
            `Ano: ${record.year}`,
            `Juros: ${record.monthlyInterest ?? 0}% ao mes`,
            `Parcelas: ${credit.installmentsCount} de ${formatCurrency(credit.installmentAmount)}`,
            `Vencimento: ${formatShortDate(dueDate)}`,
            `Total a receber: ${formatCurrency(credit.totalReceivable)}`,
            `Garantia: ${record.guaranteeEnabled ? "Sim" : "Nao"}`,
            `Assinatura: ${signed ? "Sim" : "Pendente"}`,
            `Despesa: ${formatCurrency(Number(record.expenseAmount ?? 0))}`,
          ],
          amount: formatCurrency(credit.totalReceivable),
          badge: rotuloDeStatus(record.status, CONTRACT_STATUS_LABEL),
          createdAt: record.createdAt.toISOString(),
        },
        source: "database",
      };
    }
    case "mercado-autonomo": {
      const data = createMarketSchema.parse(payload);
      const record = await prisma.condominiumMarketEntry.create({
        data: {
          organizationId: session.organizationId,
          movementDate: toDate(data.movementDate),
          description: data.description,
          direction: mapDirection(data.direction),
          amount: data.amount,
          expenseAmount: data.expenseAmount,
          paymentMethod: data.paymentMethod ? mapPaymentMethod(data.paymentMethod) : undefined,
          notes: data.notes,
        },
      });

      const netAmount = data.direction === "SAIDA" ? -(data.amount + data.expenseAmount) : data.amount - data.expenseAmount;

      return {
        record: {
          id: record.id,
          title: record.description,
          summary: `Movimento ${data.direction}`,
          details: [
            `Data: ${formatShortDate(record.movementDate)}`,
            `Despesa: ${formatCurrency(Number(record.expenseAmount ?? 0))}`,
            `Saldo: ${formatCurrency(netAmount)}`,
          ],
          amount: formatCurrency(netAmount),
          badge: rotuloDeStatus(data.direction, DIRECTION_LABEL),
          createdAt: record.createdAt.toISOString(),
        },
        source: "database",
      };
    }
    case "marketing": {
      const data = createMarketingSchema.parse(payload);
      const record = await prisma.marketingContract.create({
        data: {
          organizationId: session.organizationId,
          name: data.name,
          personType: data.personType === "PJ" ? "COMPANY" : "INDIVIDUAL",
          cpf: data.cpf,
          cnpj: data.cnpj,
          serviceType: data.serviceType,
          contractValue: data.contractValue,
          contractDate: toDate(data.contractDate),
          address: data.address,
          phone: data.phone,
          email: data.email,
          signatureLink: data.signatureLink,
          signatureFileId: data.signatureFileId,
          expenseAmount: data.expenseAmount ?? 0,
          paymentMethod: data.paymentMethod ? mapPaymentMethod(data.paymentMethod) : undefined,
          generatedFileId: data.contractFileId,
          status: mapContractStatus(data.status),
          pipelineStage: "LEAD",
          onboardingChecklist: {
            contractSigned: false,
            paymentConfirmed: false,
            strategicDiagnosis: false,
            logoReceived: false,
            photosVideosReceived: false,
            socialMediaAccess: false,
            competitorsDefined: false,
            objectivesDefined: false,
            contentInspirations: false,
          },
        },
      });

      const signed = Boolean(record.signatureLink || record.signatureFileId);
      const netAmount = data.contractValue - (data.expenseAmount ?? 0);

      return {
        record: {
          id: record.id,
          title: record.name,
          summary: record.serviceType,
          details: [
            `Tipo: ${rotuloDeStatus(data.personType, PERSON_TYPE_LABEL)}`,
            `Data: ${formatShortDate(record.contractDate)}`,
            `Assinatura: ${signed ? "Sim" : "Pendente"}`,
            `Status: ${rotuloDeStatus(record.status, CONTRACT_STATUS_LABEL)}`,
            `Despesa: ${formatCurrency(Number(record.expenseAmount ?? 0))}`,
          ],
          amount: formatCurrency(netAmount),
          badge: rotuloDeStatus(record.status, CONTRACT_STATUS_LABEL),
          createdAt: record.createdAt.toISOString(),
        },
        source: "database",
      };
    }
    case "plataforma-online": {
      const data = createPlatformSchema.parse(payload);
      const record = await prisma.brazilBetsEntry.create({
        data: {
          organizationId: session.organizationId,
          movementDate: toDate(data.movementDate),
          description: data.description,
          direction: mapDirection(data.direction),
          status: mapFinancialStatus(data.status),
          amount: data.amount,
          expenseAmount: data.expenseAmount ?? 0,
          paymentMethod: data.paymentMethod ? mapPaymentMethod(data.paymentMethod) : undefined,
          notes: data.notes,
        },
      });

      const expenseAmount = Number(record.expenseAmount ?? 0);
      const netAmount =
        data.direction === "SAIDA" ? -(data.amount + expenseAmount) : data.amount - expenseAmount;

      return {
        record: {
          id: record.id,
          title: record.description,
          summary: `Movimento ${data.direction}`,
          details: [
            `Data: ${formatShortDate(record.movementDate)}`,
            `Status: ${rotuloDeStatus(record.status, FINANCIAL_STATUS_LABEL)}`,
            `Despesa: ${formatCurrency(expenseAmount)}`,
            `Liquido: ${formatCurrency(netAmount)}`,
          ],
          amount: formatCurrency(netAmount),
          badge: rotuloDeStatus(record.status, FINANCIAL_STATUS_LABEL),
          createdAt: record.createdAt.toISOString(),
        },
        source: "database",
      };
    }
    case "locacao": {
      const data = createRentalSchema.parse(payload);
      const { signalAmount, balanceAmount } = calculateRentalFinancials({
        totalAmount: data.totalAmount,
        signalEnabled: data.signalEnabled ?? false,
        signalPercentage: data.signalPercentage,
        expenseAmount: data.expenseAmount,
      });

      const nameKey = moduleClientKey(data.clientName);
      await prisma.rentalClient.upsert({
        where: { organizationId_nameKey: { organizationId: session.organizationId, nameKey } },
        create: {
          organizationId: session.organizationId,
          createdById: session.userId,
          nameKey,
          clientName: data.clientName,
          phone: data.phone,
          document: data.document,
          localName: data.localName,
        },
        update: {
          clientName: data.clientName,
          phone: data.phone,
          document: data.document,
          localName: data.localName,
        },
      });

      const record = await prisma.rentalOrder.create({
        data: {
          organizationId: session.organizationId,
          createdById: session.userId,
          clientName: data.clientName,
          phone: data.phone,
          document: data.document,
          localName: data.localName,
          eventDate: toDate(data.eventDate),
          totalAmount: data.totalAmount,
          signalPercentage: data.signalEnabled ? data.signalPercentage : undefined,
          signalAmount,
          balanceAmount,
          expenseAmount: data.expenseAmount ?? 0,
          paymentMethod: data.paymentMethod ? mapPaymentMethod(data.paymentMethod) : undefined,
          paymentStatus: data.paymentStatus as FinancialStatus,
          contractNumber: data.contractNumber,
          notes: data.notes,
        },
      });

      await logFieldVisitForModuleRecord({
        organizationId: session.organizationId,
        createdById: session.userId,
        targetId: record.id,
        visitType: "RENTAL",
        occurredAt: record.eventDate,
        incomeAmount: Number(record.totalAmount),
        expenseAmount: Number(record.expenseAmount ?? 0),
        clientName: record.clientName ?? null,
        clientPhone: record.phone ?? null,
      }).catch((e) => console.error("[module-record-service] logFieldVisit locacao falhou:", e));

      return {
        record: {
          id: record.id,
          title: data.clientName,
          summary: record.localName,
          details: [
            `Data: ${formatShortDate(record.eventDate)}`,
            `Sinal: ${formatCurrency(Number(record.signalAmount ?? 0))}`,
            `Despesa: ${formatCurrency(Number(record.expenseAmount ?? 0))}`,
            `Saldo: ${formatCurrency(Number(record.balanceAmount ?? 0))}`,
          ],
          amount: formatCurrency(Number(record.balanceAmount ?? record.totalAmount)),
          badge: rotuloDeStatus(record.paymentStatus, FINANCIAL_STATUS_LABEL),
          createdAt: record.createdAt.toISOString(),
        },
        source: "database",
      };
    }
    case "financas-pessoais": {
      const data = createPersonalFinanceSchema.parse(payload);
      const record = await prisma.personalFinanceRecord.create({
        data: {
          organizationId: session.organizationId,
          createdById: session.userId,
          title: data.title,
          type: mapPersonalEntryType(data.type),
          category: data.category,
          amount: data.amount,
          dueDate: toDate(data.dueDate),
          paymentMethod: data.paymentMethod ? mapPaymentMethod(data.paymentMethod) : undefined,
          notes: data.notes,
        },
      });

      const signedAmount = record.type === "INCOME" ? Number(record.amount) : -Number(record.amount);

      return {
        record: {
          id: record.id,
          title: record.title,
          summary: record.category,
          details: [
            `Tipo: ${rotuloDeStatus(record.type, PERSONAL_ENTRY_TYPE_LABEL)}`,
            `Data: ${formatShortDate(record.dueDate ?? record.createdAt)}`,
          ],
          amount: formatCurrency(signedAmount),
          badge: rotuloDeStatus(record.type, PERSONAL_ENTRY_TYPE_LABEL),
          createdAt: record.createdAt.toISOString(),
        },
        source: "database",
      };
    }
    default:
      throw new Error("Modulo nao suportado.");
  }
}

export async function saveModuleRecord(
  session: SessionData,
  slug: ModuleSlug,
  payload: Record<string, unknown>,
) {
  return saveWithPrisma(session, slug, payload);
}

/**
 * Nome de quem criou o registro (createdById -- string solta, sem relacao
 * formal no Prisma). Usado no BX para mostrar "quem fez a operacao": isso
 * ja era salvo pelo login em todo registro, so nunca tinha sido lido de
 * volta pra tela -- ver [[project_bx_operator_from_login]].
 */
async function resolveCreatorNames(ids: (string | null | undefined)[]): Promise<Map<string, string>> {
  const unicos = [...new Set(ids.filter((id): id is string => Boolean(id)))];
  if (unicos.length === 0) return new Map();
  const usuarios = await prisma.user.findMany({
    where: { id: { in: unicos } },
    select: { id: true, name: true },
  });
  return new Map(usuarios.map((u) => [u.id, u.name]));
}

function getBxFinancialAmounts(record: {
  receiptStatus: string;
  incomeAmount: unknown;
  expenseAmount: unknown;
  deliveredAmount: unknown;
  discountAmount: unknown;
}) {
  return calculateBxFinancials({
    incomeAmount: Number(record.incomeAmount ?? 0),
    expenseAmount: Number(record.expenseAmount ?? 0),
    deliveredAmount: Number(record.deliveredAmount ?? 0),
    discountAmount: Number(record.discountAmount ?? 0),
    receiptStatus: record.receiptStatus,
  });
}

/**
 * Saldo devedor atual de um cliente do BX: pega a ultima operacao dele
 * (por clientName, BX nao tem cadastro de cliente compartilhado) e calcula
 * o que sobrou depois do desconto dela, mais a divida nova que ela gerou.
 * So operacao "Nao recebido" gera divida nova -- decisao do dono do projeto.
 */
async function resolveBxClientDebt(organizationId: string, clientName: string): Promise<number> {
  const anterior = await prisma.bxTransaction.findFirst({
    where: { organizationId, clientName },
    orderBy: { createdAt: "desc" },
    select: {
      customerDebt: true,
      discountAmount: true,
      generatedDebtAmount: true,
      receiptStatus: true,
    },
  });
  if (!anterior) return 0;
  const saldoRestante = Math.max(
    Number(anterior.customerDebt ?? 0) - Number(anterior.discountAmount ?? 0),
    0,
  );
  const dividaGerada =
    anterior.receiptStatus === "NOT_RECEIVED"
      ? Number(anterior.generatedDebtAmount ?? 0)
      : 0;
  return saldoRestante + dividaGerada;
}

export type BxPrizeItem = {
  id: string;
  clientName: string;
  location: string;
  amount: number;
  paymentMethod: string | null;
  occurredAt: string;
  operatorName: string;
};

/**
 * Lista premios da maquina. Os dois status internos entram
 * porque agora representam a mesma operacao; novos registros usam DELIVERED.
 * A aba Premio mostra o fechamento normal, nao um lancamento separado.
 */
export async function listBxPrizeRecords(session: SessionData): Promise<BxPrizeItem[]> {
  const adminDay = session.role === "ADMIN" ? currentBusinessDayRange() : null;
  const records = await prisma.bxTransaction.findMany({
    where: {
      organizationId: session.organizationId,
      receiptStatus: { in: ["DELIVERED", "PRIZE"] },
      ...(adminDay ? { occurredAt: { gte: adminDay.from, lte: adminDay.to } } : {}),
    },
    select: {
      id: true,
      clientName: true,
      street: true,
      neighborhood: true,
      city: true,
      deliveredAmount: true,
      expenseAmount: true,
      totalAmount: true,
      paymentMethod: true,
      occurredAt: true,
      createdById: true,
    },
    orderBy: { occurredAt: "desc" },
  });
  const nomes = await resolveCreatorNames(records.map((r) => r.createdById));

  return records.map((r) => {
    const deliveredAmount = Number(r.deliveredAmount ?? 0);
    const expenseAmount = Number(r.expenseAmount ?? 0);
    const amount =
      deliveredAmount > 0
        ? deliveredAmount
        : expenseAmount > 0
          ? expenseAmount
          : Math.abs(Number(r.totalAmount ?? 0));
    return {
      id: r.id,
      clientName: r.clientName,
      location: [r.street, r.neighborhood, r.city].filter(Boolean).join(", "),
      amount: session.role === "STAFF" ? 0 : amount,
      paymentMethod: r.paymentMethod,
      occurredAt: r.occurredAt.toISOString(),
      operatorName: r.createdById ? (nomes.get(r.createdById) ?? "-") : "-",
    };
  });
}

function buildDateWhere(range?: DateRange, campo: string = "createdAt") {
  if (!range || (!range.from && !range.to)) {
    return {};
  }

  return {
    [campo]: {
      ...(range.from ? { gte: range.from } : {}),
      ...(range.to ? { lte: range.to } : {}),
    },
  };
}

async function listModuleRecordsBase(
  session: SessionData,
  slug: ModuleSlug,
  take = 5,
  range?: DateRange,
): Promise<ModuleRecordItem[]> {
  try {
    switch (slug) {
      case "carreta-kids": {
        const records = await prisma.carretaKidsRecord.findMany({
          where: { organizationId: session.organizationId, ...buildDateWhere(range) },
          orderBy: { createdAt: "desc" },
          take,
        });

        return records.map((record) => ({
          id: record.id,
          title: record.locationName,
          summary: `Ficha ${record.sheetName}`,
          details: [
            `Data: ${formatShortDate(record.serviceDate)}`,
            `Pagamento: ${record.paymentMethod ? rotuloDeStatus(record.paymentMethod, PAYMENT_METHOD_LABEL) : "Não informado"}`,
            ...(record.entryTime ? [`Entrada: ${record.entryTime}`] : []),
            ...(record.exitTime ? [`Saida: ${record.exitTime}`] : []),
            `Despesa: ${formatCurrency(Number(record.expenseAmount ?? 0))}`,
          ],
          amount: formatCurrency(Number(record.totalAmount)),
          amountValue: Number(record.totalAmount),
          incomeValue: Number(record.tablePrice ?? 0),
          expenseValue: Number(record.expenseAmount ?? 0),
          badge: `${record.minutesCharged} min`,
          createdAt: record.createdAt.toISOString(),
        }));
      }
      case "maquinas-de-pelucia": {
        const records = await prisma.plushCollection.findMany({
          where: { organizationId: session.organizationId, ...buildDateWhere(range) },
          orderBy: { createdAt: "desc" },
          take,
          include: { plushMachine: true },
        });

        return records.map((record) => ({
          id: record.id,
          title: record.plushMachine.name,
          summary: `Maquina ${record.plushMachine.machineNumber}`,
          details: [
            `Cliente: ${record.plushMachine.clientName ?? "-"}`,
            `Codigo: ${record.plushMachine.code}`,
            `Fichas: ${record.plushCountOut}`,
            `Comissao: ${record.commissionPercentage}%`,
            `Pagamento: ${rotuloDeStatus(record.paymentMethod, PAYMENT_METHOD_LABEL)}`,
            `Dinheiro retirado: ${formatCurrency(Number(record.cashInMachineAmount ?? 0))}`,
            `Compensacao: ${record.compensationStatus === "WORTH_IT" ? "Compensa" : "Não compensa"}`,
          ],
          amount: formatCurrency(Number(record.companyAmount)),
          amountValue: Number(record.companyAmount),
          incomeValue: Number(record.grossAmount),
          expenseValue: Number(record.grossAmount) - Number(record.companyAmount),
          paymentMethod: record.paymentMethod,
          attachments: [
            ...(record.coinPhotoId ? [{ id: record.coinPhotoId, label: "Foto das moedas" }] : []),
            ...(record.giftPhotoId ? [{ id: record.giftPhotoId, label: "Foto dos brindes" }] : []),
            ...(record.pixProofId ? [{ id: record.pixProofId, label: "Comprovante do PIX" }] : []),
          ],
          badge: record.plushMachine.active ? "Ativa" : "Inativa",
          createdAt: record.createdAt.toISOString(),
        }));
      }
      case "bilhar-pebolim": {
        const records = await prisma.billiardCollection.findMany({
          where: { organizationId: session.organizationId, ...buildDateWhere(range) },
          orderBy: { createdAt: "desc" },
          take,
          include: { billiardPoint: true },
        });
        const creatorNames = await resolveCreatorNames(records.map((record) => record.createdById));

        return records.map((record) => {
          const grossAmount = Number(record.grossAmount);
          const percentage = Number(record.percentage ?? 0);
          const isLegacyRoofEntry = record.roofPaidAmount === null;
          const roofPaidAmount = isLegacyRoofEntry ? 0 : Number(record.roofPaidAmount ?? 0);
          const billiardTotals = calculateBilliardFinancials({
            quantityOfChips: record.quantityOfChips,
            chipValue: record.quantityOfChips > 0 ? grossAmount / record.quantityOfChips : 0,
            percentage,
            employeeCost: Number(record.employeeCost ?? 0),
            installationCost: Number(record.installationCost ?? 0),
            maintenanceCost: Number(record.maintenanceCost ?? 0),
            otherCost: Number(record.otherCost ?? 0),
            discountAmount: Number(record.discountAmount ?? 0),
            roofDebt: isLegacyRoofEntry ? Number(record.roofAmount ?? 0) : 0,
            roofPaidAmount,
          });
          const clientShare = billiardTotals.clientShare;
          const operatingCosts = billiardTotals.totalCosts;
          const companyShare = billiardTotals.finalValue;
          const operatorName = record.createdById
            ? (creatorNames.get(record.createdById) ?? "-")
            : "-";
          const financialBreakdown: ModuleFinancialBreakdownItem[] =
            companyShare >= 0
              ? [
                  {
                    direction: "INCOME",
                    category: "BILLIARD_INFINITY_RESULT",
                    categoryLabel: "Resultado da Infinity",
                    amount: companyShare,
                    status: "PAID",
                  },
                ]
              : [
                  {
                    direction: "EXPENSE",
                    category: "BILLIARD_NEGATIVE_RESULT",
                    categoryLabel: "Resultado negativo da mesa",
                    amount: Math.abs(companyShare),
                    status: "PAID",
                  },
                ];
          const commonDetails = [
            `Cliente: ${record.billiardPoint.clientName ?? "-"}`,
            `Cidade: ${record.billiardPoint.city ?? "-"}`,
            `Rota: ${record.billiardPoint.routeNumber ?? "-"}`,
            ...(record.previousReading != null && record.currentReading != null
              ? [`Leitura: ${record.previousReading} → ${record.currentReading}`]
              : []),
            `Fichas: ${record.quantityOfChips}`,
            ...(record.clothChanged ? ["Pano trocado nesta visita"] : []),
            `Manutencao: ${formatShortDate(record.collectionDate)}`,
            `Funcionário: ${operatorName}`,
          ];
          const financialDetails = [
            `Bruto das fichas: ${formatCurrency(grossAmount)}`,
            ...(percentage > 0
              ? [`Repasse ao cliente (${percentage}%): ${formatCurrency(clientShare)}`]
              : []),
            `Custos e descontos: ${formatCurrency(operatingCosts)}`,
            ...(record.roofPaidAmount !== null
              ? [
                  `Parcela do telhado: ${formatCurrency(Number(record.roofAmount ?? 0))}`,
                  `Recebido do telhado: ${formatCurrency(roofPaidAmount)}`,
                  `Saldo do telhado: ${formatCurrency(Number(record.roofBalanceAfter ?? 0))}`,
                ]
              : []),
            `Resultado da Infinity: ${formatCurrency(companyShare)}`,
          ];
          const financialData =
            session.role === "STAFF"
              ? {}
              : {
                  amount: formatCurrency(companyShare),
                  amountValue: companyShare,
                  incomeValue: grossAmount + roofPaidAmount,
                  expenseValue: grossAmount + roofPaidAmount - companyShare,
                  financialBreakdown,
                };

          return {
            id: record.id,
            title: record.billiardPoint.name,
            summary: record.billiardPoint.tableModel ?? "Mesa de bilhar",
            details:
              session.role === "STAFF" ? commonDetails : [...commonDetails, ...financialDetails],
            operatorName,
            badge: record.quantityOfChips >= 1500 ? "Trocar pano" : "OK",
            createdAt: record.createdAt.toISOString(),
            ...financialData,
          };
        });
      }
      case "bx": {
        const records = await prisma.bxTransaction.findMany({
          where: { organizationId: session.organizationId, ...buildDateWhere(range) },
          orderBy: { createdAt: "desc" },
          take,
        });
        const nomePorCriador = await resolveCreatorNames(records.map((r) => r.createdById));
        const debtClientsSeen = new Set<string>();

        return records.map((record) => {
          const amounts = getBxFinancialAmounts(record);
          const operatorName = record.createdById
            ? (nomePorCriador.get(record.createdById) ?? "-")
            : "-";
          const financialBreakdown: ModuleFinancialBreakdownItem[] = [];

          if (amounts.incomeAmount > 0) {
            financialBreakdown.push({
              direction: "INCOME",
              category: "OPERATION_INCOME",
              categoryLabel: "Entrada da operação",
              amount: amounts.incomeAmount,
            });
          }
          if (amounts.operatingExpenseAmount > 0) {
            financialBreakdown.push({
              direction: "EXPENSE",
              category: "OPERATING_EXPENSE",
              categoryLabel: "Outras despesas",
              amount: amounts.operatingExpenseAmount,
            });
          }
          if (amounts.prizeExpenseAmount > 0) {
            financialBreakdown.push({
              direction: "EXPENSE",
              category: "PRIZE",
              categoryLabel: "Prêmio",
              amount: amounts.prizeExpenseAmount,
            });
          }
          if (amounts.discountAmount > 0) {
            financialBreakdown.push({
              direction: "EXPENSE",
              category: "DISCOUNT",
              categoryLabel: "Desconto",
              amount: amounts.discountAmount,
            });
          }
          const debtKey = record.clientName.trim().toLocaleLowerCase("pt-BR");
          const isLatestClientRecord = !debtClientsSeen.has(debtKey);
          debtClientsSeen.add(debtKey);
          const generatedDebtAmount = record.receiptStatus === "NOT_RECEIVED"
            ? Number(record.generatedDebtAmount ?? 0)
            : 0;
          const currentDebtAmount = isLatestClientRecord
            ? Math.max(Number(record.customerDebt ?? 0) - amounts.discountAmount, 0) +
              generatedDebtAmount
            : 0;
          if (currentDebtAmount > 0) {
            financialBreakdown.push({
              direction: "INCOME",
              category: "DEBT_RECEIVABLE",
              categoryLabel: "Saldo devedor a receber",
              amount: currentDebtAmount,
              status: "PENDING",
            });
          }

          return {
            id: record.id,
            title: record.clientName,
            summary: `Funcionário: ${operatorName}`,
            details: [
              `Funcionário responsável: ${record.agentName ?? record.receiverName ?? "-"}`,
              `Status: ${rotuloDeStatus(record.receiptStatus, RECEIPT_STATUS_LABEL)}`,
              `Entrada: ${formatCurrency(amounts.incomeAmount)}`,
              `Despesas: ${formatCurrency(amounts.operatingExpenseAmount)}`,
              ...(amounts.prizeExpenseAmount > 0
                ? [`Prêmio da máquina: ${formatCurrency(amounts.prizeExpenseAmount)}`]
                : []),
              ...(currentDebtAmount > 0
                ? [`Saldo devedor atual: ${formatCurrency(currentDebtAmount)}`]
                : []),
              `Pagamento: ${record.paymentMethod ? rotuloDeStatus(record.paymentMethod, PAYMENT_METHOD_LABEL) : "Não informado"}`,
            ],
            amount: formatCurrency(amounts.netAmount),
            amountValue: amounts.netAmount,
            incomeValue: amounts.incomeAmount,
            expenseValue: amounts.expenseAmount + amounts.discountAmount,
            operatorName,
            paymentMethod: record.paymentMethod,
            financialBreakdown,
            badge: rotuloDeStatus(record.receiptStatus, RECEIPT_STATUS_LABEL),
            createdAt: record.createdAt.toISOString(),
          };
        });
      }
      case "h-caca-niquel": {
        const records = await prisma.slotCollection.findMany({
          where: {
            organizationId: session.organizationId,
            ...buildDateWhere(range, "occurredAt"),
          },
          orderBy: [{ occurredAt: "desc" }, { createdAt: "desc" }],
          take,
          include: { slotMachine: true },
        });
        const creatorNames = await resolveCreatorNames(records.map((record) => record.createdById));
        return records.map((record) =>
          mapSlotCollectionRecord(
            session,
            record,
            record.createdById ? (creatorNames.get(record.createdById) ?? "-") : "-",
          ),
        );
      }
      case "credito-financeiro": {
        const records = await prisma.machineContract.findMany({
          where: { organizationId: session.organizationId, ...buildDateWhere(range) },
          orderBy: { createdAt: "desc" },
          take,
        });
        const contractIds = records.map((record) => record.id);
        const receivables = contractIds.length
          ? await prisma.financialEntry.findMany({
              where: {
                organizationId: session.organizationId,
                module: "MACHINE",
                sourceEntityType: "MACHINE_CONTRACT",
                sourceEntityId: { in: contractIds },
                direction: "INCOME",
              },
            })
          : [];
        const receivableByContract = new Map(
          receivables.map((entry) => [entry.sourceEntityId, entry]),
        );

        return records.map((record) => {
          const receivable = receivableByContract.get(record.id);
          const principal = Number(record.amount);
          const totalAmount = Number(receivable?.totalAmount ?? principal);
          const paidAmount = Number(receivable?.paidAmount ?? 0);
          const remainingAmount = Number(receivable?.remainingAmount ?? totalAmount);
          const overdue = receivable
            ? isCreditOverdue({
                dueDate: receivable.dueDate,
                remainingAmount,
                status: receivable.status,
              })
            : false;
          const signed = Boolean(record.signatureLink || record.signatureFileId);

          return {
            id: record.id,
            title: record.clientName,
            summary: `Contrato ${record.clientCode}`,
            details: [
              `Ano: ${record.year}`,
              `Juros: ${record.monthlyInterest ?? 0}%`,
              ...(receivable
                ? [
                    `Parcelas: ${receivable.installmentsCount}`,
                    `Vencimento: ${receivable.dueDate ? formatShortDate(receivable.dueDate) : "Nao informado"}`,
                    `Total a receber: ${formatCurrency(totalAmount)}`,
                    `Recebido: ${formatCurrency(paidAmount)}`,
                    `Saldo devedor: ${formatCurrency(remainingAmount)}`,
                  ]
                : []),
              `Garantia: ${record.guaranteeEnabled ? "Sim" : "Nao"}`,
              `Assinatura: ${signed ? "Sim" : "Pendente"}`,
              `Despesa: ${formatCurrency(Number(record.expenseAmount ?? 0))}`,
              `Pagamento: ${record.paymentMethod ? rotuloDeStatus(record.paymentMethod, PAYMENT_METHOD_LABEL) : "Não informado"}`,
            ],
            amount: formatCurrency(remainingAmount),
            amountValue: remainingAmount,
            incomeValue: receivable ? paidAmount : principal,
            expenseValue: Number(record.expenseAmount ?? 0),
            paymentMethod: record.paymentMethod,
            badge: overdue ? "Vencido" : rotuloDeStatus(record.status, CONTRACT_STATUS_LABEL),
            createdAt: record.createdAt.toISOString(),
          };
        });
      }
      case "mercado-autonomo": {
        const records = await prisma.condominiumMarketEntry.findMany({
          where: { organizationId: session.organizationId, ...buildDateWhere(range) },
          orderBy: { createdAt: "desc" },
          take,
        });

        return records.map((record) => {
          const netAmount =
            record.direction === "EXPENSE"
              ? -(Number(record.amount) + Number(record.expenseAmount ?? 0))
              : Number(record.amount) - Number(record.expenseAmount ?? 0);

          return {
            id: record.id,
            title: record.description,
            summary: `Movimento ${record.direction}`,
            details: [
              `Data: ${formatShortDate(record.movementDate)}`,
              `Despesa: ${formatCurrency(Number(record.expenseAmount ?? 0))}`,
              `Saldo: ${formatCurrency(netAmount)}`,
              `Pagamento: ${record.paymentMethod ? rotuloDeStatus(record.paymentMethod, PAYMENT_METHOD_LABEL) : "Não informado"}`,
            ],
            amount: formatCurrency(netAmount),
            amountValue: netAmount,
            incomeValue: record.direction === "EXPENSE" ? 0 : Number(record.amount),
            expenseValue:
              record.direction === "EXPENSE"
                ? Number(record.amount) + Number(record.expenseAmount ?? 0)
                : Number(record.expenseAmount ?? 0),
            badge: rotuloDeStatus(record.direction, DIRECTION_LABEL),
            createdAt: record.createdAt.toISOString(),
          };
        });
      }
      case "marketing": {
        // O relatorio geral (resumo por modulo / semanal) somava o valor do
        // CONTRATO como se fosse dinheiro que entrou -- o mesmo defeito ja
        // corrigido no relatorio de cada cliente (ver marketing-crm-view),
        // so que nunca chegou ate aqui. Contrato assinado nao e um evento de
        // caixa; os Lancamentos (FinancialEntry) sao. Alem disso, despesas
        // da agencia (sem cliente vinculado, criadas em Contas) nao tinham
        // NENHUMA linha aqui -- ficavam invisiveis em qualquer relatorio.
        //
        // Agora cada contrato entra so como evento de cadastro (0 no
        // financeiro) e cada Lancamento real entra como sua propria linha,
        // filtrada pela data em que o dinheiro de fato se moveu (issueDate),
        // nao pela data de assinatura do contrato.
        const [contracts, entries] = await Promise.all([
          prisma.marketingContract.findMany({
            where: { organizationId: session.organizationId, ...buildDateWhere(range) },
            orderBy: { createdAt: "desc" },
            take,
          }),
          prisma.financialEntry.findMany({
            where: {
              organizationId: session.organizationId,
              module: "MARKETING",
              ...buildDateWhere(range, "issueDate"),
            },
            orderBy: { issueDate: "desc" },
            take,
          }),
        ]);

        const idsReferenciados = [
          ...new Set(entries.map((e) => e.sourceEntityId).filter((id): id is string => Boolean(id))),
        ];
        const contratosReferenciados = idsReferenciados.length
          ? await prisma.marketingContract.findMany({
              where: { id: { in: idsReferenciados } },
              select: { id: true, name: true },
            })
          : [];
        const nomePorId = new Map(contratosReferenciados.map((c) => [c.id, c.name]));

        const linhasContrato: ModuleRecordItem[] = contracts.map((record) => {
          const signed = Boolean(record.signatureLink || record.signatureFileId);
          return {
            id: record.id,
            title: record.name,
            summary: record.serviceType,
            details: [
              `Tipo: ${rotuloDeStatus(record.personType, PERSON_TYPE_LABEL)}`,
              `Data: ${formatShortDate(record.contractDate)}`,
              `Assinatura: ${signed ? "Sim" : "Pendente"}`,
              `Status: ${rotuloDeStatus(record.status, CONTRACT_STATUS_LABEL)}`,
              `Valor do contrato: ${formatCurrency(Number(record.contractValue))}`,
              `Despesa do contrato: ${formatCurrency(Number(record.expenseAmount ?? 0))}`,
              `Pagamento: ${record.paymentMethod ? rotuloDeStatus(record.paymentMethod, PAYMENT_METHOD_LABEL) : "Não informado"}`,
            ],
            // Cadastro, nao movimento de dinheiro -- quem soma o financeiro
            // sao os Lancamentos, abaixo.
            amountValue: 0,
            incomeValue: 0,
            expenseValue: 0,
            badge: rotuloDeStatus(record.status, CONTRACT_STATUS_LABEL),
            createdAt: record.createdAt.toISOString(),
          };
        });

        const linhasLancamento: ModuleRecordItem[] = entries.map((e) => {
          const valor = Number(e.totalAmount);
          const receita = e.direction !== "EXPENSE";
          const pago = e.status === "PAID";
          // Mesma regra conservadora do relatorio por cliente: receita so
          // conta quando recebida; custo conta assim que lancado.
          const contaNoFinanceiro = receita ? pago : true;
          const cliente = e.sourceEntityId ? (nomePorId.get(e.sourceEntityId) ?? "Cliente removido") : "Despesa da agência";

          return {
            id: e.id,
            title: e.description,
            summary: cliente,
            details: [
              `Data: ${formatShortDate(e.issueDate)}`,
              `Status: ${pago ? "Pago" : "Em aberto"}`,
            ],
            amount: formatCurrency(receita ? valor : -valor),
            amountValue: contaNoFinanceiro ? (receita ? valor : -valor) : 0,
            incomeValue: receita && contaNoFinanceiro ? valor : 0,
            expenseValue: !receita ? valor : 0,
            badge: pago ? "Pago" : "Em aberto",
            createdAt: e.issueDate.toISOString(),
          };
        });

        return [...linhasLancamento, ...linhasContrato].sort(
          (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
        );
      }
      case "plataforma-online": {
        const records = await prisma.brazilBetsEntry.findMany({
          where: { organizationId: session.organizationId, ...buildDateWhere(range) },
          orderBy: { createdAt: "desc" },
          take,
        });

        return records.map((record) => {
          const expenseAmount = Number(record.expenseAmount ?? 0);
          const netAmount =
            record.direction === "EXPENSE"
              ? -(Number(record.amount) + expenseAmount)
              : Number(record.amount) - expenseAmount;

          return {
            id: record.id,
            title: record.description,
            summary: `Movimento ${record.direction}`,
            details: [
              `Data: ${formatShortDate(record.movementDate)}`,
              `Status: ${rotuloDeStatus(record.status, FINANCIAL_STATUS_LABEL)}`,
              `Despesa: ${formatCurrency(expenseAmount)}`,
              `Liquido: ${formatCurrency(netAmount)}`,
              `Pagamento: ${record.paymentMethod ? rotuloDeStatus(record.paymentMethod, PAYMENT_METHOD_LABEL) : "Não informado"}`,
            ],
            amount: formatCurrency(netAmount),
            amountValue: netAmount,
            incomeValue: record.direction === "EXPENSE" ? 0 : Number(record.amount),
            expenseValue: (record.direction === "EXPENSE" ? Number(record.amount) : 0) + expenseAmount,
            badge: rotuloDeStatus(record.status, FINANCIAL_STATUS_LABEL),
            createdAt: record.createdAt.toISOString(),
          };
        });
      }
      case "locacao": {
        const records = await prisma.rentalOrder.findMany({
          where: { organizationId: session.organizationId, ...buildDateWhere(range) },
          orderBy: { createdAt: "desc" },
          take,
        });

        return records.map((record) => ({
          id: record.id,
          title: record.clientName ?? record.localName,
          summary: record.contractNumber ? `Contrato ${record.contractNumber}` : record.localName,
          details: [
            `Data: ${formatShortDate(record.eventDate)}`,
            `Sinal: ${formatCurrency(Number(record.signalAmount ?? 0))}`,
            `Despesa: ${formatCurrency(Number(record.expenseAmount ?? 0))}`,
            `Saldo: ${formatCurrency(Number(record.balanceAmount ?? 0))}`,
            `Pagamento: ${record.paymentMethod ? rotuloDeStatus(record.paymentMethod, PAYMENT_METHOD_LABEL) : "Não informado"}`,
          ],
          amount: formatCurrency(Number(record.balanceAmount ?? record.totalAmount)),
          amountValue: Number(record.balanceAmount ?? record.totalAmount),
          incomeValue: Number(record.totalAmount),
          expenseValue: Number(record.expenseAmount ?? 0),
          badge: rotuloDeStatus(record.paymentStatus, FINANCIAL_STATUS_LABEL),
          createdAt: record.createdAt.toISOString(),
        }));
      }
      case "financas-pessoais": {
        const records = await prisma.personalFinanceRecord.findMany({
          where: { organizationId: session.organizationId, ...buildDateWhere(range) },
          orderBy: { createdAt: "desc" },
          take,
        });

        return records.map((record) => {
          const signedAmount = record.type === "INCOME" ? Number(record.amount) : -Number(record.amount);

          return {
            id: record.id,
            title: record.title,
            summary: record.category,
            details: [
              `Tipo: ${rotuloDeStatus(record.type, PERSONAL_ENTRY_TYPE_LABEL)}`,
              `Data: ${formatShortDate(record.dueDate ?? record.createdAt)}`,
              `Pagamento: ${record.paymentMethod ? rotuloDeStatus(record.paymentMethod, PAYMENT_METHOD_LABEL) : "Não informado"}`,
            ],
            amount: formatCurrency(signedAmount),
            amountValue: signedAmount,
            incomeValue: record.type === "INCOME" ? Number(record.amount) : 0,
            expenseValue: record.type === "INCOME" ? 0 : Number(record.amount),
            badge: rotuloDeStatus(record.type, PERSONAL_ENTRY_TYPE_LABEL),
            createdAt: record.createdAt.toISOString(),
          };
        });
      }
      default:
        return [];
    }
  } catch (error) {
    console.error(`[module-record-service] listModuleRecords (${slug}) falhou:`, error);
    throw new Error("Não foi possível carregar os registros do módulo.");
  }
}

async function applyOperationReviews(
  session: SessionData,
  slug: ModuleSlug,
  records: ModuleRecordItem[],
): Promise<ModuleRecordItem[]> {
  if (records.length === 0) return records;
  const reviews = await prisma.moduleOperationReview.findMany({
    where: {
      organizationId: session.organizationId,
      slug,
      entityId: { in: records.map((record) => record.id) },
    },
  });
  const byEntity = new Map(reviews.map((review) => [review.entityId, review]));

  return records.map((record) => {
    const review = byEntity.get(record.id);
    if (!review) return record;

    if (review.status === "CANCELLED") {
      return {
        ...record,
        amount: formatCurrency(0),
        amountValue: 0,
        incomeValue: 0,
        expenseValue: 0,
        financialBreakdown: [],
        badge: "Estornado",
        details: [...record.details, `Estorno: ${review.reason}`],
        reviewStatus: "CANCELLED" as const,
        reviewReason: review.reason,
      };
    }

    const income = Number(review.correctedIncome ?? record.incomeValue ?? 0);
    const expense = Number(review.correctedExpense ?? record.expenseValue ?? 0);
    const result = Number(review.correctedResult ?? income - expense);
    return {
      ...record,
      amount: formatCurrency(result),
      amountValue: result,
      incomeValue: income,
      expenseValue: expense,
      financialBreakdown: [
        ...(income > 0
          ? [{ direction: "INCOME" as const, category: "CORRECTED_INCOME", categoryLabel: "Entrada corrigida", amount: income }]
          : []),
        ...(expense > 0
          ? [{ direction: "EXPENSE" as const, category: "CORRECTED_EXPENSE", categoryLabel: "Despesa corrigida", amount: expense }]
          : []),
      ],
      badge: "Corrigido",
      details: [...record.details, `Correcao: ${review.reason}`],
      reviewStatus: "CORRECTED" as const,
      reviewReason: review.reason,
    };
  });
}

export async function listModuleRecords(
  session: SessionData,
  slug: ModuleSlug,
  take = 5,
  range?: DateRange,
): Promise<ModuleRecordItem[]> {
  const effectiveRange = session.role === "ADMIN" ? currentBusinessDayRange() : range;
  const records = await applyOperationReviews(
    session,
    slug,
    await listModuleRecordsBase(session, slug, take, effectiveRange),
  );
  return recordsVisibleToSession(session, records);
}

export function moduleRecordVisibleToSession(
  session: SessionData,
  record: ModuleRecordItem,
): ModuleRecordItem {
  if (session.role !== "STAFF") return record;

  return {
    ...record,
    amount: undefined,
    amountValue: undefined,
    incomeValue: undefined,
    expenseValue: undefined,
    financialBreakdown: [],
    details: record.details.filter((detail) => !detail.includes("R$")),
  };
}

function recordsVisibleToSession(session: SessionData, records: ModuleRecordItem[]) {
  return records.map((record) => moduleRecordVisibleToSession(session, record));
}

export type ModuleClientItem = {
  id: string;
  name: string;
  subtitle?: string;
  tags: string[];
  badge?: string;
  phone?: string;
  /** So o Bilhar usa rota hoje; os demais modulos deixam indefinido. */
  routeNumber?: number | null;
};

function dedupeByKey<T>(items: T[], keyFn: (item: T) => string): T[] {
  const seen = new Set<string>();
  const result: T[] = [];

  for (const item of items) {
    const key = keyFn(item);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    result.push(item);
  }

  return result;
}

export async function listModuleClients(
  session: SessionData,
  slug: ModuleSlug,
  take = 30,
): Promise<ModuleClientItem[]> {
  try {
    switch (slug) {
      case "bilhar-pebolim": {
        const points = await prisma.billiardPoint.findMany({
          where: { organizationId: session.organizationId },
          orderBy: { updatedAt: "desc" },
          take,
        });

        return points.map((point) => ({
          id: point.id,
          name: point.clientName
            ? `${point.name} · ${point.clientName}`
            : point.name,
          subtitle: point.tableModel ?? "Mesa não informada",
          tags: [point.phone, point.cpf, point.cnpj, point.city].filter(Boolean) as string[],
          badge: `${formatCurrency(Number(point.chipValue ?? 0))}/ficha`,
          phone: point.phone ?? undefined,
          routeNumber: point.routeNumber,
        }));
      }
      case "bx": {
        const clients = await prisma.bxClient.findMany({
          where: { organizationId: session.organizationId },
          orderBy: { updatedAt: "desc" },
          take,
        });

        return clients.map((client) => ({
          id: client.id,
          name: client.clientName,
          subtitle: client.city || "Cliente BX",
          tags: [client.phone, client.cpf].filter(Boolean) as string[],
          badge: client.exceptionClient ? "Exceção" : "Ativo",
          phone: client.phone ?? undefined,
        }));
      }
      case "carreta-kids": {
        const clients = await prisma.carretaKidsClient.findMany({
          where: { organizationId: session.organizationId },
          orderBy: { updatedAt: "desc" },
          take,
        });

        return clients.map((client) => ({
          id: client.id,
          name: client.sheetName,
          subtitle: client.locationName,
          tags: [client.phone].filter(Boolean) as string[],
          badge: "Ativo",
          phone: client.phone ?? undefined,
        }));
      }
      case "maquinas-de-pelucia": {
        const machines = await prisma.plushMachine.findMany({
          where: { organizationId: session.organizationId },
          orderBy: { updatedAt: "desc" },
          take,
        });

        return machines.map((machine) => ({
          id: machine.id,
          name: machine.clientName || machine.name,
          subtitle: `${machine.name} - Maquina ${machine.machineNumber}`,
          tags: [machine.phone, machine.cpf, machine.code, machine.payBlue, machine.macAddress].filter(Boolean) as string[],
          badge: machine.active ? "Ativa" : "Inativa",
        }));
      }
      case "h-caca-niquel": {
        const machines = await prisma.slotMachine.findMany({
          where: { organizationId: session.organizationId },
          orderBy: [{ clientName: "asc" }, { clientMachineNumber: "asc" }],
          take: Math.max(take * 20, 500),
        });
        const grouped = new Map<string, typeof machines>();
        for (const machine of machines) {
          const key = machine.clientName?.trim() || machine.id;
          grouped.set(key, [...(grouped.get(key) ?? []), machine]);
        }

        return [...grouped.values()].slice(0, take).map((clientMachines) => {
          const first = clientMachines[0]!;
          const activeCount = clientMachines.filter((machine) => machine.active).length;
          return {
            id: first.id,
            name: first.clientName || `Máquina ${first.clientMachineNumber}`,
            subtitle: `${clientMachines.length} máquina${clientMachines.length === 1 ? "" : "s"} · ${activeCount} ativa${activeCount === 1 ? "" : "s"}`,
            tags: [first.phone, first.cpf].filter(Boolean) as string[],
            badge: activeCount > 0 ? "Ativo" : "Inativo",
            phone: first.phone ?? undefined,
          };
        });
      }
      case "credito-financeiro": {
        const records = await prisma.machineContract.findMany({
          where: { organizationId: session.organizationId },
          orderBy: { createdAt: "desc" },
          take: take * 5,
        });

        return dedupeByKey(records, (r) => r.clientCode)
          .slice(0, take)
          .map((record) => ({
            id: record.id,
            name: record.clientName,
            subtitle: `Codigo ${record.clientCode}`,
            tags: [rotuloDeStatus(record.status, CONTRACT_STATUS_LABEL)],
            badge: session.role === "STAFF" ? undefined : formatCurrency(Number(record.amount)),
          }));
      }
      case "marketing": {
        const records = await prisma.marketingContract.findMany({
          where: { organizationId: session.organizationId },
          orderBy: { createdAt: "desc" },
          take: take * 5,
        });

        return dedupeByKey(records, (r) => `${r.name}-${r.cpf ?? r.cnpj ?? ""}`)
          .slice(0, take)
          .map((record) => ({
            id: record.id,
            name: record.name,
            subtitle: record.serviceType,
            tags: [record.cpf, record.cnpj, record.phone].filter(Boolean) as string[],
            badge: rotuloDeStatus(record.status, CONTRACT_STATUS_LABEL),
          }));
      }
      case "locacao": {
        const clients = await prisma.rentalClient.findMany({
          where: { organizationId: session.organizationId },
          orderBy: { updatedAt: "desc" },
          take,
        });

        return clients.map((client) => ({
          id: client.id,
          name: client.clientName,
          subtitle: client.localName || "Cliente de locação",
          tags: [client.phone, client.document].filter(Boolean) as string[],
          badge: "Ativo",
          phone: client.phone ?? undefined,
        }));
      }
      default:
        return [];
    }
  } catch (error) {
    console.error(`[module-record-service] listModuleClients (${slug}) falhou:`, error);
    throw new Error("Não foi possível carregar os clientes do módulo.");
  }
}

async function listModuleClientRecordsBase(
  session: SessionData,
  slug: ModuleSlug,
  clientId: string,
  clientName: string,
): Promise<ModuleRecordItem[]> {
  const org = session.organizationId;

  switch (slug) {
    case "maquinas-de-pelucia": {
      const records = await prisma.plushCollection.findMany({
        where: { organizationId: org, plushMachineId: clientId },
        orderBy: { createdAt: "desc" },
        take: 30,
        include: { plushMachine: true },
      });
      return records.map((record) => ({
        id: record.id,
        title: record.plushMachine.name,
        summary: `Maquina ${record.plushMachine.machineNumber}`,
        details: [
          `Cliente: ${record.plushMachine.clientName ?? "-"}`,
          `Fichas: ${record.plushCountOut}`,
          `Comissao: ${record.commissionPercentage}%`,
          `Pagamento: ${rotuloDeStatus(record.paymentMethod, PAYMENT_METHOD_LABEL)}`,
          `Dinheiro retirado: ${formatCurrency(Number(record.cashInMachineAmount ?? 0))}`,
          `Compensacao: ${record.compensationStatus === "WORTH_IT" ? "Compensa" : "Não compensa"}`,
        ],
        amount: formatCurrency(Number(record.companyAmount)),
        amountValue: Number(record.companyAmount),
        incomeValue: Number(record.grossAmount),
        expenseValue: Number(record.grossAmount) - Number(record.companyAmount),
        paymentMethod: record.paymentMethod,
        attachments: [
          ...(record.coinPhotoId ? [{ id: record.coinPhotoId, label: "Foto das moedas" }] : []),
          ...(record.giftPhotoId ? [{ id: record.giftPhotoId, label: "Foto dos brindes" }] : []),
          ...(record.pixProofId ? [{ id: record.pixProofId, label: "Comprovante do PIX" }] : []),
        ],
        badge: record.compensationStatus === "WORTH_IT" ? "Compensa" : "Não compensa",
        createdAt: record.createdAt.toISOString(),
      }));
    }

    case "h-caca-niquel": {
      const records = await prisma.slotCollection.findMany({
        where: {
          organizationId: org,
          slotMachine: clientName
            ? { clientName }
            : { id: clientId },
        },
        orderBy: [{ occurredAt: "desc" }, { createdAt: "desc" }],
        take: 100,
        include: { slotMachine: true },
      });
      const creatorNames = await resolveCreatorNames(records.map((record) => record.createdById));
      return records.map((record) =>
        mapSlotCollectionRecord(
          session,
          record,
          record.createdById ? (creatorNames.get(record.createdById) ?? "-") : "-",
        ),
      );
    }

    case "bx": {
      const records = await prisma.bxTransaction.findMany({
        where: { organizationId: org, clientName },
        orderBy: { createdAt: "desc" },
        take: 30,
      });
      const nomePorCriadorBxCliente = await resolveCreatorNames(records.map((r) => r.createdById));
      return records.map((record) => {
        const amounts = getBxFinancialAmounts(record);
        return {
          id: record.id,
          title: record.clientName,
          summary: `Funcionário: ${record.createdById ? (nomePorCriadorBxCliente.get(record.createdById) ?? "-") : "-"}`,
          details: [
            `Funcionário responsável: ${record.agentName ?? record.receiverName ?? "-"}`,
            `Status: ${rotuloDeStatus(record.receiptStatus, RECEIPT_STATUS_LABEL)}`,
            `Entrada: ${formatCurrency(amounts.incomeAmount)}`,
            `Despesas: ${formatCurrency(amounts.operatingExpenseAmount)}`,
            ...(amounts.prizeExpenseAmount > 0
              ? [`Prêmio da máquina: ${formatCurrency(amounts.prizeExpenseAmount)}`]
              : []),
            `Pagamento: ${record.paymentMethod ? rotuloDeStatus(record.paymentMethod, PAYMENT_METHOD_LABEL) : "Não informado"}`,
          ],
          amount: formatCurrency(amounts.netAmount),
          amountValue: amounts.netAmount,
          incomeValue: amounts.incomeAmount,
          expenseValue: amounts.expenseAmount,
          badge: rotuloDeStatus(record.receiptStatus, RECEIPT_STATUS_LABEL),
          createdAt: record.createdAt.toISOString(),
        };
      });
    }

    case "carreta-kids": {
      const records = await prisma.carretaKidsRecord.findMany({
        where: { organizationId: org, sheetName: clientName },
        orderBy: { createdAt: "desc" },
        take: 30,
      });
      return records.map((record) => ({
        id: record.id,
        title: record.locationName,
        summary: `Ficha ${record.sheetName}`,
        details: [
          `Data: ${formatShortDate(record.serviceDate)}`,
          `Pagamento: ${record.paymentMethod ? rotuloDeStatus(record.paymentMethod, PAYMENT_METHOD_LABEL) : "Não informado"}`,
          ...(record.entryTime ? [`Entrada: ${record.entryTime}`] : []),
          ...(record.exitTime ? [`Saida: ${record.exitTime}`] : []),
          `Despesa: ${formatCurrency(Number(record.expenseAmount ?? 0))}`,
        ],
        amount: formatCurrency(Number(record.totalAmount)),
        amountValue: Number(record.totalAmount),
        incomeValue: Number(record.tablePrice ?? 0),
        expenseValue: Number(record.expenseAmount ?? 0),
        badge: `${record.minutesCharged} min`,
        createdAt: record.createdAt.toISOString(),
      }));
    }

    case "locacao": {
      const records = await prisma.rentalOrder.findMany({
        where: { organizationId: org, clientName },
        orderBy: { createdAt: "desc" },
        take: 30,
      });
      return records.map((record) => ({
        id: record.id,
        title: record.clientName ?? record.localName,
        summary: record.contractNumber ? `Contrato ${record.contractNumber}` : record.localName,
        details: [
          `Data: ${formatShortDate(record.eventDate)}`,
          `Sinal: ${formatCurrency(Number(record.signalAmount ?? 0))}`,
          `Despesa: ${formatCurrency(Number(record.expenseAmount ?? 0))}`,
          `Saldo: ${formatCurrency(Number(record.balanceAmount ?? 0))}`,
          `Pagamento: ${record.paymentMethod ? rotuloDeStatus(record.paymentMethod, PAYMENT_METHOD_LABEL) : "Não informado"}`,
        ],
        amount: formatCurrency(Number(record.balanceAmount ?? record.totalAmount)),
        amountValue: Number(record.balanceAmount ?? record.totalAmount),
        incomeValue: Number(record.totalAmount),
        expenseValue: Number(record.expenseAmount ?? 0),
        badge: rotuloDeStatus(record.paymentStatus, FINANCIAL_STATUS_LABEL),
        createdAt: record.createdAt.toISOString(),
      }));
    }

    case "marketing": {
      const records = await prisma.marketingContract.findMany({
        where: { organizationId: org, name: clientName },
        orderBy: { createdAt: "desc" },
        take: 30,
      });
      return records.map((record) => {
        const signed = Boolean(record.signatureLink || record.signatureFileId);
        const grossAmount = Number(record.contractValue);
        const netAmount = grossAmount - Number(record.expenseAmount ?? 0);
        return {
          id: record.id,
          title: record.name,
          summary: record.serviceType,
          details: [
            `Tipo: ${rotuloDeStatus(record.personType, PERSON_TYPE_LABEL)}`,
            `Data: ${formatShortDate(record.contractDate)}`,
            `Assinatura: ${signed ? "Sim" : "Pendente"}`,
            `Status: ${rotuloDeStatus(record.status, CONTRACT_STATUS_LABEL)}`,
            `Despesa: ${formatCurrency(Number(record.expenseAmount ?? 0))}`,
            `Pagamento: ${record.paymentMethod ? rotuloDeStatus(record.paymentMethod, PAYMENT_METHOD_LABEL) : "Não informado"}`,
          ],
          amount: formatCurrency(netAmount),
          amountValue: netAmount,
          incomeValue: grossAmount,
          expenseValue: Number(record.expenseAmount ?? 0),
          badge: rotuloDeStatus(record.status, CONTRACT_STATUS_LABEL),
          createdAt: record.createdAt.toISOString(),
        };
      });
    }

    case "credito-financeiro": {
      const records = await prisma.machineContract.findMany({
        where: { organizationId: org, clientName },
        orderBy: { createdAt: "desc" },
        take: 30,
      });
      return records.map((record) => {
        const netAmount = Number(record.amount) - Number(record.expenseAmount ?? 0);
        const signed = Boolean(record.signatureLink || record.signatureFileId);
        return {
          id: record.id,
          title: record.clientName,
          summary: `Contrato ${record.clientCode}`,
          details: [
            `Ano: ${record.year}`,
            `Juros: ${record.monthlyInterest ?? 0}%`,
            `Garantia: ${record.guaranteeEnabled ? "Sim" : "Nao"}`,
            `Assinatura: ${signed ? "Sim" : "Pendente"}`,
            `Despesa: ${formatCurrency(Number(record.expenseAmount ?? 0))}`,
            `Pagamento: ${record.paymentMethod ? rotuloDeStatus(record.paymentMethod, PAYMENT_METHOD_LABEL) : "Não informado"}`,
          ],
          amount: formatCurrency(netAmount),
          amountValue: netAmount,
          incomeValue: Number(record.amount),
          expenseValue: Number(record.expenseAmount ?? 0),
          badge: rotuloDeStatus(record.status, CONTRACT_STATUS_LABEL),
          createdAt: record.createdAt.toISOString(),
        };
      });
    }

    default:
      return [];
  }
}

export async function listModuleClientRecords(
  session: SessionData,
  slug: ModuleSlug,
  clientId: string,
  clientName: string,
): Promise<ModuleRecordItem[]> {
  const records = await applyOperationReviews(
    session,
    slug,
    await listModuleClientRecordsBase(session, slug, clientId, clientName),
  );
  return recordsVisibleToSession(session, records);
}

export async function listModuleVisitTargets(
  session: SessionData,
  slug: ModuleSlug,
): Promise<ClientListItem[]> {
  if (slug === "h-caca-niquel") {
    // A visita fecha TODAS as maquinas do cliente de uma vez (ver
    // SlotVisitForm), entao o seletor tem que listar um item por CLIENTE,
    // nao um por maquina -- senao "Bar do Chico" aparece repetido 5x na
    // lista e escolher qualquer uma delas parecia abrir so aquela maquina.
    const machines = await prisma.slotMachine.findMany({
      where: { organizationId: session.organizationId },
      orderBy: [{ clientName: "asc" }, { clientMachineNumber: "asc" }],
      take: 500,
    });
    const porCliente = new Map<string, typeof machines>();
    for (const m of machines) {
      const chave = m.clientName || m.id;
      porCliente.set(chave, [...(porCliente.get(chave) ?? []), m]);
    }
    return [...porCliente.values()].map((clientMachines) => {
      const m = clientMachines.find((machine) => machine.active) ?? clientMachines[0]!;
      const hasActiveMachine = clientMachines.some((machine) => machine.active);
      return {
      id: m.id,
      code: m.id.slice(0, 8),
      name: m.clientName || `Máquina ${m.clientMachineNumber}`,
      phone: m.phone ?? "",
      city: "",
      status: hasActiveMachine ? ("ativo" as const) : ("inativo" as const),
      balance: 0,
      updatedAt: new Date().toISOString(),
      routeNumber: undefined,
    };
    });
  }

  const items = await listModuleClients(session, slug, 200);

  return items.map((item) => ({
    id: item.id,
    code: item.id.slice(0, 8),
    name: item.name,
    phone: item.phone ?? "",
    city: item.subtitle ?? "",
    status: item.badge === "Inativa" ? ("inativo" as const) : ("ativo" as const),
    balance: 0,
    updatedAt: new Date().toISOString(),
    routeNumber: item.routeNumber,
  }));
}

export type ClientPrefillData =
  | { kind: "plush-machine"; clientName: string; phone: string; cpf: string; code: string; name: string; machineNumber: string; payBlue: string; macAddress: string; noteNumber: string; noteiroFixed: string; coinPhotoRule: boolean; giftPhotoRule: boolean; active: boolean }
  | { kind: "slot-machine"; clientName: string; phone: string; cpf: string; cep: string; street: string; neighborhood: string; city: string; state: string; clientMachineNumber: number; customerDebt: number; ppValue: number; initialAmount: number; initialAmountMode: string; optionalGreedAmount: number; active: boolean; previousIncome: number; previousExpense: number }
  | { kind: "bx-transaction"; clientName: string; phone: string; cpf: string; cep: string; street: string; neighborhood: string; city: string; state: string; exceptionClient: boolean; debt: number }
  | { kind: "carreta-kids-record"; localName: string; sheetName: string; phone: string }
  | { kind: "rental-order"; clientName: string; phone: string; localName: string; document: string };

export async function getClientPrefillData(
  session: SessionData,
  slug: ModuleSlug,
  id: string,
): Promise<ClientPrefillData | null> {
  const org = session.organizationId;

  switch (slug) {
    case "maquinas-de-pelucia": {
      const m = await prisma.plushMachine.findFirst({ where: { id, organizationId: org } });
      if (!m) return null;
      return { kind: "plush-machine", clientName: m.clientName ?? "", phone: m.phone ?? "", cpf: m.cpf ?? "", code: m.code, name: m.name, machineNumber: m.machineNumber, payBlue: m.payBlue ?? "", macAddress: m.macAddress ?? "", noteNumber: m.noteNumber ?? "", noteiroFixed: m.noteiroFixed ?? "01", coinPhotoRule: m.coinPhotoRule, giftPhotoRule: m.giftPhotoRule, active: m.active };
    }
    case "h-caca-niquel": {
      const m = await prisma.slotMachine.findFirst({ where: { id, organizationId: org } });
      if (!m) return null;
      // Entrada/saida anterior vem sozinha do ultimo fechamento dessa
      // maquina -- o "atual" de ontem e o "anterior" de hoje, funcionario
      // nao precisa lembrar/digitar de novo.
      const ultimaColeta = await prisma.slotCollection.findFirst({
        where: { slotMachineId: m.id },
        orderBy: [{ occurredAt: "desc" }, { createdAt: "desc" }],
        select: { currentIncome: true, currentExpense: true },
      });
      return { kind: "slot-machine", clientName: m.clientName ?? "", phone: m.phone ?? "", cpf: m.cpf ?? "", cep: m.cep ?? "", street: m.street ?? "", neighborhood: m.neighborhood ?? "", city: m.city ?? "", state: m.state ?? "", clientMachineNumber: m.clientMachineNumber, customerDebt: Number(m.customerDebt ?? 0), ppValue: Number(m.ppValue ?? 0), initialAmount: Number(m.initialAmount ?? 0), initialAmountMode: m.initialAmountMode, optionalGreedAmount: Number(m.optionalGreedAmount ?? 0), active: m.active, previousIncome: Number(ultimaColeta?.currentIncome ?? 0), previousExpense: Number(ultimaColeta?.currentExpense ?? 0) };
    }
    case "bx": {
      const r = await prisma.bxClient.findFirst({ where: { id, organizationId: org } });
      if (!r) return null;
      const debt = await resolveBxClientDebt(org, r.clientName);
      return { kind: "bx-transaction", clientName: r.clientName, phone: r.phone ?? "", cpf: r.cpf ?? "", cep: r.cep ?? "", street: r.street ?? "", neighborhood: r.neighborhood ?? "", city: r.city ?? "", state: r.state ?? "", exceptionClient: r.exceptionClient, debt };
    }
    case "carreta-kids": {
      const r = await prisma.carretaKidsClient.findFirst({ where: { id, organizationId: org } });
      if (!r) return null;
      return { kind: "carreta-kids-record", localName: r.locationName, sheetName: r.sheetName, phone: r.phone ?? "" };
    }
    case "locacao": {
      const r = await prisma.rentalClient.findFirst({ where: { id, organizationId: org } });
      if (!r) return null;
      return { kind: "rental-order", clientName: r.clientName, phone: r.phone ?? "", localName: r.localName ?? "", document: r.document ?? "" };
    }
    default:
      return null;
  }
}
