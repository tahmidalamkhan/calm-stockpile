import { test } from "node:test";
import assert from "node:assert/strict";
import { openBalance, partyBalance, kindTotal, billTotal, itemTotal, validBillItems, encodeBillItems, decodeBillItems, billProductLabel, encodeFinancePartyPrivacy, financePartyPrivacy, canViewFinanceParty, canViewFinanceTotals, paymentAllocationTotals, validPaymentAllocations, encodeFx, decodeFx, fxToBdt, encodeAdvanceApplication, advanceRemaining, kindAdvanceTotal, canViewAdvances, type FinanceEntry } from "./finance";

const e = (o: Partial<FinanceEntry>): FinanceEntry => ({
  id: "x", party_id: "p1", entry_type: "invoice", parent_id: null, po_number: null,
  date: "2026-10-27", product_name: null, amount: 0, discount: 0, tax: 0, note: null, ...o,
});

const entries = [
  e({ id: "inv1", amount: 10000, po_number: "PO-1" }),
  e({ id: "pay1", entry_type: "payment", parent_id: "inv1", amount: 8500, discount: 500, tax: 500 }),
  e({ id: "loan1", entry_type: "loan", amount: 2000 }),
];

test("payment with discount and VAT deduction reduces that PO only", () => {
  assert.equal(openBalance(entries[0], entries), 500);
  assert.equal(openBalance(entries[2], entries), 2000);
});

test("party balance includes loans", () => {
  assert.equal(partyBalance("p1", entries), 2500);
});

test("totals only count parties of that kind", () => {
  const parties = [
    { id: "p1", kind: "receivable" as const, name: "A" },
    { id: "p2", kind: "payable" as const, name: "B" },
  ];
  assert.equal(kindTotal("receivable", parties, entries), 2500);
  assert.equal(kindTotal("payable", parties, entries), 0);
});

const items = [{ name: "Motor", quantity: 2, unitPrice: 100 }, { name: "Wheel", quantity: 3, unitPrice: 50 }];
test("hidden AR customers and AP vendors are visible only to admins", () => {
  for (const kind of ["receivable", "payable"] as const) {
    const party = { id: "private", name: "Private recipient", kind, notes: encodeFinancePartyPrivacy("Existing note", true) };
    assert.equal(canViewFinanceParty(party, "admin"), true);
    assert.equal(canViewFinanceParty(party, "staff"), false);
    assert.equal(canViewFinanceParty(party, null), false);
    assert.equal(canViewFinanceParty({ ...party, notes: encodeFinancePartyPrivacy(party.notes, false) }, "staff"), true);
    assert.equal(financePartyPrivacy(party.notes).notes, "Existing note");
  }
});
test("legacy notes stay visible to staff and malformed privacy payloads fail closed", () => {
  assert.deepEqual(financePartyPrivacy("Call next week"), { hiddenFromStaff: false, notes: "Call next week" });
  assert.equal(financePartyPrivacy("stockhub-finance-privacy-v1:broken").hiddenFromStaff, true);
  assert.equal(financePartyPrivacy('stockhub-finance-privacy-v1:{"hiddenFromStaff":"false"}').hiddenFromStaff, true);
});
test("staff never receive bottom aggregate balance totals", () => {
  assert.equal(canViewFinanceTotals("staff"), false);
  assert.equal(canViewFinanceTotals(null), false);
  assert.equal(canViewFinanceTotals("admin"), true);
});
test("multiple manual products calculate a single PO total", () => {
  assert.equal(billTotal(items), 350);
  assert.equal(itemTotal({ name: "Part", quantity: 3, unitPrice: 0.1 }), 0.3);
});
test("multi-product bills round-trip through the existing field", () => {
  assert.deepEqual(decodeBillItems(encodeBillItems(items)), items);
  assert.equal(billProductLabel(encodeBillItems(items)), "Motor, Wheel");
});
test("legacy single-product entries remain readable", () => {
  assert.equal(decodeBillItems("Original motor"), null);
  assert.equal(billProductLabel("Original motor"), "Original motor");
  assert.equal(decodeBillItems('{"type":"stockhub-bill-items","version":1,"items":[null]}'), null);
});
test("incomplete or invalid product lines cannot be saved", () => {
  for (const bad of [[], [{ name: "", quantity: 1, unitPrice: 50 }], [{ name: "Part", quantity: 0, unitPrice: 50 }], [{ name: "Part", quantity: 1, unitPrice: -1 }], [{ name: "Part", quantity: NaN, unitPrice: 50 }], [{ name: "Part", quantity: 1, unitPrice: Infinity }]]) {
    assert.equal(validBillItems(bad), false);
    assert.throws(() => encodeBillItems(bad));
  }
});
test("settlements reduce the complete multi-product PO without affecting another PO", () => {
  const bill = e({ id: "multi", amount: billTotal(items), product_name: encodeBillItems(items) });
  const other = e({ id: "other", amount: 100 });
  const payment = e({ entry_type: "payment", parent_id: "multi", amount: 200, discount: 25, tax: 25 });
  assert.equal(openBalance(bill, [bill, other, payment]), 100);
  assert.equal(openBalance(other, [bill, other, payment]), 100);
});

