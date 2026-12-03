import { test } from "node:test";
import assert from "node:assert/strict";
import { advanceSummary, encodeOrderItem, isAdvanceParty, encodeAdvancePartyNotes, kindAdvanceSummary } from "./advance-orders";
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

test("combined foreign totals include every advance party and keep currencies separate", () => {
  const entries = [
    e({ entry_type: "payment", amount: 100000, product_name: encodeFx({ currency: "USD", foreignAmount: 1000, rate: 100 }) }),
    e({ product_name: enc2({ name: "USD ship", quantity: 100, unitPrice: 200, status: "ship", fx: { currency: "USD", foreignUnitPrice: 2, rate: 100 } }) }),
    e({ product_name: enc2({ name: "USD production", quantity: 50, unitPrice: 200, status: "production", fx: { currency: "USD", foreignUnitPrice: 2, rate: 100 } }) }),
    e({ product_name: enc2({ name: "USD arrived", quantity: 10, unitPrice: 200, status: "arrived", fx: { currency: "USD", foreignUnitPrice: 2, rate: 100 } }) }),
    e({ party_id: "t", entry_type: "payment", amount: 50000, product_name: encodeFx({ currency: "USD", foreignAmount: 500, rate: 100 }) }),
    e({ party_id: "t", product_name: enc2({ name: "Second USD ship", quantity: 20, unitPrice: 200, status: "ship", fx: { currency: "USD", foreignUnitPrice: 2, rate: 100 } }) }),
    e({ party_id: "t", entry_type: "payment", amount: 12000, product_name: encodeFx({ currency: "RMB", foreignAmount: 800, rate: 15 }) }),
    e({ party_id: "t", product_name: enc2({ name: "RMB ship", quantity: 10, unitPrice: 75, status: "ship", fx: { currency: "RMB", foreignUnitPrice: 5, rate: 15 } }) }),
  ];
  const totals = foreignAdvanceSummary(["s", "t"], entries, decodeFx);
  assert.deepEqual(totals.USD, { advance: 1500, production: 100, ship: 240, arrived: 20, remaining: 1240 });
  assert.deepEqual(totals.RMB, { advance: 800, production: 0, ship: 50, arrived: 0, remaining: 750 });
});

test("combined BDT totals include BDT-only payments and all advance parties", () => {
  const parties = [
    { id: "s", kind: "payable" as const, name: "Supplier S", notes: encodeAdvancePartyNotes("") },
    { id: "t", kind: "payable" as const, name: "Supplier T", notes: encodeAdvancePartyNotes("") },
  ];
  const entries = [
    e({ entry_type: "payment", amount: 7000 }),
    e({ party_id: "t", entry_type: "payment", amount: 5000 }),
    e({ product_name: enc2({ name: "Ship", quantity: 2, unitPrice: 1000, status: "ship" }) }),
    e({ party_id: "t", product_name: enc2({ name: "Production", quantity: 3, unitPrice: 500, status: "production" }) }),
  ];
  assert.deepEqual(kindAdvanceSummary("payable", parties, entries), { advance: 12000, production: 1500, ship: 2000, arrived: 0, remaining: 10000 });
});
