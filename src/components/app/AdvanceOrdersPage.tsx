import * as React from "react";
import { toast } from "sonner";
import { Plus, ArrowLeft, Trash2, Factory, Ship, PackageCheck } from "lucide-react";
import { supabase } from "@/integrations/supabase/custom-client";
import { PageHeader } from "@/components/app/PageHeader";
import { useFinance } from "@/components/app/FinanceLedger";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useAuth } from "@/hooks/use-auth";
import { formatCurrency, formatDate } from "@/lib/format";
import { encodeFx, decodeFx, fxLabel, fxToBdt, type FinanceKind, type ForeignCurrency } from "@/lib/finance";
import {
  advanceSummary, kindAdvanceSummary, decodeOrderItem, encodeOrderItem, encodeAdvancePartyNotes, advancePartyNotes,
  orderStatusLabel, orderValue, foreignAdvanceSummary, type OrderStatus, type AdvanceSummary, type ForeignTotals,
} from "@/lib/advance-orders";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;
const today = () => new Date().toISOString().slice(0, 10);
const statusIcon = { production: Factory, ship: Ship, arrived: PackageCheck };

const fxLines = (f: Record<string, ForeignTotals>, k: keyof ForeignTotals) =>
  Object.entries(f).filter(([, t]) => t[k] !== 0).map(([c, t]) => `${formatCurrency(t[k])} ${c}`);

const sumLines = (pairs: [string, number][]) => {
  const t: Record<string, number> = {};
  for (const [c, v] of pairs) t[c] = (t[c] ?? 0) + v;
  return Object.entries(t).filter(([, v]) => v !== 0).map(([c, v]) => `${formatCurrency(Math.round(v * 100) / 100)} ${c}`);
};

function SummaryCards({ s, f, isAR }: { s: AdvanceSummary; f: Record<string, ForeignTotals>; isAR: boolean }) {
  const main: [string, keyof ForeignTotals][] = [[isAR ? "Balance with customer" : "Balance with supplier", "remaining"], ["Goods in ship", "ship"], ["Goods under production", "production"]];
  const minor: [string, keyof ForeignTotals][] = [[isAR ? "Advance received" : "Advance paid", "advance"], ["Arrived (deducted)", "arrived"]];
  return <div className="mb-4 grid gap-3">
    <div className="grid gap-3 sm:grid-cols-3">{main.map(([t, k]) =>
      <Card key={t}><CardContent className="pt-4"><p className="text-xs text-muted-foreground">{t}</p>
        {fxLines(f, k).map((l) => <p key={l} className="text-lg font-semibold">{l}</p>)}
        <p className={fxLines(f, k).length ? "text-sm text-muted-foreground" : "text-lg font-semibold"}>{formatCurrency(s[k])} BDT</p></CardContent></Card>)}</div>
    <div className="flex flex-wrap gap-4 text-sm text-muted-foreground">{minor.map(([t, k]) => <span key={t}>{t}: <span className="font-medium text-foreground">{[...fxLines(f, k), `${formatCurrency(s[k])} BDT`].join(" · ")}</span></span>)}</div>
  </div>;
}

function Dual({ bdt, lines, bold }: { bdt: number; lines: string[]; bold?: boolean }) {
  return <>{lines.map((l) => <div key={l} className={bold ? "font-semibold" : ""}>{l}</div>)}<div className={lines.length ? "text-xs text-muted-foreground" : bold ? "font-semibold" : ""}>{formatCurrency(bdt)}</div></>;
}

