// Browser-safe builders for "recent activity" feeds (newest first).
import { decodeBillItems, billProductLabel, isAdvanceApplication, isAdvanceEntry, isReturnEntry, returnLabel, settledBy,
  type FinanceEntry, type FinanceKind, type FinanceParty } from "@/lib/finance";
import type { BankAccount, BankTransaction } from "@/lib/bank-accounts";

export type FinanceActivity = { id: string; date: string; partyId: string; partyName: string; type: string; credit: boolean; ref: string; amount: number; details: string };

const stamp = (e: { date: string; created_at?: string }) => `${e.date}|${e.created_at ?? ""}`;

export function financeActivity(kind: FinanceKind, parties: FinanceParty[], entries: (FinanceEntry & { created_at?: string })[], opts: { limit?: number; includeAdvances?: boolean } = {}): FinanceActivity[] {
  const byId = new Map(parties.filter((p) => p.kind === kind).map((p) => [p.id, p]));
  const isAR = kind === "receivable";
  return entries.filter((e) => byId.has(e.party_id) && (opts.includeAdvances !== false || (!isAdvanceEntry(e) && !isAdvanceApplication(e))))
    .sort((a, b) => stamp(b).localeCompare(stamp(a)))
    .slice(0, opts.limit ?? Infinity)
    .map((e) => {
      const parent = e.parent_id ? entries.find((x) => x.id === e.parent_id) : null;
      const type = e.entry_type === "invoice" ? "Bill" : e.entry_type === "loan" ? "Loan"
        : isReturnEntry(e) ? "Goods return" : isAdvanceApplication(e) ? "Advance applied"
        : isAdvanceEntry(e) ? "Advance" : isAR ? "Payment received" : "Payment made";
      const details = e.entry_type === "invoice" ? (decodeBillItems(e.product_name)?.map((i) => `${i.name} (${i.quantity} × ${i.unitPrice})`).join(", ") ?? billProductLabel(e.product_name)) : isReturnEntry(e) ? returnLabel(e.product_name).split("\n").join(", ") : e.note ?? "";
      return { id: e.id, date: e.date, partyId: e.party_id, partyName: byId.get(e.party_id)!.name, type,
        credit: e.entry_type === "payment", ref: e.po_number ?? parent?.po_number ?? "",
        amount: e.entry_type === "payment" ? settledBy(e) : Number(e.amount), details: details || e.note || "" };
    });
}

export function bankActivity(accounts: BankAccount[], txs: BankTransaction[], limit = Infinity) {
  const byId = new Map(accounts.map((a) => [a.id, a]));
  return txs.filter((t) => byId.has(t.account_id)).sort((a, b) => stamp(b).localeCompare(stamp(a))).slice(0, limit)
    .map((t) => ({ ...t, accountName: byId.get(t.account_id)!.name }));
}
