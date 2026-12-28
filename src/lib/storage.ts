/**
 * Almacenamiento de archivos privados (DNI, selfies) fuera de /public.
 * Se sirven únicamente por /api/files/[id] con sesión activa.
 * Valida firma binaria real (magic bytes) para evitar archivos maliciosos disfrazados.
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";

const ROOT = path.join(process.cwd(), "storage");
const ALLOWED = ["image/jpeg", "image/png", "image/webp", "application/pdf"];
export const MAX_FILE_BYTES = 6 * 1024 * 1024;

function detectMimeFromBuffer(buf: Buffer): string | null {
  if (buf.length < 4) return null;
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return "image/jpeg";
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return "image/png";
  }
  // WEBP: "RIFF".... "WEBP"
  if (
    buf.length >= 12 &&
    buf.subarray(0, 4).toString("ascii") === "RIFF" &&
    buf.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "image/webp";
  }
  // PDF: "%PDF"
  if (buf.subarray(0, 4).toString("ascii") === "%PDF") {
    return "application/pdf";
  }
  return null;
}

export async function saveFile(file: File, folder: string) {
  const declared = file.type === "image/jpg" ? "image/jpeg" : file.type;
  if (!ALLOWED.includes(declared)) throw new Error("Formato no permitido. Usa JPG, PNG, WEBP o PDF.");
  if (file.size === 0 || file.size > MAX_FILE_BYTES) throw new Error("El archivo supera los 6 MB o está vacío.");

  const buf = Buffer.from(await file.arrayBuffer());
  const detected = detectMimeFromBuffer(buf);
  if (!detected || detected !== declared) {
    throw new Error("El contenido del archivo no coincide con un formato válido (JPG, PNG, WEBP o PDF).");
  }

  const ext =
    detected === "image/png"
      ? "png"
      : detected === "image/webp"
        ? "webp"
        : detected === "application/pdf"
          ? "pdf"
          : "jpg";
  const safeFolder = path.normalize(folder).replace(/^(\.\.(\/|\\|$))+/, "");
  const dir = path.join(ROOT, safeFolder);
  if (!dir.startsWith(ROOT)) throw new Error("Carpeta de destino inválida");

  await mkdir(dir, { recursive: true });
  const name = `${crypto.randomUUID()}.${ext}`;
  await writeFile(path.join(dir, name), buf);
  return { path: `${safeFolder}/${name}`, mimeType: detected, size: buf.length };
}

export async function readStoredFile(relPath: string) {
  const full = path.normalize(path.join(ROOT, relPath));
  if (!full.startsWith(ROOT)) throw new Error("Ruta inválida");
  return readFile(full);
}