export function AdvanceOrdersPage({ kind }: { kind: FinanceKind }) {
  const { role } = useAuth();
  const { parties, entries, error, reload } = useFinance({ advance: true });
  const isAR = kind === "receivable";
  const who = isAR ? "customer" : "supplier";
  const title = isAR ? "Advance Received" : "Advance Paid";
  const [selected, setSelected] = React.useState<string | null>(null);
  const [partyOpen, setPartyOpen] = React.useState(false);
  const [moneyOpen, setMoneyOpen] = React.useState(false);
  const [itemOpen, setItemOpen] = React.useState(false);
  const [picked, setPicked] = React.useState<Set<string>>(new Set());
  const [busy, setBusy] = React.useState(false);
  if (role && kind === "payable" && role !== "admin") return <><PageHeader title={title} /><Card><CardContent className="pt-6 text-sm text-muted-foreground">This page is available to admin only.</CardContent></Card></>;
  if (error) return <><PageHeader title={title} /><Card><CardContent className="pt-6 text-sm text-muted-foreground">Could not load data. ({error})</CardContent></Card></>;
  const list = parties.filter((p) => p.kind === kind);
  const party = list.find((p) => p.id === selected) ?? null;

  const removeEntry = async (id: string) => {
    if (!confirm("Delete this entry?")) return;
    const { error } = await db.from("finance_entries").delete().eq("id", id);
    if (error) return toast.error(error.message);
    await reload();
  };
  const removeParty = async (id: string, name: string) => {
    if (!confirm(`Delete ${name} with all advances and products?`)) return;
    const { error } = await db.from("finance_parties").delete().eq("id", id);
    if (error) return toast.error(error.message);
    setSelected(null); await reload();
  };

  if (!party) {
    const total = kindAdvanceSummary(kind, list, entries);
    const totalFx = foreignAdvanceSummary(list.map((p) => p.id), entries, decodeFx);
    return <>
      <PageHeader title={title} description={isAR ? "Customers who paid in advance and their ordered products." : "Suppliers you paid in advance and the products you purchase from them."}
        actions={<Button onClick={() => setPartyOpen(true)}><Plus className="mr-1 h-4 w-4" />New {who}</Button>} />
      <SummaryCards s={total} f={totalFx} isAR={isAR} />
      <Card><CardContent className="pt-6"><Table>
        <TableHeader><TableRow><TableHead>Name</TableHead><TableHead className="text-right">Advance</TableHead><TableHead className="text-right">Under production</TableHead><TableHead className="text-right">In ship</TableHead><TableHead className="text-right">Arrived</TableHead><TableHead className="text-right">Remaining</TableHead><TableHead /></TableRow></TableHeader>
        <TableBody>
          {list.length === 0 && <TableRow><TableCell colSpan={7} className="text-center text-sm text-muted-foreground">No {who}s yet. Click “New {who}”.</TableCell></TableRow>}
          {list.map((p) => { const s = advanceSummary(p.id, entries); const f = foreignAdvanceSummary([p.id], entries, decodeFx); return (
            <TableRow key={p.id} className="cursor-pointer" onClick={() => setSelected(p.id)}>
              <TableCell className="font-medium">{p.name}</TableCell>
              <TableCell className="text-right"><Dual bdt={s.advance} lines={fxLines(f, "advance")} /></TableCell>
              <TableCell className="text-right"><Dual bdt={s.production} lines={fxLines(f, "production")} /></TableCell>
              <TableCell className="text-right"><Dual bdt={s.ship} lines={fxLines(f, "ship")} /></TableCell>
              <TableCell className="text-right"><Dual bdt={s.arrived} lines={fxLines(f, "arrived")} /></TableCell>
              <TableCell className="text-right"><Dual bdt={s.remaining} lines={fxLines(f, "remaining")} bold /></TableCell>
              <TableCell className="text-right">{role === "admin" && <Button size="icon" variant="ghost" aria-label={`Delete ${p.name}`} onClick={(ev) => { ev.stopPropagation(); void removeParty(p.id, p.name); }}><Trash2 className="h-4 w-4" /></Button>}</TableCell>
            </TableRow>); })}
        </TableBody>
        {list.length > 0 && <TableFooter><TableRow>
          <TableCell>Total</TableCell>
          <TableCell className="text-right"><Dual bdt={total.advance} lines={fxLines(totalFx, "advance")} bold /></TableCell>
          <TableCell className="text-right"><Dual bdt={total.production} lines={fxLines(totalFx, "production")} bold /></TableCell>
          <TableCell className="text-right"><Dual bdt={total.ship} lines={fxLines(totalFx, "ship")} bold /></TableCell>
          <TableCell className="text-right"><Dual bdt={total.arrived} lines={fxLines(totalFx, "arrived")} bold /></TableCell>
          <TableCell className="text-right"><Dual bdt={total.remaining} lines={fxLines(totalFx, "remaining")} bold /></TableCell>
          <TableCell />
        </TableRow></TableFooter>}
      </Table></CardContent></Card>
      <PartyDialog open={partyOpen} onOpenChange={setPartyOpen} kind={kind} who={who} onSaved={reload} />
    </>;
  }

  const own = entries.filter((e) => e.party_id === party.id);
  const money = own.filter((e) => e.entry_type === "payment");
  const items = own.flatMap((e) => { const i = decodeOrderItem(e.product_name); return i ? [{ e, i }] : []; });
  const setStatus = async (status: OrderStatus) => {
    if (busy || picked.size === 0) return;
    setBusy(true);
    try {
      for (const { e, i } of items.filter((x) => picked.has(x.e.id))) {
        const { error } = await db.from("finance_entries").update({ product_name: encodeOrderItem({ ...i, status }) }).eq("id", e.id);
        if (error) throw error;
      }
      setPicked(new Set()); await reload(); toast.success(`Marked ${orderStatusLabel[status]}`);
    } catch (err) { toast.error(err instanceof Error ? err.message : "Could not update status"); } finally { setBusy(false); }
  };
  return <>
    <Button variant="ghost" className="mb-2" onClick={() => { setSelected(null); setPicked(new Set()); }}><ArrowLeft className="mr-1 h-4 w-4" />Back</Button>
    <PageHeader title={party.name} description={[party.phone, advancePartyNotes(party)].filter(Boolean).join(" · ")}
      actions={<div className="flex gap-2">
        <Button onClick={() => setMoneyOpen(true)}><Plus className="mr-1 h-4 w-4" />{isAR ? "Receive advance" : "Pay advance"}</Button>
        <Button variant="outline" onClick={() => setItemOpen(true)}><Plus className="mr-1 h-4 w-4" />Add product</Button>
      </div>} />
    <SummaryCards s={advanceSummary(party.id, entries)} f={foreignAdvanceSummary([party.id], entries, decodeFx)} isAR={isAR} />
    <Card className="mb-4">
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2"><CardTitle className="text-base">Products</CardTitle>
        <div className="flex flex-wrap gap-2">{(Object.keys(orderStatusLabel) as OrderStatus[]).map((st) => { const I = statusIcon[st]; return (
          <Button key={st} size="sm" variant="outline" disabled={busy || picked.size === 0} onClick={() => void setStatus(st)}><I className="mr-1 h-4 w-4" />Mark {orderStatusLabel[st]}</Button>); })}</div>
      </CardHeader>
      <CardContent><Table>
        <TableHeader><TableRow><TableHead className="w-8" /><TableHead>Date</TableHead><TableHead>Product</TableHead><TableHead className="text-right">Qty</TableHead><TableHead className="text-right">Unit price</TableHead><TableHead className="text-right">Value</TableHead><TableHead>Status</TableHead><TableHead /></TableRow></TableHeader>
        <TableBody>
          {items.length === 0 && <TableRow><TableCell colSpan={8} className="text-center text-sm text-muted-foreground">No products yet.</TableCell></TableRow>}
          {items.map(({ e, i }) => { const I = statusIcon[i.status]; return (
            <TableRow key={e.id}>
              <TableCell><Checkbox aria-label={`Select ${i.name}`} checked={picked.has(e.id)} onCheckedChange={(c) => setPicked((prev) => { const n = new Set(prev); if (c) n.add(e.id); else n.delete(e.id); return n; })} /></TableCell>
              <TableCell>{formatDate(e.date)}</TableCell>
              <TableCell className="font-medium">{i.name}{e.po_number && <span className="ml-1 text-xs text-muted-foreground">({e.po_number})</span>}</TableCell>
              <TableCell className="text-right">{i.quantity}</TableCell>
              <TableCell className="text-right">{formatCurrency(i.unitPrice)}{i.fx && <div className="text-xs text-muted-foreground">{i.fx.foreignUnitPrice} {i.fx.currency} @ {i.fx.rate}</div>}</TableCell>
              <TableCell className="text-right"><Dual bdt={orderValue(i)} lines={i.fx ? [`${formatCurrency(i.quantity * i.fx.foreignUnitPrice)} ${i.fx.currency}`] : []} /></TableCell>
              <TableCell><Badge variant={i.status === "arrived" ? "default" : "secondary"}><I className="mr-1 h-3 w-3" />{orderStatusLabel[i.status]}</Badge></TableCell>
              <TableCell className="text-right">{role === "admin" && <Button size="icon" variant="ghost" aria-label="Delete product" onClick={() => void removeEntry(e.id)}><Trash2 className="h-4 w-4" /></Button>}</TableCell>
            </TableRow>); })}
        </TableBody>
        {items.length > 0 && <TableFooter><TableRow>
          <TableCell colSpan={3}>Total</TableCell>
          <TableCell className="text-right">{items.reduce((t, x) => t + x.i.quantity, 0)}</TableCell>
          <TableCell />
          <TableCell className="text-right"><Dual bdt={items.reduce((t, x) => t + orderValue(x.i), 0)} lines={sumLines(items.flatMap(({ i }) => i.fx ? [[i.fx.currency, i.quantity * i.fx.foreignUnitPrice] as [string, number]] : []))} bold /></TableCell>
          <TableCell colSpan={2} />
        </TableRow></TableFooter>}
        </Table></CardContent>
    </Card>
    <Card>
      <CardHeader><CardTitle className="text-base">{isAR ? "Advances received" : "Advances paid"}</CardTitle></CardHeader>
      <CardContent><Table>
        <TableHeader><TableRow><TableHead>Date</TableHead><TableHead>Currency</TableHead><TableHead>Note</TableHead><TableHead className="text-right">Foreign amount</TableHead><TableHead className="text-right">Amount (BDT)</TableHead><TableHead /></TableRow></TableHeader>
        <TableBody>
          {money.length === 0 && <TableRow><TableCell colSpan={6} className="text-center text-sm text-muted-foreground">No advance recorded yet.</TableCell></TableRow>}
          {money.map((m) => { const fx = decodeFx(m.product_name); return (
            <TableRow key={m.id}><TableCell>{formatDate(m.date)}</TableCell><TableCell>{fx ? fxLabel(fx) : "BDT"}</TableCell><TableCell>{m.note}</TableCell>
              <TableCell className="text-right">{fx ? `${formatCurrency(fx.foreignAmount)} ${fx.currency}` : "—"}</TableCell>
              <TableCell className="text-right">{formatCurrency(Number(m.amount))}</TableCell>
              <TableCell className="text-right">{role === "admin" && <Button size="icon" variant="ghost" aria-label="Delete advance" onClick={() => void removeEntry(m.id)}><Trash2 className="h-4 w-4" /></Button>}</TableCell></TableRow>); })}
        </TableBody>
        {money.length > 0 && <TableFooter><TableRow>
          <TableCell colSpan={3}>Total</TableCell>
          <TableCell className="text-right font-semibold">{sumLines(money.flatMap((m) => { const fx = decodeFx(m.product_name); return fx ? [[fx.currency, fx.foreignAmount] as [string, number]] : []; })).map((l) => <div key={l}>{l}</div>)}</TableCell>
          <TableCell className="text-right font-semibold">{formatCurrency(money.reduce((t, m) => t + Number(m.amount), 0))}</TableCell>
          <TableCell />
        </TableRow></TableFooter>}</Table></CardContent>
    </Card>
    <MoneyDialog open={moneyOpen} onOpenChange={setMoneyOpen} partyId={party.id} isAR={isAR} onSaved={reload} />
    <ItemDialog open={itemOpen} onOpenChange={setItemOpen} partyId={party.id} onSaved={reload} />
  </>;
}

