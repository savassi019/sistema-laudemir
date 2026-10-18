import { expect, test } from "@playwright/test";
import { loginByApi } from "./helpers/auth";

const runId = process.env.E2E_SMOKE_RUN_ID;
const password = process.env.E2E_SMOKE_PASSWORD;

// Local only: prepare-role-smoke create <run-id>, then prepare-dashboard-smoke <run-id>.
// Enable with E2E_DASHBOARD_FIXTURE=1 against that isolated database's server.

test.describe("visão geral organizada", () => {
  test.skip(process.env.E2E_DASHBOARD_FIXTURE !== "1" || !runId || !password, "Use a fixture local de dashboard.");

  test.beforeEach(async ({ page }) => {
    await loginByApi(page, `${runId}-owner`, password!);
    await page.goto("/dashboard");
    await expect(page.getByRole("button", { name: "Sincronização: Tudo sincronizado" })).toBeVisible();
  });

  test("grupos recolhidos abrem o conteúdo e a data corretos", async ({ page }) => {
    const region = page.getByRole("region", { name: "Pendências por módulo" });
    await expect(region.locator("details[open]")).toHaveCount(0);
    await region.locator("summary").filter({ hasText: "Marketing" }).click();
    const alert = region.getByRole("link").filter({ hasText: "Conteúdo atrasado de teste" });
    await expect(alert).toContainText("Atenção");
    await alert.click();
    await expect(page).toHaveURL(/content=dashboard-overdue-content/);
    await expect(page.locator('[id="marketing-content-dashboard-overdue-content"]')).toBeVisible();
    await expect(page.locator('[id="marketing-content-dashboard-overdue-content"]')).toContainText("Conteúdo atrasado de teste");
  });

  test("cobrança abre o registro financeiro e permite voltar à lista", async ({ page }) => {
    const region = page.getByRole("region", { name: "Pendências por módulo" });
    await region.locator("summary").filter({ hasText: "Bilhar" }).click();
    const alert = region.getByRole("link").filter({ hasText: "Cobrança vencida de teste" });
    await expect(alert).toContainText("Urgente");
    await alert.click();
    await expect(page).toHaveURL(/entry=dashboard-overdue-entry/);
    await expect(page.getByText("Lançamento selecionado pelo alerta")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Cobrança vencida de teste" }).filter({ visible: true })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Cobrança futura de teste" })).toHaveCount(0);
    await page.getByRole("button", { name: "Ver todos os lançamentos" }).click();
    await expect(page.getByRole("heading", { name: "Cobrança futura de teste" }).filter({ visible: true })).toBeVisible();
  });

  test("sincronização informa offline, respeita o usuário e mostra a fila", async ({ page, context }) => {
    await context.setOffline(true);
    await expect(page.getByRole("button", { name: "Sincronização: Offline" })).toBeVisible();
    await page.evaluate(async () => {
      const scope = localStorage.getItem("infinity-offline-active-scope-v1");
      if (!scope) throw new Error("Escopo offline ausente");
      await new Promise<void>((resolve, reject) => {
        const request = indexedDB.open("infinity-offline-operations-v2", 1);
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const database = request.result;
          const transaction = database.transaction("submissions", "readwrite");
          const store = transaction.objectStore("submissions");
          for (const [id, ownerScope] of [["dashboard-local-pending", scope], ["dashboard-other-owner", "other-owner"]]) {
            store.put({ id, ownerScope, endpoint: "/api/modules/bx/records", payload: {}, requestKey: id, label: "Operação de teste do indicador", createdAt: new Date().toISOString(), attempts: 0, status: "pending", nextAttemptAt: new Date(Date.now() + 86_400_000).toISOString() });
          }
          transaction.oncomplete = () => { database.close(); resolve(); };
          transaction.onerror = () => reject(transaction.error);
        };
      });
      window.dispatchEvent(new Event("infinity:offline-submissions-changed"));
    });
    await page.getByRole("button", { name: "Sincronização: Offline" }).click();
    const details = page.getByRole("complementary", { name: "Detalhes da sincronização" });
    await expect(details).toContainText("1 operacao protegida");
    await expect(details.getByRole("button", { name: "Enviar", exact: true })).toBeDisabled();
    await page.getByRole("button", { name: "Fechar sincronização" }).click();
    await context.setOffline(false);
    await expect(page.getByRole("button", { name: "Sincronização: 1 aguardando envio" })).toBeVisible();
    await page.evaluate(async () => {
      await new Promise<void>((resolve) => {
        const request = indexedDB.open("infinity-offline-operations-v2", 1);
        request.onsuccess = () => {
          const database = request.result;
          const transaction = database.transaction("submissions", "readwrite");
          transaction.objectStore("submissions").delete("dashboard-local-pending");
          transaction.oncomplete = () => { database.close(); resolve(); };
        };
      });
      window.dispatchEvent(new Event("infinity:offline-submissions-changed"));
    });
    await expect(page.getByRole("button", { name: "Sincronização: Tudo sincronizado" })).toBeVisible();
  });

  test("cabeçalho e grupos cabem na tela estreita e no desktop", async ({ page }) => {
    for (const width of [320, 390, 768, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
      const status = page.getByRole("button", { name: "Sincronização: Tudo sincronizado" });
      expect((await status.boundingBox())?.height).toBeGreaterThanOrEqual(44);
      await status.click();
      const details = page.getByRole("complementary", { name: "Detalhes da sincronização" });
      await expect(details).toBeVisible();
      const box = await details.boundingBox();
      expect(box!.x).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width).toBeLessThanOrEqual(width + 1);
      await page.getByRole("button", { name: "Fechar sincronização" }).click();
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({ path: "test-results/dashboard-organizado-mobile.png", fullPage: true });
  });

  test("falha do servidor não aparece como sincronização concluída", async ({ page }) => {
    await page.route("**/api/health", (route) => route.fulfill({ status: 503, json: { ok: false } }));
    await page.evaluate(() => window.dispatchEvent(new Event("online")));
    await expect(page.getByRole("button", { name: "Sincronização: Reconectando" })).toBeVisible({ timeout: 12_000 });
    await expect(page.getByRole("button", { name: "Sincronização: Tudo sincronizado" })).toHaveCount(0);
    await page.unroute("**/api/health");
    await page.evaluate(() => window.dispatchEvent(new Event("online")));
    await expect(page.getByRole("button", { name: "Sincronização: Tudo sincronizado" })).toBeVisible();
  });

  test("atalho de cobrança mantém o bloqueio financeiro do funcionário", async ({ page }) => {
    await loginByApi(page, `${runId}-operator`, password!);
    await page.goto("/financeiro?entry=dashboard-overdue-entry#lancamentos");
    await expect(page).toHaveURL(/\/modulos$/);
    await expect(page.getByText("Cobrança vencida de teste")).toHaveCount(0);
  });
});
