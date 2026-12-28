import { requirePermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { can } from "@/lib/permissions";
import { TreasuryView } from "@/components/erp/treasury-view";

export const dynamic = "force-dynamic";

export default async function TesoreriaPage() {
  const user = await requirePermission("erp:read");

  const [accounts, moves, openSession, sessions, users] = await Promise.all([
    db.bankAccount.findMany({ where: { active: true }, orderBy: { createdAt: "asc" } }),
    db.treasuryMove.findMany({
      include: { account: { select: { name: true } } },
      orderBy: { movedAt: "desc" },
      take: 100,
    }),
    db.cashSession.findFirst({ where: { status: "abierta" }, orderBy: { openedAt: "desc" } }),
    db.cashSession.findMany({ orderBy: { openedAt: "desc" }, take: 20 }),
    db.user.findMany({ select: { id: true, name: true } }),
  ]);

  const userMap = new Map(users.map((u) => [u.id, u.name]));

  let openSessionStats: { inflows: number; outflows: number; expected: number } | null = null;
  if (openSession) {
    const turnMoves = await db.treasuryMove.findMany({
      where: { movedAt: { gte: openSession.openedAt } },
      select: { type: true, amount: true },
    });
    const inflows = turnMoves.filter((m) => m.type === "ingreso").reduce((s, m) => s + m.amount, 0);
    const outflows = turnMoves.filter((m) => m.type === "egreso").reduce((s, m) => s + m.amount, 0);
    openSessionStats = {
      inflows,
      outflows,
      expected: openSession.openingBalance + inflows - outflows,
    };
  }

  return (
    <TreasuryView
      accounts={accounts.map((a) => ({
        id: a.id,
        name: a.name,
        bank: a.bank,
        accountNumber: a.accountNumber,
        balance: a.balance,
      }))}
      moves={moves.map((m) => ({
        id: m.id,
        accountId: m.accountId,
        accountName: m.account.name,
        type: m.type,
        category: m.category,
        amount: m.amount,
        description: m.description,
        reference: m.reference,
        movedAt: m.movedAt.toISOString(),
      }))}
      openSession={
        openSession
          ? {
              ...openSession,
              userName: userMap.get(openSession.userId) ?? "Equipo",
              openedAt: openSession.openedAt.toISOString(),
              closedAt: openSession.closedAt ? openSession.closedAt.toISOString() : null,
            }
          : null
      }
      openSessionStats={openSessionStats}
      sessions={sessions.map((s) => ({
        ...s,
        userName: userMap.get(s.userId) ?? "Equipo",
        openedAt: s.openedAt.toISOString(),
        closedAt: s.closedAt ? s.closedAt.toISOString() : null,
      }))}
      canManage={can(user.role, "erp:treasury")}
    />
  );
}
