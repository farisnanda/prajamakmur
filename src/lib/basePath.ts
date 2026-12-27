const rawBasePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "/prajamakmur";

/**
 * Base path aplikasi (bawaan "/prajamakmur", bisa diatur lewat NEXT_PUBLIC_BASE_PATH,
 * termasuk string kosong "" bila di-deploy di root domain).
 */
export const BASE_PATH =
  rawBasePath === "/" ? "" : rawBasePath.replace(/\/+$/, "");

/** Menambahkan BASE_PATH sekali di depan path relatif yang diawali "/". */
export function withBasePath(path: string): string {
  if (!BASE_PATH || !path.startsWith("/")) return path;
  if (path === BASE_PATH || path.startsWith(`${BASE_PATH}/`)) return path;
  return `${BASE_PATH}${path}`;
}

/** Menghapus awalan BASE_PATH (meski berulang) dari pathname untuk normalisasi redirect. */
export function stripBasePath(pathname: string): string {
  if (!BASE_PATH) return pathname;
  let result = pathname;
  while (result === BASE_PATH || result.startsWith(`${BASE_PATH}/`)) {
    result = result.slice(BASE_PATH.length) || "/";
  }
  return result;
}
