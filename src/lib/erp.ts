import { db } from "./db";
import { addDays, startOfDay } from "./format";
import { daysPastDue, outstanding } from "./lending";

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Busca la cuenta de tesorería activa que mejor coincida con el banco o medio. */
export async function findMatchingAccountId(bankOrMethod?: string | null): Promise<string | null> {
  const accounts = await db.bankAccount.findMany({
    where: { active: true },
    orderBy: { createdAt: "asc" },
  });
  if (accounts.length === 0) return null;
  if (bankOrMethod) {
    const q = bankOrMethod.toLowerCase();
    const match = accounts.find(
      (a) => a.bank.toLowerCase().includes(q) || a.name.toLowerCase().includes(q),
    );
    if (match) return match.id;
  }
  return accounts[0]!.id;
}

/** Registra un movimiento de tesorería y actualiza el saldo de la cuenta de forma atómica. */
export async function recordTreasuryMove(input: {
  accountId?: string | null;
  bankHint?: string | null;
  type: "ingreso" | "egreso";
  category: string;
  amount: number;
  igvAmount?: number;
  description: string;
  reference?: string | null;
  loanId?: string | null;
  paymentId?: string | null;
  expenseId?: string | null;
  userId?: string | null;
  movedAt?: Date;
}) {
  const accountId = input.accountId ?? (await findMatchingAccountId(input.bankHint));
  if (!accountId) return null;

  const delta = input.type === "ingreso" ? round2(input.amount) : -round2(input.amount);
  return db.$transaction(async (tx) => {
    await tx.bankAccount.update({
      where: { id: accountId },
      data: { balance: { increment: delta } },
    });
    return tx.treasuryMove.create({
      data: {
        accountId,
        type: input.type,
        category: input.category,
        amount: round2(input.amount),
        igvAmount: round2(input.igvAmount ?? 0),
        description: input.description,
        reference: input.reference ?? null,
        loanId: input.loanId ?? null,
        paymentId: input.paymentId ?? null,
        expenseId: input.expenseId ?? null,
        userId: input.userId ?? null,
        movedAt: input.movedAt ?? new Date(),
      },
    });
  });
}

