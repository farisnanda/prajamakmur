const idrFormatter = new Intl.NumberFormat("id-ID", {
  style: "currency",
  currency: "IDR",
  maximumFractionDigits: 0,
});

const idrDecimalFormatter = new Intl.NumberFormat("id-ID", {
  style: "currency",
  currency: "IDR",
  maximumFractionDigits: 2,
});

const idrExactFormatter = new Intl.NumberFormat("id-ID", {
  style: "currency",
  currency: "IDR",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const numberFormatter = new Intl.NumberFormat("id-ID");

const dateShortFormatter = new Intl.DateTimeFormat("id-ID");

const dateMediumFormatter = new Intl.DateTimeFormat("id-ID", {
  dateStyle: "medium",
});

const dateLongFormatter = new Intl.DateTimeFormat("id-ID", {
  dateStyle: "long",
});

const dateTimeFormatter = new Intl.DateTimeFormat("id-ID", {
  dateStyle: "medium",
  timeStyle: "short",
});

const monthShortFormatter = new Intl.DateTimeFormat("id-ID", {
  month: "short",
});

const monthYearFormatter = new Intl.DateTimeFormat("id-ID", {
  month: "long",
  year: "numeric",
});

const monthYearShortFormatter = new Intl.DateTimeFormat("id-ID", {
  month: "short",
  year: "numeric",
});

const periodYmFormatter = new Intl.DateTimeFormat("sv-SE", {
  year: "numeric",
  month: "2-digit",
});

/** Format angka sebagai Rupiah standar lokal id-ID (contoh: "Rp 1.000.000"). */
export function formatRupiah(value: number): string {
  return idrFormatter.format(value);
}

/** Format angka sebagai Rupiah hingga 2 desimal bila ada sen. */
export function formatRupiahDecimal(value: number): string {
  return idrDecimalFormatter.format(value);
}

/** Format angka sebagai Rupiah tepat 2 desimal. */
export function formatRupiahExact(value: number): string {
  return idrExactFormatter.format(value);
}

/** Format angka sebagai Rupiah ringkas tanpa spasi (contoh: "Rp1.000.000" atau "-Rp1.000.000"). */
export function formatRupiahCompact(value: number): string {
  const rounded = Math.round(value);
  return `${rounded < 0 ? "-" : ""}Rp${numberFormatter.format(Math.abs(rounded))}`;
}

/** Format angka ribuan lokal id-ID tanpa simbol mata uang (contoh: "1.000.000"). */
export function formatNumber(value: number): string {
  return numberFormatter.format(value);
}

/** Format tanggal singkat dd/mm/yyyy lokal id-ID. */
export function formatDateShort(
  value: Date | null | undefined,
  fallback = "-",
): string {
  return value ? dateShortFormatter.format(value) : fallback;
}

/** Format tanggal medium lokal id-ID (contoh: "27 Des 2026"). */
export function formatDate(
  value: Date | null | undefined,
  fallback = "-",
): string {
  return value ? dateMediumFormatter.format(value) : fallback;
}

/** Format tanggal panjang lokal id-ID (contoh: "27 Desember 2026"). */
export function formatDateLong(
  value: Date | null | undefined,
  fallback = "-",
): string {
  return value ? dateLongFormatter.format(value) : fallback;
}

/** Format tanggal dan waktu singkat lokal id-ID. */
export function formatDateTime(
  value: Date | null | undefined,
  fallback = "-",
): string {
  return value ? dateTimeFormatter.format(value) : fallback;
}

/** Nama bulan singkat lokal id-ID (contoh: "Des"). */
export function formatMonthShort(value: Date): string {
  return monthShortFormatter.format(value);
}

/** Nama bulan penuh + tahun lokal id-ID (contoh: "Desember 2026"). */
export function formatMonthYear(value: Date): string {
  return monthYearFormatter.format(value);
}

/** Nama bulan singkat + tahun lokal id-ID (contoh: "Des 2026"). */
export function formatMonthYearShort(value: Date): string {
  return monthYearShortFormatter.format(value);
}

/** Periode YYYY-MM dari Date (zona waktu runtime). */
export function formatPeriodYM(value: Date): string {
  return periodYmFormatter.format(value);
}

/** Tanggal hari ini (zona waktu server) sebagai YYYY-MM-DD. */
export function localToday(now = new Date()): string {
  return new Date(now.getTime() - now.getTimezoneOffset() * 60_000)
    .toISOString()
    .slice(0, 10);
}
