/*
 * Money formatting from the exact decimal string (never through a float): "." thousands, "," decimal,
 * cents only when present, negatives in parentheses, zero (incl. negative zero) as "0".
 */
type Money = { toFixed(dp: number): string } | number;

export function formatRp(v: Money): string {
  const fixed = v.toFixed(2); // Decimal.toFixed and Number.toFixed both give a plain decimal string
  const negative = fixed.startsWith("-");
  const [int, frac] = (negative ? fixed.slice(1) : fixed).split(".");
  const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  const text = frac === "00" || frac === undefined ? grouped : `${grouped},${frac}`;
  const zero = /^0+$/.test(int) && (frac === undefined || /^0+$/.test(frac));
  return negative && !zero ? `(${text})` : text;
}