type Dlg = { open: boolean; onOpenChange: (o: boolean) => void; onSaved: () => Promise<void> | void };

function PartyDialog({ open, onOpenChange, kind, who, onSaved }: Dlg & { kind: FinanceKind; who: string }) {
  const [name, setName] = React.useState(""); const [phone, setPhone] = React.useState(""); const [notes, setNotes] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const save = async () => {
    if (!name.trim() || busy) return; setBusy(true);
    const { error } = await db.from("finance_parties").insert({ kind, name: name.trim(), phone: phone.trim() || null, notes: encodeAdvancePartyNotes(notes.trim()) });
    setBusy(false);
    if (error) return toast.error(error.message);
    setName(""); setPhone(""); setNotes(""); onOpenChange(false); await onSaved();
  };
  return <Dialog open={open} onOpenChange={onOpenChange}><DialogContent>
    <DialogHeader><DialogTitle>New {who}</DialogTitle></DialogHeader>
    <div className="grid gap-3">
      <div className="grid gap-1"><Label htmlFor="ap-name">Name</Label><Input id="ap-name" value={name} onChange={(e) => setName(e.target.value)} /></div>
      <div className="grid gap-1"><Label htmlFor="ap-phone">Phone</Label><Input id="ap-phone" value={phone} onChange={(e) => setPhone(e.target.value)} /></div>
      <div className="grid gap-1"><Label htmlFor="ap-notes">Notes</Label><Input id="ap-notes" value={notes} onChange={(e) => setNotes(e.target.value)} /></div>
    </div>
    <DialogFooter><Button onClick={save} disabled={busy || !name.trim()}>{busy ? "Saving…" : "Save"}</Button></DialogFooter>
  </DialogContent></Dialog>;
}

