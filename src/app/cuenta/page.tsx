import { db } from "@/lib/db";
import { requireClientSession } from "@/lib/client-auth";
import { refreshLoanStatus, renewalRequirements } from "@/lib/lending";
import { getSettings } from "@/lib/records";
import { eligiblePaidLoansForScaling, getCommercialLimits, maxAmountForPaidLoans } from "@/lib/loan";
import { getPaymentPlatformsConfig } from "@/lib/payment-config";
import { getCulqiConfig } from "@/lib/culqi";
import { ClientPortal, type ClientPortalData } from "@/components/portal/client-portal";
import { ToastProvider } from "@/components/ui/toast";

export const dynamic = "force-dynamic";

export default async function CuentaPage() {
  const session = await requireClientSession();

  const [client, lead, settings, culqiCfg] = await Promise.all([
    db.client.findUnique({
      where: { dni: session.dni },
      include: {
        loans: {
          include: {
            schedule: { orderBy: { number: "asc" } },
            payments: { orderBy: { paidAt: "desc" } },
          },
          orderBy: { createdAt: "desc" },
        },
      },
    }),
    db.lead.findFirst({
      where: { dni: session.dni },
      orderBy: { createdAt: "desc" },
    }),
    getSettings(),
    getCulqiConfig(),
  ]);

  if (client) {
    for (const l of client.loans) {
      if (["vigente", "en_mora"].includes(l.status)) {
        await refreshLoanStatus(l.id);
      }
    }
  }

  // Releer préstamos actualizados si hubo refresh
  const [loans, documents] = await Promise.all([
    client
      ? db.loan.findMany({
          where: { clientId: client.id },
          include: {
            schedule: { orderBy: { number: "asc" } },
            payments: { orderBy: { paidAt: "desc" } },
          },
          orderBy: { createdAt: "desc" },
        })
      : Promise.resolve([]),
    client || lead
      ? db.document.findMany({
          where: {
            OR: [
              ...(client ? [{ clientId: client.id }] : []),
              ...(lead ? [{ leadId: lead.id }] : []),
            ],
          },
          orderBy: { createdAt: "desc" },
          select: { id: true, type: true, mimeType: true, size: true, createdAt: true },
        })
      : Promise.resolve([]),
  ]);

  const data: ClientPortalData = {
    dni: session.dni,
    code: client?.code ?? lead?.code ?? "—",
    firstName: client?.firstName ?? lead?.firstName ?? session.name,
    lastName: client?.lastName ?? lead?.lastName ?? "",
    phone: client?.phone ?? lead?.phone ?? "",
    email: client?.email ?? lead?.email ?? "",
    address: client?.address ?? lead?.address ?? "",
    district: client?.district ?? lead?.district ?? "",
    employment: client?.employment ?? lead?.employment ?? "dependiente",
    monthlyIncome: client?.monthlyIncome ?? lead?.monthlyIncome ?? 0,
    workplace: client?.workplace ?? lead?.workplace ?? "",
    workAddress: client?.workAddress ?? lead?.workAddress ?? "",
    workPhone: client?.workPhone ?? lead?.workPhone ?? "",
    documents: documents.map((d) => ({
      id: d.id,
      type: d.type,
      mimeType: d.mimeType,
      size: d.size,
      createdAt: d.createdAt.toISOString(),
    })),
    disbursementBank: client?.disbursementBank ?? lead?.disbursementBank ?? "BCP",
    disbursementAccount: client?.disbursementAccount ?? lead?.disbursementAccount ?? "",
    chargeAdminFee: client?.chargeAdminFee ?? true,
    chargeIgv: client?.chargeIgv ?? true,
    limits: getCommercialLimits(settings),
    paidLoansCount: loans.filter((l) => l.status === "pagado").length,
    maxEligibleAmount: maxAmountForPaidLoans(
      eligiblePaidLoansForScaling(loans),
      client?.creditLimit ?? null,
    ),
    isClient: Boolean(client),
    paymentAccounts: {
      companyName: settings.company_name || "Fintech",
      yape: settings.payment_yape || "999 888 777",
      plin: settings.payment_plin || "999 888 777",
      bank: settings.payment_bank || "BCP Soles 193-1234567-0-01",
      cci: settings.payment_cci || "002-193-001234567001-12",
    },
    paymentPlatforms: getPaymentPlatformsConfig(settings),
    culqiMode: culqiCfg.mode,
    yapeQrUrl: settings.payment_yape_qr || "",
    plinQrUrl: settings.payment_plin_qr || "",
    lead: lead
      ? {
          id: lead.id,
          code: lead.code,
          amount: lead.amount,
          installments: lead.installments,
          purpose: lead.purpose ?? "negocio",
          stage: lead.stage,
          createdAt: lead.createdAt.toISOString(),
        }
      : null,
    loans: loans.map((l) => {
      const reqs = renewalRequirements(l);
      return {
        id: l.id,
        code: l.code,
        principal: l.principal,
        monthlyRate: l.monthlyRate,
        installments: l.installments,
        frequency: l.frequency,
        fee: l.fee,
        totalAmount: l.totalAmount,
        status: l.status,
        renewalNumber: l.renewalNumber,
        startDate: l.startDate.toISOString(),
        renewal: reqs,
        schedule: l.schedule.map((s) => ({
          id: s.id,
          number: s.number,
          dueDate: s.dueDate.toISOString(),
          principal: s.principal,
          interest: s.interest,
          amount: s.amount,
          lateFee: s.lateFee,
          paidAmount: s.paidAmount,
          status: s.status,
        })),
        payments: l.payments.map((p) => ({
          id: p.id,
          amount: p.amount,
          method: p.method,
          bank: p.bank,
          reference: p.reference,
          status: p.status,
          paidAt: p.paidAt.toISOString(),
        })),
      };
    }),
  };

  return (
    <ToastProvider>
      <ClientPortal data={data} />
    </ToastProvider>
  );
}
