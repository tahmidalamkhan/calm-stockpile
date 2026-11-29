// Browser-safe AR/AP ledger math (no inventory link).
export type FinanceKind = "receivable" | "payable";
export type FinanceParty = { id: string; kind: FinanceKind; name: string; phone?: string | null; notes?: string | null };

const privacyPrefix = "stockhub-finance-privacy-v1:";
export function financePartyPrivacy(notes?: string | null): { hiddenFromStaff: boolean; notes: string | null } {
  if (!notes?.startsWith(privacyPrefix)) return { hiddenFromStaff: false, notes: notes ?? null };
  try {
    const payload = JSON.parse(notes.slice(privacyPrefix.length));
    // Malformed marked payloads fail closed, matching the database predicate.
    return { hiddenFromStaff: payload?.hiddenFromStaff !== false, notes: typeof payload?.notes === "string" ? payload.notes : null };
  } catch { return { hiddenFromStaff: true, notes: null }; }
}
export function encodeFinancePartyPrivacy(notes: string | null | undefined, hiddenFromStaff: boolean): string {
  return privacyPrefix + JSON.stringify({ hiddenFromStaff, notes: financePartyPrivacy(notes).notes });
}
export const canViewFinanceParty = (party: FinanceParty, role: string | null) =>
  role === "admin" || ((role === "staff" || role === "manager") && !financePartyPrivacy(party.notes).hiddenFromStaff);
export const canViewFinanceTotals = (role: string | null) => role === "admin";
export type FinanceItem = { name: string; quantity: number; unitPrice: number };

export const itemTotal = (item: FinanceItem) => Math.round(item.quantity * item.unitPrice * 100) / 100;
export const billTotal = (items: FinanceItem[]) =>
  Math.round(items.reduce((sum, item) => sum + itemTotal(item), 0) * 100) / 100;

export function validBillItems(items: FinanceItem[]): boolean {
  return items.length > 0 && items.every((item) => item.name.trim().length > 0 &&
    Number.isFinite(item.quantity) && item.quantity > 0 &&
    Number.isFinite(item.unitPrice) && item.unitPrice >= 0) &&
    Number.isFinite(billTotal(items)) && billTotal(items) > 0;
}

/** Versioned payload in the existing text field; legacy product names remain plain text. */
export function encodeBillItems(items: FinanceItem[]): string {
  if (!validBillItems(items)) throw new Error("Enter a product name, positive quantity and valid unit price for every item.");
  return JSON.stringify({ type: "stockhub-bill-items", version: 1,
    items: items.map((item) => ({ ...item, name: item.name.trim() })) });
}

export function decodeBillItems(value: string | null): FinanceItem[] | null {
  if (!value) return null;
  try {
    const data = JSON.parse(value);
    if (data?.type !== "stockhub-bill-items" || data.version !== 1 || !Array.isArray(data.items)) return null;
    if (!data.items.every((item: FinanceItem) => item && typeof item.name === "string" &&
      typeof item.quantity === "number" && typeof item.unitPrice === "number") || !validBillItems(data.items)) return null;
    return data.items;
  } catch { return null; }
}

export function billProductLabel(value: string | null): string {
  return decodeBillItems(value)?.map((item) => item.name).join(", ") ?? value ?? "";
}
/** Goods returns are stored as settlement entries carrying a versioned return payload. */
export type ReturnItem = FinanceItem & { lineIndex: number };
export function encodeReturnItems(items: ReturnItem[]): string {
  const valid = items.filter((i) => i.quantity > 0);
  if (!valid.length || !valid.every((i) => Number.isFinite(i.quantity) && i.unitPrice >= 0)) throw new Error("Enter a returned quantity for at least one item.");
  return JSON.stringify({ type: "stockhub-return-items", version: 1, items: valid });
}
export function decodeReturnItems(value: string | null): ReturnItem[] | null {
  if (!value) return null;
  try {
    const data = JSON.parse(value);
    return data?.type === "stockhub-return-items" && data.version === 1 && Array.isArray(data.items) ? data.items : null;
  } catch { return null; }
}
export const isReturnEntry = (e: { entry_type: string; product_name: string | null }) =>
  e.entry_type === "payment" && decodeReturnItems(e.product_name) !== null;
/** Units of each bill line already returned. */
export function returnedQuantities(billId: string, entries: FinanceEntry[]): Record<number, number> {
  const out: Record<number, number> = {};
  for (const e of entries) if (e.parent_id === billId) for (const i of decodeReturnItems(e.product_name) ?? []) out[i.lineIndex] = (out[i.lineIndex] ?? 0) + i.quantity;
  return out;
}
export const returnLabel = (value: string | null) =>
  (decodeReturnItems(value) ?? []).map((i) => `${i.name} — ${i.quantity} × ${i.unitPrice.toFixed(2)} = ${itemTotal(i).toFixed(2)}`).join("\n");

export type FinanceEntry = {
  id: string;
  party_id: string;
  entry_type: "invoice" | "loan" | "payment";
  parent_id: string | null;
  po_number: string | null;
  date: string;
  product_name: string | null;
  amount: number;
  discount: number;
  tax: number;
  note: string | null;
};

/** Amount a settlement clears: cash paid + discount + VAT/tax deducted. */
export const settledBy = (p: FinanceEntry) =>
  Number(p.amount) + Number(p.discount) + Number(p.tax);

export type PaymentAllocation = { chargeId: string; amount: number; discount: number; tax: number };

