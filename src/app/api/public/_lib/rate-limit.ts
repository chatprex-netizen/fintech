import crypto from "node:crypto";

type Bucket = { timestamps: number[] };

const store = new Map<string, Bucket>();

/**
 * Rate limiter simple en memoria por clave (IP / teléfono).
 * Devuelve { allowed: true } o { allowed: false, retryAfterSec }.
 */
export function checkRateLimit(key: string, max: number, windowMs: number): { allowed: true } | { allowed: false; retryAfterSec: number } {
  const now = Date.now();
  const cutoff = now - windowMs;
  const bucket = store.get(key) ?? { timestamps: [] };
  bucket.timestamps = bucket.timestamps.filter((t) => t > cutoff);

  if (bucket.timestamps.length >= max) {
    const oldest = bucket.timestamps[0] ?? now;
    const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
    store.set(key, bucket);
    return { allowed: false, retryAfterSec };
  }

  bucket.timestamps.push(now);
  store.set(key, bucket);
  return { allowed: true };
}

export function getClientIp(req: Request): string {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  const realIp = req.headers.get("x-real-ip")?.trim();
  return realIp || "unknown";
}

export function hashOtpCode(code: string): string {
  const secret = process.env.AUTH_SECRET || "prestia-otp-fallback-secret";
  return crypto.createHash("sha256").update(`${code}:${secret}`).digest("hex");
}
