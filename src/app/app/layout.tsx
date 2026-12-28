import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { Sidebar } from "@/components/app/sidebar";
import { ToastProvider } from "@/components/ui/toast";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const [newLeads, unread, overdue, pendingPayments] = await Promise.all([
    db.lead.count({ where: { stage: "nuevo" } }),
    db.conversation.aggregate({ _sum: { unread: true } }),
    db.loan.count({ where: { status: "en_mora" } }),
    db.payment.count({ where: { status: "pendiente_verificacion" } }),
  ]);

  return (
    <ToastProvider>
      <div className="flex min-h-screen bg-zinc-50">
        <Sidebar user={user} counts={{ leads: newLeads, inbox: unread._sum.unread ?? 0, overdue, payments: pendingPayments }} />
        <main className="min-w-0 flex-1 pb-12 lg:pb-0">
          <div className="mx-auto w-full max-w-[1320px] px-3 py-4 sm:px-5 sm:py-5">{children}</div>
        </main>
      </div>
    </ToastProvider>
  );
}
