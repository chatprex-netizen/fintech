/**
 * Almacenamiento de archivos privados (DNI, selfies, vouchers) fuera de /public.
 * Soporta almacenamiento local (`storage/`) y S3-compatible (AWS S3, Cloudflare R2, MinIO)
 * mediante firma AWS Signature V4 nativa sin dependencias externas.
 *
 * Se sirven únicamente por /api/files/[id] con sesión activa.
 * Valida firma binaria real (magic bytes) para evitar archivos maliciosos disfrazados.
 */
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";

const ROOT = path.join(process.cwd(), "storage");
const ALLOWED = ["image/jpeg", "image/png", "image/webp", "application/pdf"];
export const MAX_FILE_BYTES = 6 * 1024 * 1024;

export type StorageDriver = "local" | "s3";

export type S3Config = {
  endpoint: string;
  bucket: string;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  forcePathStyle: boolean;
};

export function getStorageDriver(): StorageDriver {
  return process.env.STORAGE_DRIVER === "s3" ? "s3" : "local";
}

export function getS3Config(): S3Config {
  const bucket = process.env.S3_BUCKET?.trim() || "";
  const accessKeyId = process.env.S3_ACCESS_KEY_ID?.trim() || "";
  const secretAccessKey = process.env.S3_SECRET_ACCESS_KEY?.trim() || "";
  const region = process.env.S3_REGION?.trim() || "auto";
  const endpoint =
    process.env.S3_ENDPOINT?.trim().replace(/\/+$/, "") ||
    `https://s3.${region === "auto" ? "us-east-1" : region}.amazonaws.com`;
  const forcePathStyle =
    process.env.S3_FORCE_PATH_STYLE !== undefined
      ? process.env.S3_FORCE_PATH_STYLE === "true"
      : Boolean(process.env.S3_ENDPOINT);

  if (!bucket || !accessKeyId || !secretAccessKey) {
    throw new Error("Configuración S3 incompleta: define S3_BUCKET, S3_ACCESS_KEY_ID y S3_SECRET_ACCESS_KEY.");
  }

  return { endpoint, bucket, region, accessKeyId, secretAccessKey, forcePathStyle };
}

