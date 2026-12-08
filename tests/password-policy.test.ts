import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  passwordRulesMessage,
  unmetPasswordRules,
} from "../src/lib/passwordPolicy";

describe("passwordPolicy", () => {
  it("accepts a password with upper, lower, digit, symbol and 8+ characters", () => {
    assert.deepEqual(unmetPasswordRules("Koperasi#2027"), []);
    assert.equal(passwordRulesMessage("Koperasi#2027"), null);
  });

  it("names every rule that is not met", () => {
    const ids = (p: string) => unmetPasswordRules(p).map((r) => r.id);
    assert.deepEqual(ids("abcdefgh"), ["upper", "digit", "symbol"]);
    assert.deepEqual(ids("ABCDEFG1!"), ["lower"]);
    assert.deepEqual(ids("Ab1!"), ["length"]);
    assert.deepEqual(ids("Abcdefg1"), ["symbol"]);
    assert.deepEqual(ids(""), ["length", "upper", "lower", "digit", "symbol"]);
  });

  it("does not count a space or a letter/digit as a symbol", () => {
    assert.ok(unmetPasswordRules("Abcdefg 1").some((r) => r.id === "symbol"));
    assert.ok(unmetPasswordRules("Abcdefg1é").some((r) => r.id === "symbol"));
    assert.ok(!unmetPasswordRules("Abcdefg1_").some((r) => r.id === "symbol")); // underscore is a symbol
  });

  it("builds one readable message", () => {
    assert.equal(
      passwordRulesMessage("abcdefgh"),
      "Kata sandi baru belum memenuhi syarat: ada huruf besar (A-Z), ada angka (0-9), ada simbol, misalnya ! @ # $ %.",
    );
  });
});
