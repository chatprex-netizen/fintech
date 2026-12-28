const pen = new Intl.NumberFormat("es-PE", {
  style: "currency",
  currency: "PEN",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const penShort = new Intl.NumberFormat("es-PE", {
  style: "currency",
  currency: "PEN",
  maximumFractionDigits: 0,
});
const num = new Intl.NumberFormat("es-PE");

export function money(v: number | null | undefined) {
  return pen.format(v ?? 0);
}
export function moneyShort(v: number | null | undefined) {
  const n = v ?? 0;
  if (Math.abs(n) >= 1_000_000) return `S/ ${(n / 1_000_000).toFixed(1)} M`;
  if (Math.abs(n) >= 10_000) return `S/ ${(n / 1000).toFixed(1)} mil`;
  return penShort.format(n);
}
export function number(v: number | null | undefined) {
  return num.format(v ?? 0);
}
export function percent(v: number | null | undefined, digits = 1) {
  return `${((v ?? 0) * 100).toFixed(digits)} %`;
}

export function toDate(d: Date | string | null | undefined) {
  if (!d) return null;
  return typeof d === "string" ? new Date(d) : d;
}

export function date(d: Date | string | null | undefined) {
  const x = toDate(d);
  if (!x) return "—";
  return x.toLocaleDateString("es-PE", { day: "2-digit", month: "short", year: "numeric" });
}
export function dateTime(d: Date | string | null | undefined) {
  const x = toDate(d);
  if (!x) return "—";
  return x.toLocaleString("es-PE", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}
export function time(d: Date | string | null | undefined) {
  const x = toDate(d);
  if (!x) return "";
  return x.toLocaleTimeString("es-PE", { hour: "2-digit", minute: "2-digit" });
}

/** "hace 5 min", "hace 2 h", "ayer", "12 dic" */
export function relative(d: Date | string | null | undefined) {
  const x = toDate(d);
  if (!x) return "—";
  const diff = (Date.now() - x.getTime()) / 1000;
  if (diff < 60) return "ahora";
  if (diff < 3600) return `hace ${Math.floor(diff / 60)} min`;
  if (diff < 86400) return `hace ${Math.floor(diff / 3600)} h`;
  if (diff < 172800) return "ayer";
  if (diff < 604800) return `hace ${Math.floor(diff / 86400)} días`;
  return x.toLocaleDateString("es-PE", { day: "2-digit", month: "short" });
}

export function fullName(p: { firstName: string; lastName: string }) {
  return `${p.firstName} ${p.lastName}`.trim();
}

export function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((s) => s[0]!.toUpperCase())
    .join("");
}

/** 51987654321 -> +51 987 654 321 */
export function phone(p: string | null | undefined) {
  if (!p) return "—";
  const d = p.replace(/\D/g, "");
  if (d.startsWith("51") && d.length === 11) {
    return `+51 ${d.slice(2, 5)} ${d.slice(5, 8)} ${d.slice(8)}`;
  }
  return `+${d}`;
}

/** Capitaliza nombres: "JUAN PEREZ" -> "Juan Perez" */
export function titleCase(s: string) {
  return s
    .toLowerCase()
    .replace(/(^|\s|-)(\p{L})/gu, (_m, sep: string, ch: string) => sep + ch.toUpperCase());
}

export function daysBetween(a: Date, b: Date) {
  const ms = startOfDay(b).getTime() - startOfDay(a).getTime();
  return Math.round(ms / 86400000);
}
export function startOfDay(d: Date) {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}
export function addDays(d: Date, days: number) {
  const x = new Date(d);
  x.setDate(x.getDate() + days);
  return x;
}