function MoneyDialog({ open, onOpenChange, partyId, isAR, onSaved }: Dlg & { partyId: string; isAR: boolean }) {
  const [date, setDate] = React.useState(today()); const [currency, setCurrency] = React.useState<"BDT" | ForeignCurrency>("BDT");
  const [amount, setAmount] = React.useState(""); const [rate, setRate] = React.useState(""); const [note, setNote] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const bdt = currency === "BDT" ? Number(amount || 0) : fxToBdt(Number(amount || 0), Number(rate || 0));
  const valid = bdt > 0 && Number.isFinite(bdt);
  const save = async () => {
    if (!valid || busy) return; setBusy(true);
    try {
      const product_name = currency === "BDT" ? null : encodeFx({ currency, foreignAmount: Number(amount), rate: Number(rate) });
      const { error } = await db.from("finance_entries").insert({ party_id: partyId, entry_type: "payment", parent_id: null, date, amount: bdt, discount: 0, tax: 0, product_name, note: note.trim() || null });
      if (error) throw error;
      setAmount(""); setRate(""); setNote(""); onOpenChange(false); await onSaved();
    } catch (err) { toast.error(err instanceof Error ? err.message : "Could not save"); } finally { setBusy(false); }
  };
  return <Dialog open={open} onOpenChange={onOpenChange}><DialogContent>
    <DialogHeader><DialogTitle>{isAR ? "Receive advance" : "Pay advance"}</DialogTitle></DialogHeader>
    <div className="grid gap-3">
      <div className="grid gap-1"><Label htmlFor="am-date">Date</Label><Input id="am-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} /></div>
      <div className="grid gap-1"><Label>Currency</Label>
        <Select value={currency} onValueChange={(v) => setCurrency(v as "BDT" | ForeignCurrency)}><SelectTrigger aria-label="Currency"><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem value="BDT">BDT</SelectItem><SelectItem value="USD">USD</SelectItem><SelectItem value="RMB">RMB</SelectItem></SelectContent></Select></div>
      <div className="grid gap-1"><Label htmlFor="am-amount">Amount{currency !== "BDT" ? ` (${currency})` : ""}</Label><Input id="am-amount" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} /></div>
      {currency !== "BDT" && <div className="grid gap-1"><Label htmlFor="am-rate">Conversion rate (BDT per 1 {currency})</Label><Input id="am-rate" inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value)} />
        <p className="text-xs text-muted-foreground">= {formatCurrency(bdt)} BDT</p></div>}
      <div className="grid gap-1"><Label htmlFor="am-note">Note</Label><Input id="am-note" value={note} onChange={(e) => setNote(e.target.value)} /></div>
    </div>
    <DialogFooter><Button onClick={save} disabled={busy || !valid}>{busy ? "Saving…" : "Save"}</Button></DialogFooter>
  </DialogContent></Dialog>;
}