/** Totals for a combined payment spread across one or more bills. */
export function paymentAllocationTotals(allocations: PaymentAllocation[]) {
  const sum = (pick: (a: PaymentAllocation) => number) =>
    Math.round(allocations.reduce((total, allocation) => total + pick(allocation), 0) * 100) / 100;
  const amount = sum((a) => a.amount);
  const discount = sum((a) => a.discount);
  const tax = sum((a) => a.tax);
  return { amount, discount, tax, cleared: Math.round((amount + discount + tax) * 100) / 100 };
}

/** Each selected bill must have a positive settlement no greater than its own remaining due. */
export function validPaymentAllocations(allocations: PaymentAllocation[], charges: { id: string; due: number }[]): boolean {
  if (!allocations.length) return false;
  const seen = new Set<string>();
  return allocations.every((allocation) => {
    const charge = charges.find((item) => item.id === allocation.chargeId);
    const values = [allocation.amount, allocation.discount, allocation.tax];
    const cleared = allocation.amount + allocation.discount + allocation.tax;
    if (!charge || seen.has(allocation.chargeId)) return false;
    seen.add(allocation.chargeId);
    return values.every((value) => Number.isFinite(value) && value >= 0) && cleared > 0 && cleared <= charge.due + 0.001;
  });
}

export function openBalance(charge: FinanceEntry, entries: FinanceEntry[]): number {
  const settled = entries
    .filter((e) => e.entry_type === "payment" && e.parent_id === charge.id)
    .reduce((s, e) => s + settledBy(e), 0);
  return Math.round((Number(charge.amount) - settled) * 100) / 100;
}

export function partyBalance(partyId: string, entries: FinanceEntry[]): number {
  const own = entries.filter((e) => e.party_id === partyId);
  const open = own.filter((e) => e.entry_type !== "payment").reduce((s, c) => s + openBalance(c, own), 0);
  // Unapplied advance / on-account credit reduces the overall balance (can go into credit).
  const advances = own.filter(isAdvanceEntry).reduce((s, e) => s + advanceRemaining(e, own), 0);
  return Math.round((open - advances) * 100) / 100;
}
/** Bills/loans still due, ignoring unapplied advance credit. */
export function partyBillsDue(partyId: string, entries: FinanceEntry[]): number {
  const own = entries.filter((e) => e.party_id === partyId);
  return Math.round(own.filter((e) => e.entry_type !== "payment").reduce((s, c) => s + openBalance(c, own), 0) * 100) / 100;
}
export const isAdvanceEntry = (e: FinanceEntry) => e.entry_type === "payment" && !e.parent_id;

/** Applying an advance to a bill is a settlement carrying the advance id; it moves credit, not cash. */
export function encodeAdvanceApplication(advanceId: string): string {
  return JSON.stringify({ type: "stockhub-advance-apply", version: 1, advanceId });
}
export function advanceApplicationSource(value: string | null): string | null {
  if (!value) return null;
  try {
    const data = JSON.parse(value);
    return data?.type === "stockhub-advance-apply" && data.version === 1 && typeof data.advanceId === "string" ? data.advanceId : null;
  } catch { return null; }
}
export const isAdvanceApplication = (e: FinanceEntry) =>
  e.entry_type === "payment" && !!e.parent_id && advanceApplicationSource(e.product_name) !== null;
export function advanceRemaining(advance: FinanceEntry, entries: FinanceEntry[]): number {
  const applied = entries.filter((e) => e.entry_type === "payment" && advanceApplicationSource(e.product_name) === advance.id)
    .reduce((s, e) => s + settledBy(e), 0);
  return Math.round((settledBy(advance) - applied) * 100) / 100;
}
/** Total credit held: sum of parties of a kind whose balance is negative (advance not yet absorbed by goods). */
export function kindAdvanceTotal(kind: FinanceKind, parties: FinanceParty[], entries: FinanceEntry[]) {
  return Math.round(parties.filter((p) => p.kind === kind)
    .reduce((s, p) => s + Math.max(0, -partyBalance(p.id, entries)), 0) * 100) / 100;
}

/** Foreign-currency payment details kept with the BDT entry. */
export type ForeignCurrency = "USD" | "RMB";
export type FxDetails = { currency: ForeignCurrency; foreignAmount: number; rate: number };
export const fxToBdt = (foreignAmount: number, rate: number) => Math.round(foreignAmount * rate * 100) / 100;
export function encodeFx(fx: FxDetails): string {
  if (!(fx.foreignAmount > 0) || !(fx.rate > 0) || !["USD", "RMB"].includes(fx.currency)) throw new Error("Enter a positive foreign amount and conversion rate.");
  return JSON.stringify({ type: "stockhub-fx", version: 1, ...fx });
}
export function decodeFx(value: string | null): FxDetails | null {
  if (!value) return null;
  try {
    const d = JSON.parse(value);
    return d?.type === "stockhub-fx" && d.version === 1 && (d.currency === "USD" || d.currency === "RMB") &&
      typeof d.foreignAmount === "number" && typeof d.rate === "number" ? { currency: d.currency, foreignAmount: d.foreignAmount, rate: d.rate } : null;
  } catch { return null; }
}
export const fxLabel = (fx: FxDetails) =>
  `${fx.currency === "USD" ? "$" : "¥"}${fx.foreignAmount.toFixed(2)} ${fx.currency} @ ${fx.rate}`;
/** Supplier advances are admin-only; customer advances are visible to every role. */
export const canViewAdvances = (kind: FinanceKind, role: string | null) => kind === "receivable" || role === "admin";

export function kindTotal(kind: FinanceKind, parties: FinanceParty[], entries: FinanceEntry[]) {
  return parties
    .filter((p) => p.kind === kind)
    .reduce((s, p) => s + partyBalance(p.id, entries), 0);
}
