import { fail, ok } from "@/lib/http";
import { callGeminiJson } from "@/lib/ai";
import { checkRateLimit, getClientIp } from "../_lib/rate-limit";

type SelfieCheckResult = {
  hasHat: boolean;
  hasGlasses: boolean;
  hasMask: boolean;
  faceClear: boolean;
  message: string;
};

export async function POST(req: Request) {
  const ip = getClientIp(req);
  const rl = checkRateLimit(`selfie-ai:${ip}`, 20, 10 * 60 * 1000);
  if (!rl.allowed) {
    return fail("Demasiadas verificaciones de selfie. Intenta de nuevo en unos minutos.", 429);
  }

  let fd: FormData;
  try {
    fd = await req.formData();
  } catch {
    return fail("Formato inválido", 400);
  }

  const file = fd.get("selfie");
  if (!(file instanceof File) || file.size === 0) {
    return fail("Falta la imagen de la selfie", 422);
  }
  if (file.size > 6 * 1024 * 1024) {
    return fail("La imagen de la selfie excede el máximo de 6 MB", 413);
  }
  const allowedMimes = new Set(["image/jpeg", "image/jpg", "image/png", "image/webp"]);
  if (file.type && !allowedMimes.has(file.type.toLowerCase())) {
    return fail("Solo se permiten imágenes JPG, PNG o WEBP", 415);
  }

  const buf = Buffer.from(await file.arrayBuffer());
  const mimeType = file.type || "image/jpeg";

  const ai = await callGeminiJson<SelfieCheckResult>(
    [
      {
        inlineData: {
          mimeType,
          data: buf.toString("base64"),
        },
      },
      {
        text: `Analiza esta selfie de verificación de identidad KYC.
Responde en JSON exacto con estas claves:
- "hasHat": true si la persona lleva gorra, sombrero, visera o capucha en la cabeza, false en caso contrario.
- "hasGlasses": true si la persona lleva lentes oscuros, gafas de sol o lentes que reflejan/tapan los ojos, false en caso contrario.
- "hasMask": true si lleva mascarilla, tapabocas o algo cubriendo el rostro, false en caso contrario.
- "faceClear": true si se ve claramente el rostro completo de una sola persona con buena iluminación, false si está borroso, muy oscuro o sin rostro.
- "message": mensaje breve y amable en español. Si hasHat, hasGlasses o hasMask es true, pide específicamente que se retire la gorra, lentes o mascarilla y vuelva a tomar la selfie.`,
      },
    ],
    "Eres un verificador KYC estricto pero amable. Responde únicamente JSON válido.",
    "vision",
  );

  if (!ai) {
    return ok({
      checked: false,
      passed: true,
      hasHat: false,
      hasGlasses: false,
      hasMask: false,
      faceClear: true,
      message: "Selfie lista. Asegúrate de estar sin gorra, lentes ni mascarilla.",
    });
  }

  const passed = !ai.hasHat && !ai.hasGlasses && !ai.hasMask && ai.faceClear;
  return ok({
    checked: true,
    passed,
    hasHat: Boolean(ai.hasHat),
    hasGlasses: Boolean(ai.hasGlasses),
    hasMask: Boolean(ai.hasMask),
    faceClear: Boolean(ai.faceClear),
    message:
      ai.message ||
      (passed
        ? "Rostro verificado correctamente."
        : "Por favor retírate gorra, lentes o mascarilla y vuelve a tomar tu selfie."),
  });
}
