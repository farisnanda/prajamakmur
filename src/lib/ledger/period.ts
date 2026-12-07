/*
 * Asia/Jakarta (UTC+7, no DST) day boundaries for report dates. Dates arrive as YYYY-MM-DD strings
 * (user query params), so parsing is strict and never throws for bad input: use parseReportDate.
 */
const JAKARTA_OFFSET_MS = 7 * 3600_000;
const DAY_MS = 86_400_000;

/** Strict YYYY-MM-DD (real calendar date) -> UTC midnight of that civil date as ms; null if invalid. */
function civilMs(date: unknown): number | null {
  if (typeof date !== "string") return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const ms = Date.UTC(y, mo - 1, d);
  const check = new Date(ms);
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== mo - 1 || check.getUTCDate() !== d) return null;
  return ms;
}

/** Returns the string when it is a valid YYYY-MM-DD calendar date, else null (safe for user input). */
export function parseReportDate(date: unknown): string | null {
  return civilMs(date) === null ? null : (date as string);
}

/** 00:00:00.000 WIB of that day (as a UTC instant). Throws on an invalid date; validate with parseReportDate first. */
export function jakartaDayStart(date: string): Date {
  const ms = civilMs(date);
  if (ms === null) throw new Error(`Tanggal tidak valid: ${String(date)} (format YYYY-MM-DD)`);
  return new Date(ms - JAKARTA_OFFSET_MS);
}

/** 23:59:59.999 WIB of that day (= 16:59:59.999Z). Throws on an invalid date. */
export function jakartaDayEnd(date: string): Date {
  return new Date(jakartaDayStart(date).getTime() + DAY_MS - 1);
}

/** Today as YYYY-MM-DD in Asia/Jakarta. */
export function todayJakarta(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}

const longDate = new Intl.DateTimeFormat("id-ID", { dateStyle: "long", timeZone: "UTC" });
/** Format a validated YYYY-MM-DD civil date for display (e.g. "31 Januari 2027"). */
export const formatReportDate = (iso: string) => longDate.format(new Date(`${iso}T00:00:00Z`));
