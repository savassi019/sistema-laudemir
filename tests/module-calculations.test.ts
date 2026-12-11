import assert from "node:assert/strict";
import test from "node:test";

import {
  calculateBilliardFinancials,
  calculateBilliardRoofBalance,
  calculateBxFinancials,
  calculateCarretaFinancials,
  calculateCounterReadingDifference,
  calculatePlushFinancials,
  calculateRentalFinancials,
  calculateSlotMachineSplit,
  validatePlushClientPayment,
} from "../src/lib/module-calculations";
import { calculateSlotCustomerDebt } from "../src/lib/slot-finance";

test("bilhar preserva o percentual dos fechamentos antigos", () => {
  const result = calculateBilliardFinancials({
    quantityOfChips: 200,
    chipValue: 2,
    percentage: 25,
    accumulatedChips: 1400,
    employeeCost: 20,
    maintenanceCost: 10,
    discountAmount: 5,
  });
  assert.deepEqual(result, {
    grossAmount: 400,
    clientShare: 100,
    companyShare: 300,
    totalCosts: 35,
    finalValue: 265,
    clothTotal: 1600,
    clothRemaining: 0,
    clothWarning: true,
  });
});

test("bilhar novo cobra por ficha, mantém saldo do telhado e soma o recebido", () => {
  assert.deepEqual(
    calculateBilliardRoofBalance({
      previousBalance: 80,
      installmentAmount: 200,
      paidAmount: 120,
    }),
    {
      previousBalance: 80,
      installmentAmount: 200,
      paidAmount: 120,
      balanceAfter: 160,
    },
  );

  const result = calculateBilliardFinancials({
    quantityOfChips: 100,
    chipValue: 2,
    percentage: 0,
    employeeCost: 10,
    roofPaidAmount: 120,
  });
  assert.equal(result.finalValue, 310);
  assert.equal(result.totalCosts, 10);
});

test("BX trata prêmio como despesa e carrega somente a dívida válida", () => {
  const prize = calculateBxFinancials({
    incomeAmount: 1000,
    expenseAmount: 100,
    deliveredAmount: 250,
    discountAmount: 50,
    receiptStatus: "DELIVERED",
    previousDebt: 200,
    generatedDebtAmount: 500,
  });
  assert.equal(prize.netAmount, 600);
  assert.equal(prize.prizeExpenseAmount, 250);
  assert.equal(prize.remainingDebt, 150);

  const pending = calculateBxFinancials({
    incomeAmount: 0,
    receiptStatus: "NOT_RECEIVED",
    previousDebt: 200,
    discountAmount: 50,
    generatedDebtAmount: 300,
  });
  assert.equal(pending.remainingDebt, 450);
});

test("carreta, grua e locação preservam suas fórmulas de fechamento", () => {
  assert.equal(calculateCarretaFinancials(40, 7).totalAmount, 33);
  assert.equal(calculateCarretaFinancials(20, 25).totalAmount, 0);

  assert.deepEqual(
    calculatePlushFinancials({
      grossAmount: 1000,
      commissionPercentage: 25,
      discountAmount: 50,
      ownerExpenseAmount: 100,
    }),
    { clientAmount: 250, companyAmount: 750, netAmount: 600 },
  );

  assert.deepEqual(
    calculateRentalFinancials({
      totalAmount: 1000,
      signalEnabled: true,
      signalPercentage: 30,
      expenseAmount: 50,
    }),
    { signalAmount: 300, balanceAmount: 650 },
  );
});

test("H usa somente a variação do negativo e mantém a dívida do cliente separada", () => {
  const split = calculateSlotMachineSplit({
    currentIncome: 8500,
    previousIncome: 8000,
    currentExpense: 3200,
    previousExpense: 3000,
    percentageSplit: 50,
    previousMachineDebt: 100,
    finalMachineDebt: 200,
    optionalGreedAmount: 10,
    customerDebtDiscounted: 20,
    generatedDebtAmount: 30,
  });
  assert.equal(split.incomeDifference, 500);
  assert.equal(split.expenseDifference, 200);
  assert.equal(split.machineDebtChange, 100);
  assert.equal(split.clientShareFinal, 70);
  assert.equal(split.houseAmount, 100);

  assert.deepEqual(
    calculateSlotCustomerDebt({ clientShareBeforeDebt: -120, previousCustomerDebt: 50 }),
    { generatedDebtAmount: 120, customerDebtDiscounted: 0, finalCustomerDebt: 170 },
  );
});

test("GRUA arredonda o repasse para cima e preserva cada centavo da Infinity", () => {
  const comCentavos = calculatePlushFinancials({
    grossAmount: 1197,
    commissionPercentage: 25,
  });
  assert.deepEqual(comCentavos, { clientAmount: 300, companyAmount: 897, netAmount: 897 });
  assert.equal(comCentavos.clientAmount + comCentavos.companyAmount, 1197);

  const metade = calculatePlushFinancials({
    grossAmount: 1198,
    commissionPercentage: 25,
  });
  assert.deepEqual(metade, { clientAmount: 300, companyAmount: 898, netAmount: 898 });

  const inteiro = calculatePlushFinancials({
    grossAmount: 1196,
    commissionPercentage: 25,
  });
  assert.deepEqual(inteiro, { clientAmount: 299, companyAmount: 897, netAmount: 897 });
});

test("GRUA valida PIX + dinheiro e exige comprovante sempre que houver PIX", () => {
  assert.deepEqual(
    validatePlushClientPayment({
      paymentMethod: "PIX_DINHEIRO",
      clientAmount: 300,
      pixAmount: 200,
      cashAmount: 100,
      hasPixProof: true,
    }),
    { valid: true },
  );
  assert.equal(
    validatePlushClientPayment({
      paymentMethod: "PIX_DINHEIRO",
      clientAmount: 300,
      pixAmount: 199,
      cashAmount: 100,
      hasPixProof: true,
    }).valid,
    false,
  );
  assert.deepEqual(
    validatePlushClientPayment({
      paymentMethod: "PIX",
      clientAmount: 300,
      pixAmount: 300,
    }),
    { valid: false, field: "pixProof", message: "Anexe o comprovante do PIX." },
  );
});

test("bilhar calcula fichas pela leitura do relogio preservando zeros", () => {
  assert.deepEqual(calculateCounterReadingDifference("04736", "04930"), {
    ok: true,
    chips: 194,
    rolledOver: false,
  });
  assert.deepEqual(calculateCounterReadingDifference("04736", "04736"), {
    ok: true,
    chips: 0,
    rolledOver: false,
  });
});

test("bilhar conta a virada do relogio", () => {
  assert.deepEqual(calculateCounterReadingDifference("99950", "00040"), {
    ok: true,
    chips: 90,
    rolledOver: true,
  });
});

test("bilhar recusa leitura com letras", () => {
  assert.equal(calculateCounterReadingDifference("04a36", "05000").ok, false);
});

test("bilhar divide o total das fichas com o cliente pelo percentual", () => {
  const result = calculateBilliardFinancials({
    quantityOfChips: 194,
    chipValue: 2,
    percentage: 30,
  });
  assert.equal(result.grossAmount, 388);
  assert.equal(Math.round(result.clientShare * 100) / 100, 116.4);
  assert.equal(Math.round(result.finalValue * 100) / 100, 271.6);
});
