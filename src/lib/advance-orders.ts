// Browser-safe advance-order math. Advance parties live in finance_parties with a marker in notes;
// order lines are invoice entries whose product_name carries a versioned payload with a status.
import type { FinanceEntry, FinanceKind, FinanceParty } from "@/lib/finance";

export const advancePartyPrefix = "stockhub-advance-party-v1:";
export const isAdvanceParty = (p: { notes?: string | null }) => !!p.notes?.startsWith(advancePartyPrefix);
export const encodeAdvancePartyNotes = (notes: string) => advancePartyPrefix + notes;
export const advancePartyNotes = (p: { notes?: string | null }) => (p.notes ?? "").slice(advancePartyPrefix.length);

export type OrderStatus = "production" | "ship" | "arrived";
export const orderStatusLabel: Record<OrderStatus, string> = { production: "Under production", ship: "In ship", arrived: "Arrived" };
/** Optional original quote: unitPrice stays in BDT (= foreignUnitPrice x rate). */
export type OrderFx = { currency: "USD" | "RMB"; foreignUnitPrice: number; rate: number };
export type OrderItem = { name: string; quantity: number; unitPrice: number; status: OrderStatus; fx?: OrderFx };

export function encodeOrderItem(item: OrderItem): string {
  if (!item.name.trim() || !(item.quantity > 0) || !(item.unitPrice >= 0)) throw new Error("Enter a product name, positive quantity and valid price.");
  return JSON.stringify({ type: "stockhub-advance-order", version: 1, ...item, name: item.name.trim() });
}
export function decodeOrderItem(value: string | null): OrderItem | null {
  if (!value) return null;
  try {
    const d = JSON.parse(value);
    return d?.type === "stockhub-advance-order" && d.version === 1 && ["production", "ship", "arrived"].includes(d.status)
      ? { name: String(d.name), quantity: Number(d.quantity), unitPrice: Number(d.unitPrice), status: d.status,
          ...(d.fx && ["USD", "RMB"].includes(d.fx.currency) ? { fx: { currency: d.fx.currency, foreignUnitPrice: Number(d.fx.foreignUnitPrice), rate: Number(d.fx.rate) } } : {}) } : null;
  } catch { return null; }
}
export const orderValue = (i: OrderItem) => Math.round(i.quantity * i.unitPrice * 100) / 100;
const r2 = (n: number) => Math.round(n * 100) / 100;

export type AdvanceSummary = { advance: number; production: number; ship: number; arrived: number; remaining: number };
/** In-ship and arrived goods reduce the advance; under-production goods are only commitments. */
export function advanceSummary(partyId: string, entries: FinanceEntry[]): AdvanceSummary {
  const own = entries.filter((e) => e.party_id === partyId);
  const advance = r2(own.filter((e) => e.entry_type === "payment").reduce((s, e) => s + Number(e.amount), 0));
  const sum = (st: OrderStatus) => r2(own.reduce((s, e) => { const i = decodeOrderItem(e.product_name); return i?.status === st ? s + orderValue(i) : s; }, 0));
  const production = sum("production"), ship = sum("ship"), arrived = sum("arrived");
  return { advance, production, ship, arrived, remaining: r2(advance - ship - arrived) };
}
export function kindAdvanceSummary(kind: FinanceKind, parties: FinanceParty[], entries: FinanceEntry[]): AdvanceSummary {
  const out = { advance: 0, production: 0, ship: 0, arrived: 0, remaining: 0 };
  for (const p of parties) if (p.kind === kind && isAdvanceParty(p)) {
    const s = advanceSummary(p.id, entries);
    (Object.keys(out) as (keyof AdvanceSummary)[]).forEach((k) => { out[k] = r2(out[k] + s[k]); });
  }
  return out;
}

export type ForeignTotals = { advance: number; production: number; ship: number; arrived: number; remaining: number };
/** Per-currency totals from original USD/RMB quotes; BDT-only lines are not counted here. */
export function foreignAdvanceSummary(partyIds: string[], entries: FinanceEntry[], decodeFx: (v: string | null) => { currency: string; foreignAmount: number } | null): Record<string, ForeignTotals> {
  const out: Record<string, ForeignTotals> = {};
  const get = (c: string) => (out[c] ??= { advance: 0, production: 0, ship: 0, arrived: 0, remaining: 0 });
  const ids = new Set(partyIds);
  for (const e of entries) {
    if (!ids.has(e.party_id)) continue;
    if (e.entry_type === "payment") { const fx = decodeFx(e.product_name); if (fx) get(fx.currency).advance += fx.foreignAmount; continue; }
    const i = decodeOrderItem(e.product_name);
    if (i?.fx) get(i.fx.currency)[i.status] += i.quantity * i.fx.foreignUnitPrice;
  }
  for (const t of Object.values(out)) { (Object.keys(t) as (keyof ForeignTotals)[]).forEach((k) => { t[k] = r2(t[k]); }); t.remaining = r2(t.advance - t.ship - t.arrived); }
  return out;
}
