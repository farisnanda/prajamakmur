import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";

/*
 * Every top-level app section must be listed in the proxy matcher, otherwise the login redirect and the
 * "must change password first" gate silently skip it. New public sections go in PUBLIC on purpose.
 */
const PUBLIC = new Set(["api", "berita", "login", "uploads"]);
const APP = join(__dirname, "..", "src", "app");

function topLevelSections(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    if (entry.name.startsWith("(") && entry.name.endsWith(")")) {
      out.push(...topLevelSections(join(dir, entry.name)));
    } else if (!PUBLIC.has(entry.name)) {
      out.push(entry.name);
    }
  }
  return out;
}

describe("proxy matcher", () => {
  it("covers every authenticated top-level route", () => {
    const source = readFileSync(join(__dirname, "..", "src", "proxy.ts"), "utf8");
    const matched = new Set([...source.matchAll(/"\/([a-z-]+)(?:\/:path\*)?"/g)].map((m) => m[1]));
    const sections = topLevelSections(APP);
    const missing = sections.filter((s) => !matched.has(s));
    assert.deepEqual(missing, [], `Tambahkan ke matcher di src/proxy.ts (atau ke PUBLIC bila memang publik): ${missing.join(", ")}`);
  });
});
