import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { bankActivity, financeActivity } from "./recent-activity";

const parties = [{ id: "c", kind: "receivable" as const, name: "Rahim" }, { id: "v", kind: "payable" as const, name: "Vendor" }];
const base = { po_number: null, product_name: null, discount: 0, tax: 0, note: null, parent_id: null };
const entries = [
  { ...base, id: "1", party_id: "c", entry_type: "invoice" as const, po_number: "PO1", date: "2026-01-01", amount: 500 },
  { ...base, id: "2", party_id: "c", entry_type: "payment" as const, parent_id: "1", date: "2026-01-05", amount: 200, discount: 10 },
  { ...base, id: "3", party_id: "v", entry_type: "invoice" as const, date: "2026-01-09", amount: 900 },
  { ...base, id: "4", party_id: "v", entry_type: "payment" as const, date: "2026-01-10", amount: 50 },
];

describe("recent activity", () => {
  it("lists only the page's kind, newest first, with payment ref from its bill", () => {
    const rows = financeActivity("receivable", parties, entries);
    assert.deepEqual(rows.map((r) => r.id), ["2", "1"]);
    assert.deepEqual([rows[0].type, rows[0].ref, rows[0].amount, rows[0].credit], ["Payment received", "PO1", 210, true]);
  });
  it("can leave advances out", () => {
    assert.deepEqual(financeActivity("payable", parties, entries, { includeAdvances: false }).map((r) => r.id), ["3"]);
  });
  it("bank feed skips accounts the viewer cannot see", () => {
    const acc = [{ id: "a", name: "Cash", account_number: null, bank_name: null, hidden_from_manager: false }];
    const txs = [{ id: "t1", account_id: "a", date: "2026-01-01", direction: "in" as const, amount: 5, note: null, created_at: "" },
      { id: "t2", account_id: "hidden", date: "2026-01-02", direction: "in" as const, amount: 5, note: null, created_at: "" }];
    assert.deepEqual(bankActivity(acc, txs).map((t) => t.id), ["t1"]);
  });
});
