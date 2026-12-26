import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { DEFAULT_ACCOUNTS, DEFAULT_RULES, type PostingRuleDef } from "../src/server/ledger/defaults";
import { canDeactivate, validateRule } from "../src/server/ledger/config";

const allActive = DEFAULT_ACCOUNTS.map((a) => ({ code: a.code, isActive: true }));

describe("canDeactivate", () => {
  it("refuses an account used by a rule", () => {
    const r = canDeactivate("1103", DEFAULT_RULES);
    assert.equal(r.ok, false);
    assert.ok(r.reason);
  });
  it("allows an account no rule uses", () => {
    assert.equal(canDeactivate("1105", DEFAULT_RULES).ok, true);
  });
});

describe("validateRule", () => {
  it("passes every default rule with all accounts active", () => {
    for (const rule of DEFAULT_RULES) assert.deepEqual(validateRule(rule, allActive), [], rule.eventType);
  });
  it("reports one problem for an inactive account, naming the code", () => {
    const accounts = allActive.map((a) => (a.code === "3101" ? { ...a, isActive: false } : a));
    const rule = DEFAULT_RULES.find((r) => r.eventType === "SETORAN_POKOK")!;
    const problems = validateRule(rule, accounts);
    assert.equal(problems.length, 1);
    assert.match(problems[0], /3101/);
  });
  it("reports a missing account", () => {
    const rule: PostingRuleDef = {
      ...DEFAULT_RULES[0],
      lines: [
        { side: "DEBIT", account: "9999", amountKey: "total" },
        { side: "CREDIT", account: "KAS", amountKey: "total" },
      ],
    };
    const problems = validateRule(rule, allActive);
    assert.equal(problems.length, 1);
    assert.match(problems[0], /9999/);
  });
  it("reports unbalanced lines", () => {
    const rule: PostingRuleDef = {
      eventType: "ANGSURAN",
      cashFlowCategory: "OPERASI",
      lines: [
        { side: "DEBIT", account: "KAS", amountKey: "total" },
        { side: "CREDIT", account: "1103", amountKey: "pokok" },
      ],
    };
    assert.ok(validateRule(rule, allActive).length >= 1);
  });
  it("requires at least one debit and one credit line", () => {
    const rule: PostingRuleDef = {
      eventType: "SETORAN_POKOK",
      cashFlowCategory: "PENDANAAN",
      lines: [{ side: "DEBIT", account: "KAS", amountKey: "total" }],
    };
    assert.ok(validateRule(rule, allActive).length >= 1);
  });
});
