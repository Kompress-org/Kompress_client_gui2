import test from "node:test";
import assert from "node:assert/strict";
import { loadSource } from "../../../shared/test/loadSource.ts";

const { displayAmount, creditAdvice, refusalAdvice } = loadSource("modules/einvoicing/postman/AccountPanel.tsx") as typeof import("./AccountPanel");

test("credit tokens keep their spelling and only reported warnings prompt a top up", () => {
  assert.equal(displayAmount({ value: { Money: { amount: "10.50", currency: "EUR" } } }), "10.50 EUR");
  assert.equal(displayAmount({ value: { MissingCurrency: "0.0400" } }), "0.0400 (iPoštár did not state the currency)");
  assert.match(displayAmount({ value: { MissingCurrencyCents: "9700" } }), /9700 cents/);
  assert.equal(creditAdvice({ low_credit: null, exhausted: null }), "");
  assert.match(creditAdvice({ low_credit: true, exhausted: false }), /low/);
  assert.match(refusalAdvice(402), /ran out/);
  assert.match(refusalAdvice(403), /permissions/);
  assert.equal(refusalAdvice(500), "");
});