function ItemDialog({ open, onOpenChange, partyId, onSaved }: Dlg & { partyId: string }) {
  const [date, setDate] = React.useState(today()); const [po, setPo] = React.useState("");
  const [name, setName] = React.useState(""); const [qty, setQty] = React.useState(""); const [price, setPrice] = React.useState("");
  const [status, setStatus] = React.useState<OrderStatus>("production"); const [busy, setBusy] = React.useState(false);
  const [currency, setCurrency] = React.useState<"BDT" | ForeignCurrency>("BDT"); const [rate, setRate] = React.useState("");
  const q = Number(qty || 0), fp = Number(price || 0), rt = Number(rate || 0);
  const u = currency === "BDT" ? fp : Math.round(fp * rt * 10000) / 10000;
  const fxOk = currency === "BDT" || rt > 0;
  const valid = !!name.trim() && q > 0 && u >= 0 && fxOk && Number.isFinite(q * u);
  const save = async () => {
    if (!valid || busy) return; setBusy(true);
    try {
      const item = { name, quantity: q, unitPrice: u, status, ...(currency !== "BDT" ? { fx: { currency, foreignUnitPrice: fp, rate: rt } } : {}) };
      const { error } = await db.from("finance_entries").insert({ party_id: partyId, entry_type: "invoice", parent_id: null, po_number: po.trim() || null, date, amount: orderValue(item), discount: 0, tax: 0, product_name: encodeOrderItem(item) });
      if (error) throw error;
      setName(""); setQty(""); setPrice(""); setRate(""); onOpenChange(false); await onSaved();
    } catch (err) { toast.error(err instanceof Error ? err.message : "Could not save"); } finally { setBusy(false); }
  };
  return <Dialog open={open} onOpenChange={onOpenChange}><DialogContent>
    <DialogHeader><DialogTitle>Add product</DialogTitle></DialogHeader>
    <div className="grid gap-3">
      <div className="grid grid-cols-2 gap-3">
        <div className="grid gap-1"><Label htmlFor="ai-date">Date</Label><Input id="ai-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} /></div>
        <div className="grid gap-1"><Label htmlFor="ai-po">PO / Ref</Label><Input id="ai-po" value={po} onChange={(e) => setPo(e.target.value)} /></div>
      </div>
      <div className="grid gap-1"><Label htmlFor="ai-name">Product name</Label><Input id="ai-name" value={name} onChange={(e) => setName(e.target.value)} /></div>
      <div className="grid grid-cols-2 gap-3">
        <div className="grid gap-1"><Label htmlFor="ai-qty">Quantity</Label><Input id="ai-qty" inputMode="decimal" value={qty} onChange={(e) => setQty(e.target.value)} /></div>
        <div className="grid gap-1"><Label htmlFor="ai-price">Unit price ({currency})</Label><Input id="ai-price" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} /></div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="grid gap-1"><Label>Currency</Label>
          <Select value={currency} onValueChange={(v) => setCurrency(v as "BDT" | ForeignCurrency)}><SelectTrigger aria-label="Product currency"><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value="BDT">BDT</SelectItem><SelectItem value="USD">USD</SelectItem><SelectItem value="RMB">RMB</SelectItem></SelectContent></Select></div>
        {currency !== "BDT" && <div className="grid gap-1"><Label htmlFor="ai-rate">Conversion rate (BDT per 1 {currency})</Label><Input id="ai-rate" inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value)} /></div>}
      </div>
      {currency !== "BDT" && <p className="text-xs text-muted-foreground">{q} × {fp} {currency} = {Math.round(q * fp * 100) / 100} {currency} → unit price {formatCurrency(u)} BDT</p>}
      <div className="grid gap-1"><Label>Status</Label>
        <Select value={status} onValueChange={(v) => setStatus(v as OrderStatus)}><SelectTrigger aria-label="Status"><SelectValue /></SelectTrigger>
          <SelectContent>{(Object.keys(orderStatusLabel) as OrderStatus[]).map((s) => <SelectItem key={s} value={s}>{orderStatusLabel[s]}</SelectItem>)}</SelectContent></Select></div>
      <p className="text-sm text-muted-foreground">Value: {formatCurrency(q * u)} BDT</p>
    </div>
    <DialogFooter><Button onClick={save} disabled={busy || !valid}>{busy ? "Saving…" : "Add product"}</Button></DialogFooter>
  </DialogContent></Dialog>;
}