export function detectMimeFromBuffer(buf: Buffer): string | null {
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

export function sanitizeStoragePath(relPath: string): string {
  const cleaned = relPath
    .replace(/\\/g, "/")
    .split("/")
    .filter((seg) => seg && seg !== "." && seg !== "..")
    .join("/");
  if (!cleaned) throw new Error("Ruta de almacenamiento inválida");
  return cleaned;
}

function sha256Hex(data: Buffer | string): string {
  return crypto.createHash("sha256").update(data).digest("hex");
}

function hmacSha256(key: Buffer | string, data: string): Buffer {
  return crypto.createHmac("sha256", key).update(data).digest();
}

function encodeS3Path(objectPath: string): string {
  return objectPath
    .split("/")
    .map((seg) => encodeURIComponent(seg))
    .join("/");
}

/** Firma una petición HTTP S3 con AWS Signature V4 (compatible con S3, Cloudflare R2 y MinIO). */
export function signS3Request(params: {
  method: "GET" | "PUT" | "DELETE";
  key: string;
  config: S3Config;
  body?: Buffer;
  contentType?: string;
  now?: Date;
}): { url: string; headers: Record<string, string> } {
  const { method, config, body, contentType } = params;
  const safeKey = sanitizeStoragePath(params.key);
  const now = params.now ?? new Date();

  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
  const dateStamp = amzDate.slice(0, 8);
  const payloadHash = sha256Hex(body ?? Buffer.alloc(0));

  const parsedEndpoint = new URL(config.endpoint);
  let host: string;
  let canonicalUri: string;
  let url: string;

  if (config.forcePathStyle) {
    host = parsedEndpoint.host;
    canonicalUri = `/${encodeURIComponent(config.bucket)}/${encodeS3Path(safeKey)}`;
    url = `${parsedEndpoint.protocol}//${host}${canonicalUri}`;
  } else {
    host = `${config.bucket}.${parsedEndpoint.host}`;
    canonicalUri = `/${encodeS3Path(safeKey)}`;
    url = `${parsedEndpoint.protocol}//${host}${canonicalUri}`;
  }

  const headersToSign: Record<string, string> = {
    host,
    "x-amz-content-sha256": payloadHash,
    "x-amz-date": amzDate,
  };
  if (contentType) {
    headersToSign["content-type"] = contentType;
  }

  const sortedKeys = Object.keys(headersToSign).sort();
  const canonicalHeaders = sortedKeys.map((k) => `${k}:${headersToSign[k]!.trim()}\n`).join("");
  const signedHeaders = sortedKeys.join(";");
  const canonicalRequest = [
    method,
    canonicalUri,
    "",
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join("\n");

  const credentialScope = `${dateStamp}/${config.region}/s3/aws4_request`;
  const stringToSign = [
    "AWS4-HMAC-SHA256",
    amzDate,
    credentialScope,
    sha256Hex(canonicalRequest),
  ].join("\n");

  const kDate = hmacSha256(`AWS4${config.secretAccessKey}`, dateStamp);
  const kRegion = hmacSha256(kDate, config.region);
  const kService = hmacSha256(kRegion, "s3");
  const kSigning = hmacSha256(kService, "aws4_request");
  const signature = hmacSha256(kSigning, stringToSign).toString("hex");

  const authorization = `AWS4-HMAC-SHA256 Credential=${config.accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;

  const outHeaders: Record<string, string> = {
    "x-amz-date": amzDate,
    "x-amz-content-sha256": payloadHash,
    Authorization: authorization,
  };
  if (contentType) outHeaders["Content-Type"] = contentType;

  return { url, headers: outHeaders };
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
  const safeFolder = sanitizeStoragePath(folder);
  const name = `${crypto.randomUUID()}.${ext}`;
  const relPath = `${safeFolder}/${name}`;

  if (getStorageDriver() === "s3") {
    const config = getS3Config();
    const { url, headers } = signS3Request({
      method: "PUT",
      key: relPath,
      config,
      body: buf,
      contentType: detected,
    });
    const res = await fetch(url, {
      method: "PUT",
      headers,
      body: new Uint8Array(buf),
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      throw new Error(`Error al subir archivo a S3 (${res.status}): ${errText.slice(0, 120)}`);
    }
    return { path: relPath, mimeType: detected, size: buf.length };
  }

  const dir = path.join(ROOT, safeFolder);
  if (!dir.startsWith(ROOT)) throw new Error("Carpeta de destino inválida");

  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, name), buf);
  return { path: relPath, mimeType: detected, size: buf.length };
}

export async function readStoredFile(relPath: string): Promise<Buffer> {
  const safeKey = sanitizeStoragePath(relPath);

  if (getStorageDriver() === "s3") {
    const config = getS3Config();
    const { url, headers } = signS3Request({ method: "GET", key: safeKey, config });
    const res = await fetch(url, { method: "GET", headers });
    if (!res.ok) {
      throw new Error(`No se pudo leer el archivo en S3 (${res.status})`);
    }
    return Buffer.from(await res.arrayBuffer());
  }

  const full = path.normalize(path.join(ROOT, safeKey));
  if (!full.startsWith(ROOT)) throw new Error("Ruta inválida");
  return readFile(full);
}

export async function deleteStoredFile(relPath: string): Promise<void> {
  const safeKey = sanitizeStoragePath(relPath);

  if (getStorageDriver() === "s3") {
    const config = getS3Config();
    const { url, headers } = signS3Request({ method: "DELETE", key: safeKey, config });
    await fetch(url, { method: "DELETE", headers }).catch(() => null);
    return;
  }

  const full = path.normalize(path.join(ROOT, safeKey));
  if (!full.startsWith(ROOT)) throw new Error("Ruta inválida");
  await unlink(full).catch(() => null);
}
