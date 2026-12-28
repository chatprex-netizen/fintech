export type OcrExtractedData = {
  dni?: string;
  nombres?: string;
  apellidos?: string;
  fechaNacimiento?: string; // YYYY-MM-DD
};

/**
 * Comprime una imagen (File, Blob o HTMLCanvasElement) a JPEG con lado mayor <= maxSide.
 */
export async function compressImageToJpeg(
  source: Blob | HTMLCanvasElement,
  maxSide = 1600,
  quality = 0.85,
): Promise<{ file: File; previewUrl: string }> {
  let srcCanvas: HTMLCanvasElement;

  if (source instanceof HTMLCanvasElement) {
    srcCanvas = source;
  } else {
    const img = await loadImageFromBlob(source);
    srcCanvas = document.createElement("canvas");
    srcCanvas.width = img.naturalWidth || img.width;
    srcCanvas.height = img.naturalHeight || img.height;
    const ctx = srcCanvas.getContext("2d");
    if (!ctx) throw new Error("No se pudo procesar la imagen");
    ctx.drawImage(img, 0, 0);
  }

  const w = srcCanvas.width;
  const h = srcCanvas.height;
  const scale = Math.min(1, maxSide / Math.max(w, h));
  const outW = Math.max(1, Math.round(w * scale));
  const outH = Math.max(1, Math.round(h * scale));

  const outCanvas = document.createElement("canvas");
  outCanvas.width = outW;
  outCanvas.height = outH;
  const outCtx = outCanvas.getContext("2d");
  if (!outCtx) throw new Error("No se pudo comprimir la imagen");
  outCtx.drawImage(srcCanvas, 0, 0, outW, outH);

  const blob = await new Promise<Blob>((resolve, reject) => {
    outCanvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error("No se pudo exportar la imagen"))),
      "image/jpeg",
      quality,
    );
  });

  const file = new File([blob], `capture-${Date.now()}.jpg`, { type: "image/jpeg" });
  const previewUrl = URL.createObjectURL(blob);
  return { file, previewUrl };
}

function loadImageFromBlob(blob: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("No se pudo leer la imagen seleccionada"));
    };
    img.src = url;
  });
}

/**
 * Recorta el frame actual del <video> según la proporción del recuadro guía centrado.
 * Si guideAspect es null, captura el frame completo.
 */
export function captureVideoFrame(
  video: HTMLVideoElement,
  guideAspect: number | null,
  guideWidthRatio = 0.86,
): HTMLCanvasElement {
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  if (!vw || !vh) throw new Error("La cámara aún no está lista");

  let sx = 0;
  let sy = 0;
  let sw = vw;
  let sh = vh;

  if (guideAspect) {
    // Calcular el área del recuadro guía dentro del video (object-cover)
    const rect = video.getBoundingClientRect();
    const elemRatio = rect.width / Math.max(1, rect.height);
    const videoRatio = vw / vh;

    // Región visible del video en coordenadas de píxeles del video
    let visW = vw;
    let visH = vh;
    let visX = 0;
    let visY = 0;

    if (videoRatio > elemRatio) {
      visW = vh * elemRatio;
      visX = (vw - visW) / 2;
    } else {
      visH = vw / elemRatio;
      visY = (vh - visH) / 2;
    }

    const boxW = visW * guideWidthRatio;
    const boxH = boxW / guideAspect;
    sw = Math.min(visW, boxW);
    sh = Math.min(visH, boxH);
    sx = visX + (visW - sw) / 2;
    sy = visY + (visH - sh) / 2;
  }

  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(sw));
  canvas.height = Math.max(1, Math.round(sh));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("No se pudo capturar el cuadro");
  ctx.drawImage(video, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
  return canvas;
}

