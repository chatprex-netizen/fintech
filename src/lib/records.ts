import { db } from "./db";

/** Genera códigos legibles y secuenciales: L-000123, C-000045, P-000310 */
export async function nextCode(kind: "lead" | "client" | "loan") {
  const prefix = { lead: "L", client: "C", loan: "P" }[kind];
  const key = `seq_${kind}`;
  const updated = await db.$transaction(async (tx) => {
    const cur = await tx.setting.findUnique({ where: { key } });
    const next = (cur ? Number(cur.value) : 0) + 1;
    await tx.setting.upsert({ where: { key }, create: { key, value: String(next) }, update: { value: String(next) } });
    return next;
  });
  return `${prefix}-${String(updated).padStart(6, "0")}`;
}

export async function logActivity(params: {
  type: string;
  description: string;
  leadId?: string | null;
  clientId?: string | null;
  userId?: string | null;
  meta?: unknown;
}) {
  return db.activity.create({
    data: {
      type: params.type,
      description: params.description,
      leadId: params.leadId ?? null,
      clientId: params.clientId ?? null,
      userId: params.userId ?? null,
      meta: params.meta ? JSON.stringify(params.meta) : null,
    },
  });
}

export async function getSettings(): Promise<Record<string, string>> {
  const rows = await db.setting.findMany({
    where: {
      AND: [
        { NOT: { key: { startsWith: "seq_" } } },
        { NOT: { key: { startsWith: "ai_key_" } } },
        { NOT: { key: { startsWith: "social_key_" } } },
        { NOT: { key: { startsWith: "smtp_key_" } } },
      ],
    },
  });
  return Object.fromEntries(rows.map((r) => [r.key, r.value]));
}

export async function getSetting(key: string, fallback: string) {
  const row = await db.setting.findUnique({ where: { key } });
  return row?.value ?? fallback;
}
