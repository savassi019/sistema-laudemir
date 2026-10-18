import { prisma } from "../src/lib/prisma";

async function main() {
  const runId = process.argv[2];
  if (!runId || !/^[a-z0-9-]{4,40}$/.test(runId)) throw new Error("Uso: tsx scripts/prepare-dashboard-smoke.ts <run-id>");
  const url = new URL(process.env.DATABASE_URL ?? "");
  if (!["localhost", "127.0.0.1"].includes(url.hostname) || !/^\/infinity_dashboard_[a-zA-Z0-9_]+$/.test(url.pathname)) throw new Error("Fixture permitida apenas em banco local descartável infinity_dashboard_*.");
  const org = await prisma.organization.findUniqueOrThrow({ where: { slug: `smoke-${runId}` } });
  const past = new Date(); past.setMonth(past.getMonth() - 1); past.setDate(7); past.setHours(12, 0, 0, 0);
  const future = new Date(Date.now() + 2 * 86_400_000);
  await prisma.marketingContract.create({ data: {
    id: "dashboard-marketing-contract", organizationId: org.id, name: "Cliente do teste de alertas", personType: "INDIVIDUAL", serviceType: "Marketing", contractValue: 100, contractDate: past,
    contents: { create: [
      { id: "dashboard-overdue-content", organizationId: org.id, title: "Conteúdo atrasado de teste", contentDate: past },
      { id: "dashboard-upcoming-content", organizationId: org.id, title: "Conteúdo programado de teste", contentDate: future },
    ] },
  } });
  await prisma.financialEntry.createMany({ data: [
    { id: "dashboard-overdue-entry", organizationId: org.id, module: "BILLIARD", kind: "RECEIVABLE", direction: "INCOME", status: "OVERDUE", description: "Cobrança vencida de teste", totalAmount: 250, remainingAmount: 250, dueDate: past, paymentMethod: "CASH" },
    { id: "dashboard-upcoming-entry", organizationId: org.id, module: "PLUSH", kind: "RECEIVABLE", direction: "INCOME", status: "PENDING", description: "Cobrança futura de teste", totalAmount: 100, remainingAmount: 100, dueDate: future, paymentMethod: "PIX" },
  ] });
  console.log(JSON.stringify({ organizationId: org.id, fixture: runId }));
}
main().then(async () => { await prisma.$disconnect(); process.exit(0); }).catch(async (error) => { console.error(error); await prisma.$disconnect(); process.exit(1); });
