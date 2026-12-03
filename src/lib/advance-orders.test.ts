import { test } from "node:test";
import assert from "node:assert/strict";
import { advanceSummary, encodeOrderItem, isAdvanceParty, encodeAdvancePartyNotes } from "./advance-orders";
import type { FinanceEntry } from "./finance";

const e = (p: Partial<FinanceEntry>): FinanceEntry => ({ id: Math.random().toString(), party_id: "s", entry_type: "invoice", parent_id: null, po_number: null, date: "2026-12-01", product_name: null, amount: 0, discount: 0, tax: 0, note: null, ...p });

test("in ship and arrived reduce the advance; under production does not", () => {
    const entries = [
      e({ entry_type: "payment", amount: 10000 }),
      e({ product_name: encodeOrderItem({ name: "A", quantity: 10, unitPrice: 300, status: "production" }), amount: 3000 }),
      e({ product_name: encodeOrderItem({ name: "B", quantity: 4, unitPrice: 1000, status: "ship" }), amount: 4000 }),
      e({ product_name: encodeOrderItem({ name: "C", quantity: 2, unitPrice: 1000, status: "arrived" }), amount: 2000 }),
    ];
    assert.deepEqual(advanceSummary("s", entries), { advance: 10000, production: 3000, ship: 4000, arrived: 2000, remaining: 4000 });
  });
test("advance parties are marked apart from AR/AP", () => {
    assert.equal(isAdvanceParty({ notes: encodeAdvancePartyNotes("x") }), true);
    assert.equal(isAdvanceParty({ notes: "plain" }), false);
  });

import { decodeOrderItem as dec2, encodeOrderItem as enc2 } from "./advance-orders";
test("product priced in USD keeps its quote and BDT unit price", () => {
  const i = dec2(enc2({ name: "Scale", quantity: 50, unitPrice: 1470, status: "ship", fx: { currency: "USD", foreignUnitPrice: 12, rate: 122.5 } }));
  assert.equal(i?.unitPrice, 1470);
  assert.deepEqual(i?.fx, { currency: "USD", foreignUnitPrice: 12, rate: 122.5 });
});

import { foreignAdvanceSummary } from "./advance-orders";
import { encodeFx, decodeFx } from "./finance";
test("foreign balance = USD advance - in ship - arrived; production separate", () => {
  const entries = [
    e({ entry_type: "payment", amount: 1225000, product_name: encodeFx({ currency: "USD", foreignAmount: 10000, rate: 122.5 }) }),
    e({ product_name: enc2({ name: "A", quantity: 100, unitPrice: 1225, status: "ship", fx: { currency: "USD", foreignUnitPrice: 10, rate: 122.5 } }) }),
    e({ product_name: enc2({ name: "B", quantity: 50, unitPrice: 1225, status: "production", fx: { currency: "USD", foreignUnitPrice: 10, rate: 122.5 } }) }),
  ];
  assert.deepEqual(foreignAdvanceSummary(["s"], entries, decodeFx).USD, { advance: 10000, production: 500, ship: 1000, arrived: 0, remaining: 9000 });
});
