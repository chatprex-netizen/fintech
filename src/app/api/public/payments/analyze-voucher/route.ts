import { db } from "@/lib/db";
import { fail, ok } from "@/lib/http";
import { analyzeVoucherImage } from "@/lib/ai";
import { checkRateLimit, getClientIp } from "../../_lib/rate-limit";

export async function POST(req: Request) {
  const ip = getClientIp(req);
  const rl = checkRateLimit(`voucher-ai:${ip}`, 25, 10 * 60 * 1000);
  if (!rl.allowed) return fail("Demasiados análisis en poco tiempo.", 429);

  let fd: FormData;
  try {
    fd = await req.formData();
  } catch {
    return fail("Formato inválido", 400);
  }

  const file = fd.get("voucher");
  if (!(file instanceof File) || file.size === 0) {
    return fail("Adjunta una imagen válida", 422);
  }
  if (file.size > 6 * 1024 * 1024) {
    return fail("La imagen supera los 6 MB", 422);
  }

  const buf = Buffer.from(await file.arrayBuffer());
  const analysis = await analyzeVoucherImage(buf, file.type || "image/jpeg");

  let duplicateReference = false;
  if (analysis.reference) {
    const existing = await db.payment.findFirst({
      where: {
        reference: analysis.reference,
        status: { in: ["verificado", "pendiente_verificacion"] },
      },
      select: { id: true },
    });
    duplicateReference = Boolean(existing);
  }

  return ok({
    ...analysis,
    duplicateReference,
  });
}