test("opening due of 10000 gives balance 10000", () => {
  assert.equal(partyBalance("p", [e({ id: "o", party_id: "p", entry_type: "invoice", po_number: "OPENING", amount: 10000 })]), 10000);
});
test("opening advance of 5000 gives credit -5000", () => {
  assert.equal(partyBalance("p", [e({ id: "a", party_id: "p", entry_type: "payment", parent_id: null, amount: 5000 })]), -5000);
});
test("advance 3000 then bill 8000 leaves 5000 due", () => {
  assert.equal(partyBalance("p", [
    e({ id: "a", party_id: "p", entry_type: "payment", parent_id: null, amount: 3000 }),
    e({ id: "b", party_id: "p", entry_type: "invoice", amount: 8000 }),
  ]), 5000);
});

test("one combined payment clears the entered amount, discount and tax on each selected bill", () => {
  const first = e({ id: "bill-a", amount: 1000, po_number: "PO-A" });
  const second = e({ id: "bill-b", amount: 500, po_number: "PO-B" });
  const allocations = [
    { chargeId: "bill-a", amount: 600, discount: 50, tax: 50 },
    { chargeId: "bill-b", amount: 300, discount: 0, tax: 0 },
  ];
  assert.equal(validPaymentAllocations(allocations, [{ id: "bill-a", due: 1000 }, { id: "bill-b", due: 500 }]), true);
  assert.deepEqual(paymentAllocationTotals(allocations), { amount: 900, discount: 50, tax: 50, cleared: 1000 });
  const payments = allocations.map((allocation, index) => e({
    id: `combined-${index}`, entry_type: "payment", parent_id: allocation.chargeId,
    amount: allocation.amount, discount: allocation.discount, tax: allocation.tax,
  }));
  assert.equal(openBalance(first, [first, second, ...payments]), 300);
  assert.equal(openBalance(second, [first, second, ...payments]), 200);
  assert.equal(partyBalance("p1", [first, second, ...payments]), 500);
});

test("combined payments reject overpayment, duplicate bills and invalid amounts", () => {
  const dues = [{ id: "bill-a", due: 300 }, { id: "bill-b", due: 200 }];
  assert.equal(validPaymentAllocations([], dues), false);
  assert.equal(validPaymentAllocations([{ chargeId: "bill-a", amount: 301, discount: 0, tax: 0 }], dues), false);
  assert.equal(validPaymentAllocations([{ chargeId: "bill-a", amount: 200, discount: 50, tax: 50 }], dues), true);
  assert.equal(validPaymentAllocations([{ chargeId: "bill-a", amount: -1, discount: 0, tax: 0 }], dues), false);
  assert.equal(validPaymentAllocations([{ chargeId: "bill-a", amount: NaN, discount: 0, tax: 0 }], dues), false);
  assert.equal(validPaymentAllocations([
    { chargeId: "bill-a", amount: 100, discount: 0, tax: 0 },
    { chargeId: "bill-a", amount: 100, discount: 0, tax: 0 },
  ], dues), false);
});


  const base = { party_id: "s1", po_number: null, discount: 0, tax: 0, note: null };
  const adv = { ...base, id: "a1", entry_type: "payment" as const, parent_id: null, date: "2026-01-01", product_name: encodeFx({ currency: "USD", foreignAmount: 100, rate: 120 }), amount: fxToBdt(100, 120) };
  const bill = { ...base, id: "b1", entry_type: "invoice" as const, parent_id: null, date: "2026-01-05", product_name: null, amount: 7000 };
  const applied = { ...base, id: "p1", entry_type: "payment" as const, parent_id: "b1", date: "2026-01-06", product_name: encodeAdvanceApplication("a1"), amount: 7000 };
  const parties = [{ id: "s1", kind: "payable" as const, name: "China supplier" }];

  test("USD advance converts at the chosen rate", () => {
    assert.equal(adv.amount, 12000);
    assert.deepEqual(decodeFx(adv.product_name), { currency: "USD", foreignAmount: 100, rate: 120 });
  });
  test("applying advance to received goods keeps leftover advance as balance", () => {
    const entries = [adv, bill, applied];
    assert.equal(advanceRemaining(adv, entries), 5000);
    assert.equal(openBalance(bill, entries), 0);
    assert.equal(partyBalance("s1", entries), -5000);
    assert.equal(kindAdvanceTotal("payable", parties, entries), 5000);
  });
  test("supplier advances are admin-only, customer advances visible to all", () => {
    assert.equal(canViewAdvances("payable", "staff"), false);
    assert.equal(canViewAdvances("payable", "manager"), false);
    assert.equal(canViewAdvances("payable", "admin"), true);
    assert.equal(canViewAdvances("receivable", "staff"), true);
  });

