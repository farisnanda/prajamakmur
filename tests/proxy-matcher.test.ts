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

describe("proxy matcher", () => {
  it("covers every authenticated top-level route", () => {
    const source = readFileSync(join(__dirname, "..", "src", "proxy.ts"), "utf8");
    const matched = new Set([...source.matchAll(/"\/([a-z-]+)(?:\/:path\*)?"/g)].map((m) => m[1]));
    const sections = readdirSync(APP, { withFileTypes: true })
      .filter((e) => e.isDirectory() && !PUBLIC.has(e.name))
      .map((e) => e.name);
    const missing = sections.filter((s) => !matched.has(s));
    assert.deepEqual(missing, [], `Tambahkan ke matcher di src/proxy.ts (atau ke PUBLIC bila memang publik): ${missing.join(", ")}`);
  });
});
