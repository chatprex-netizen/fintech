import { z } from "zod";
import { db } from "@/lib/db";
import { apiPermission } from "@/lib/auth";
import { ok, parseBody } from "@/lib/http";

const schema = z.object({
  name: z.string().trim().min(2, "Ingresa el nombre de la cuenta").max(80),
  bank: z.string().trim().min(2, "Selecciona el banco o billetera").max(40),
  accountNumber: z.string().trim().max(60).optional(),
  balance: z.coerce.number().min(0).default(0),
});

export async function POST(req: Request) {
  const user = await apiPermission("erp:treasury");
  if (user instanceof Response) return user;

  const parsed = await parseBody(req, schema);
  if ("error" in parsed) return parsed.error;

  const account = await db.bankAccount.create({
    data: {
      name: parsed.data.name,
      bank: parsed.data.bank,
      accountNumber: parsed.data.accountNumber || null,
      balance: parsed.data.balance,
    },
  });

  return ok({ account }, { status: 201 });
}