export function normalizeTextForCompare(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Extrae campos del DNI peruano desde texto OCR de Tesseract.
 */
export function extractDniOcrData(rawText: string): OcrExtractedData {
  const result: OcrExtractedData = {};
  const text = rawText.replace(/\r/g, "\n");

  // DNI de 8 dígitos
  const dniMatch = text.match(/(?:DNI|CUI|N[°º]?)?\s*\b(\d{8})\b/i);
  if (dniMatch?.[1]) {
    result.dni = dniMatch[1];
  }

  // Fecha de nacimiento: dd mm yyyy, dd/mm/yyyy, dd-mm-yyyy
  const dateMatch = text.match(/\b(\d{2})[\s/\-.](\d{2})[\s/\-.]((?:19|20)\d{2})\b/);
  if (dateMatch) {
    const [, dd, mm, yyyy] = dateMatch;
    const dNum = Number(dd);
    const mNum = Number(mm);
    if (dNum >= 1 && dNum <= 31 && mNum >= 1 && mNum <= 12) {
      result.fechaNacimiento = `${yyyy}-${mm}-${dd}`;
    }
  }

  // Líneas limpias para buscar apellidos y nombres
  const lines = text
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);

  for (let i = 0; i < lines.length; i++) {
    const upper = normalizeTextForCompare(lines[i]!);
    if (upper.includes("PRIMER APELLIDO") || upper.includes("APELLIDO PATERNO")) {
      const val = lines[i + 1]?.trim();
      if (val) result.apellidos = [result.apellidos, val].filter(Boolean).join(" ");
    } else if (upper.includes("SEGUNDO APELLIDO") || upper.includes("APELLIDO MATERNO")) {
      const val = lines[i + 1]?.trim();
      if (val) result.apellidos = [result.apellidos, val].filter(Boolean).join(" ");
    } else if (upper.includes("APELLIDOS")) {
      const inline = lines[i]!.split(/[:\-]/)[1]?.trim();
      const val = inline || lines[i + 1]?.trim();
      if (val) result.apellidos = val;
    } else if (upper.includes("PRENOMBRES") || upper.includes("NOMBRES")) {
      const inline = lines[i]!.split(/[:\-]/)[1]?.trim();
      const val = inline || lines[i + 1]?.trim();
      if (val) result.nombres = val;
    }
  }

  return result;
}

/**
 * Compara lo extraído por OCR con lo declarado por el usuario.
 * Devuelve true si coincide, false si hay discrepancia clara, o null si no se pudo determinar.
 */
export function compareOcrWithDeclared(
  rawText: string,
  ocrData: OcrExtractedData,
  declared: { dni: string; firstName: string; lastName: string; birthDate: string },
): boolean | null {
  if (!rawText.trim()) return null;

  const normFull = normalizeTextForCompare(rawText);
  let checks = 0;
  let matches = 0;

  // 1. DNI
  if (ocrData.dni) {
    checks++;
    if (ocrData.dni === declared.dni.trim()) matches++;
  } else if (normFull.includes(declared.dni.trim())) {
    checks++;
    matches++;
  }

  // 2. Nombres y apellidos (buscar cada palabra >= 3 letras en el texto OCR o campos extraídos)
  const nameTokens = [
    ...normalizeTextForCompare(declared.firstName).split(" "),
    ...normalizeTextForCompare(declared.lastName).split(" "),
  ].filter((t) => t.length >= 3);

  if (nameTokens.length > 0) {
    checks++;
    const hay = normalizeTextForCompare([ocrData.nombres, ocrData.apellidos, rawText].filter(Boolean).join(" "));
    const foundCount = nameTokens.filter((t) => hay.includes(t)).length;
    if (foundCount >= Math.max(1, Math.ceil(nameTokens.length / 2))) {
      matches++;
    }
  }

  // 3. Fecha de nacimiento
  if (ocrData.fechaNacimiento && declared.birthDate) {
    checks++;
    if (ocrData.fechaNacimiento === declared.birthDate) matches++;
  }

  if (checks === 0) return null;
  // Si el DNI extraído es explícitamente distinto, marcar false
  if (ocrData.dni && ocrData.dni !== declared.dni.trim()) return false;
  return matches === checks;
}