/** Calcula indicadores contables, IGV, P&L, provisiones, flujo proyectado y comisiones. */
export async function getErpAccounting(from: Date, to: Date) {
  const today = startOfDay(new Date());
  const d7 = addDays(today, 7);
  const d15 = addDays(today, 15);
  const d30 = addDays(today, 30);

  const [accounts, payments, expenses, activeLoans, capitalMoves, users, actions] = await Promise.all([
    db.bankAccount.findMany({ where: { active: true }, orderBy: { createdAt: "asc" } }),
    db.payment.findMany({
      where: { status: "verificado", paidAt: { gte: from, lte: to } },
      include: {
        loan: {
          select: {
            id: true,
            principal: true,
            fee: true,
            igvRate: true,
            totalAmount: true,
            schedule: { select: { interest: true } },
          },
        },
      },
    }),
    db.operatingExpense.findMany({
      where: { expenseDate: { gte: from, lte: to } },
      include: { account: { select: { name: true } } },
      orderBy: { expenseDate: "desc" },
    }),
    db.loan.findMany({
      where: { status: { in: ["vigente", "en_mora"] } },
      include: {
        client: { select: { ownerId: true } },
        schedule: { orderBy: { number: "asc" } },
      },
    }),
    db.capitalMove.findMany({
      include: { account: { select: { name: true } } },
      orderBy: { movedAt: "desc" },
    }),
    db.user.findMany({
      where: { active: true },
      select: { id: true, name: true, role: true },
    }),
    db.collectionAction.findMany({
      where: { createdAt: { gte: from, lte: to } },
      select: { userId: true, promiseStatus: true },
    }),
  ]);

  const liquidityTotal = round2(accounts.reduce((s, a) => s + a.balance, 0));

  // Desagregación de pagos verificados en el periodo: capital vs ingresos (interés + gastos) vs IGV débito
  let collectedTotal = 0;
  let interestAndFeesCollected = 0;
  let igvDebit = 0;
  let principalRecovered = 0;

  for (const p of payments) {
    collectedTotal += p.amount;
    const totalInterest = p.loan.schedule.reduce((s, r) => s + r.interest, 0);
    const totalIncomeAndTax = Math.max(0, p.loan.totalAmount - p.loan.principal);
    const incomeShare = p.loan.totalAmount > 0 ? totalIncomeAndTax / p.loan.totalAmount : 0;
    const grossIncomePortion = p.amount * incomeShare;
    const igvRate = p.loan.igvRate ?? 0.18;
    const netIncomePortion = igvRate > 0 ? grossIncomePortion / (1 + igvRate) : grossIncomePortion;
    const igvPortion = grossIncomePortion - netIncomePortion;

    interestAndFeesCollected += netIncomePortion;
    igvDebit += igvPortion;
    principalRecovered += Math.max(0, p.amount - grossIncomePortion);
    void totalInterest;
  }

  // Gastos operativos y crédito fiscal IGV
  const expensesPaid = expenses.filter((e) => e.status === "pagado");
  const expensesPending = expenses.filter((e) => e.status === "pendiente");
  const totalOperatingExpenses = round2(expensesPaid.reduce((s, e) => s + e.subtotal, 0));
  const igvCredit = round2(
    expenses.filter((e) => e.hasIgvCredit).reduce((s, e) => s + e.igvAmount, 0),
  );
  const igvNetPayable = round2(igvDebit - igvCredit);

  // Provisiones estimadas por cartera en mora
  let provisionTotal = 0;
  let portfolioBalance = 0;
  let next7 = 0;
  let next15 = 0;
  let next30 = 0;

  for (const l of activeLoans) {
    const bal = outstanding(l.schedule);
    portfolioBalance += bal;
    const dpd = daysPastDue(l.schedule);
    let pct = 0;
    if (dpd >= 1 && dpd <= 8) pct = 0.05;
    else if (dpd <= 30) pct = 0.25;
    else if (dpd <= 60) pct = 0.5;
    else if (dpd <= 90) pct = 0.75;
    else if (dpd > 90) pct = 1.0;
    provisionTotal += bal * pct;

    for (const inst of l.schedule) {
      if (inst.status === "pagada") continue;
      const owed = Math.max(0, inst.amount + inst.lateFee - inst.paidAmount);
      if (inst.dueDate >= today && inst.dueDate <= d7) next7 += owed;
      if (inst.dueDate >= today && inst.dueDate <= d15) next15 += owed;
      if (inst.dueDate >= today && inst.dueDate <= d30) next30 += owed;
    }
  }

  const netProfit = round2(interestAndFeesCollected - totalOperatingExpenses - provisionTotal);

  const totalCapitalContributed = round2(
    capitalMoves.reduce((s, m) => s + (m.type === "aporte" ? m.amount : -m.amount), 0),
  );

  // Comisiones sugeridas: 2 % de colocación sana por analista / 3 % de pagos registrados por cobranza
  const disbursedInPeriod = await db.loan.findMany({
    where: {
      status: { in: ["vigente", "pagado"] },
      disbursedAt: { gte: from, lte: to },
    },
    include: { client: { select: { ownerId: true } } },
  });
  const periodPaymentsWithUser = await db.payment.findMany({
    where: { status: "verificado", paidAt: { gte: from, lte: to } },
    select: { userId: true, verifiedById: true, amount: true },
  });

  const commissions = users
    .filter((u) => ["analista", "cobranza", "admin"].includes(u.role))
    .map((u) => {
      const placed = disbursedInPeriod
        .filter((l) => l.client.ownerId === u.id)
        .reduce((s, l) => s + l.principal, 0);
      const recovered = periodPaymentsWithUser
        .filter((p) => p.userId === u.id || p.verifiedById === u.id)
        .reduce((s, p) => s + p.amount, 0);
      const userActions = actions.filter((a) => a.userId === u.id).length;
      const estimatedBonus = round2(
        u.role === "analista" ? placed * 0.02 + recovered * 0.01 : recovered * 0.025,
      );
      return {
        userId: u.id,
        name: u.name,
        role: u.role,
        placed: round2(placed),
        recovered: round2(recovered),
        actions: userActions,
        estimatedBonus,
      };
    });

  return {
    liquidityTotal,
    portfolioBalance: round2(portfolioBalance),
    accounts: accounts.map((a) => ({
      ...a,
      createdAt: a.createdAt.toISOString(),
      updatedAt: a.updatedAt.toISOString(),
    })),
    pnl: {
      collectedTotal: round2(collectedTotal),
      principalRecovered: round2(principalRecovered),
      interestAndFees: round2(interestAndFeesCollected),
      operatingExpenses: totalOperatingExpenses,
      provisions: round2(provisionTotal),
      netProfit,
    },
    igv: {
      debit: round2(igvDebit),
      credit: igvCredit,
      netPayable: igvNetPayable,
    },
    projectedCashflow: {
      next7: round2(next7),
      next15: round2(next15),
      next30: round2(next30),
      pendingExpenses: round2(expensesPending.reduce((s, e) => s + e.amount, 0)),
    },
    totalCapitalContributed,
    expenses: expenses.map((e) => ({
      id: e.id,
      category: e.category,
      supplier: e.supplier,
      ruc: e.ruc,
      documentNumber: e.documentNumber,
      description: e.description,
      subtotal: e.subtotal,
      igvAmount: e.igvAmount,
      amount: e.amount,
      hasIgvCredit: e.hasIgvCredit,
      accountName: e.account?.name ?? "—",
      status: e.status,
      expenseDate: e.expenseDate.toISOString(),
    })),
    capitalMoves: capitalMoves.map((m) => ({
      id: m.id,
      type: m.type,
      partnerName: m.partnerName,
      amount: m.amount,
      accountName: m.account?.name ?? "—",
      note: m.note,
      movedAt: m.movedAt.toISOString(),
    })),
    commissions,
  };
}
