/*
 * Password rules for a password the member chooses (first login and later changes).
 * One list drives both the live checklist in the form and the check on the server,
 * so the two can never disagree. To change a rule, edit RULES only.
 */

export type PasswordRule = {
  id: string;
  label: string;
  test: (password: string) => boolean;
};

export const PASSWORD_MIN_LENGTH = 8;

export const PASSWORD_RULES: readonly PasswordRule[] = [
  {
    id: "length",
    label: `Minimal ${PASSWORD_MIN_LENGTH} karakter`,
    test: (p) => p.length >= PASSWORD_MIN_LENGTH,
  },
  {
    id: "upper",
    label: "Ada huruf besar (A-Z)",
    test: (p) => /\p{Lu}/u.test(p),
  },
  {
    id: "lower",
    label: "Ada huruf kecil (a-z)",
    test: (p) => /\p{Ll}/u.test(p),
  },
  { id: "digit", label: "Ada angka (0-9)", test: (p) => /\d/.test(p) },
  {
    id: "symbol",
    label: "Ada simbol, misalnya ! @ # $ %",
    test: (p) => /[^\p{L}\p{N}\s]/u.test(p),
  },
];

/** Rules the password does not meet yet (empty = acceptable). */
export function unmetPasswordRules(password: string): PasswordRule[] {
  return PASSWORD_RULES.filter((rule) => !rule.test(password));
}

/** One sentence for the server error, e.g. "Kata sandi baru harus: ada huruf besar (A-Z), ada simbol...". */
export function passwordRulesMessage(password: string): string | null {
  const unmet = unmetPasswordRules(password);
  if (unmet.length === 0) return null;
  return `Kata sandi baru belum memenuhi syarat: ${unmet.map((r) => r.label.charAt(0).toLowerCase() + r.label.slice(1)).join(", ")}.`;
}
