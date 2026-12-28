import { requirePermission } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { getErpAccounting } from "@/lib/erp";
import { AccountingView } from "@/components/erp/accounting-view";

export const dynamic = "force-dynamic";

export default async function ContabilidadPage({
  searchParams,
}: {
  searchParams: Promise<{ periodo?: string }>;
}) {
  const user = await requirePermission("erp:read");
  const sp = await searchParams;
  const period = sp.periodo ?? "mes";

  const now = new Date();
  let from: Date;
  let to: Date = new Date();

  if (period === "anterior") {
    from = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    to = new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59, 999);
  } else if (period === "trimestre") {
    from = new Date(now.getTime() - 90 * 86400000);
  } else {
    from = new Date(now.getFullYear(), now.getMonth(), 1);
  }

  const data = await getErpAccounting(from, to);

  return (
    <AccountingView
      data={data}
      period={period}
      canEdit={can(user.role, "erp:expenses")}
    />
  );
}
