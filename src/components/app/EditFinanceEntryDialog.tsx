import * as React from "react";
import { toast } from "sonner";
import { Plus, Trash2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/custom-client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { formatCurrency } from "@/lib/format";
import { billTotal, decodeBillItems, encodeBillItems, isReturnEntry, validBillItems, type FinanceEntry } from "@/lib/finance";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;
const num = (v: string) => (v.trim() === "" ? 0 : Number(v));
type Line = { id: string; name: string; quantity: string; unitPrice: string };

/** Admin-only editor for an existing AR/AP bill, loan, payment or return. */
export function EditFinanceEntryDialog({ entry, onClose, onSaved }: { entry: FinanceEntry; onClose: () => void; onSaved: () => void | Promise<void> }) {
  const isReturn = isReturnEntry(entry);
  const isPayment = entry.entry_type === "payment";
  const decoded = entry.entry_type === "invoice" ? decodeBillItems(entry.product_name) : null;
  const isBill = entry.entry_type === "invoice";
  const [date, setDate] = React.useState(String(entry.date).slice(0, 10));
  const [po, setPo] = React.useState(entry.po_number ?? "");
  const [note, setNote] = React.useState(entry.note ?? "");
  const [amount, setAmount] = React.useState(String(Number(entry.amount)));
  const [discount, setDiscount] = React.useState(String(Number(entry.discount)));
  const [tax, setTax] = React.useState(String(Number(entry.tax)));
  const [lines, setLines] = React.useState<Line[]>(() =>
    (decoded ?? (isBill ? [{ name: entry.product_name || entry.po_number || "Item", quantity: 1, unitPrice: Number(entry.amount) }] : []))
      .map((i) => ({ id: crypto.randomUUID(), name: i.name, quantity: String(i.quantity), unitPrice: String(i.unitPrice) })));
  const [busy, setBusy] = React.useState(false);
  const items = lines.map((l) => ({ name: l.name, quantity: num(l.quantity), unitPrice: num(l.unitPrice) }));
  const nums = isPayment && !isReturn ? [amount, discount, tax] : isBill ? [] : isReturn ? [] : [amount];
  const invalid = !date || (isBill && !validBillItems(items)) || nums.some((v) => Number.isNaN(num(v)) || num(v) < 0)
    || (!isBill && !isReturn && num(amount) + (isPayment ? num(discount) + num(tax) : 0) <= 0);
  const update = (id: string, f: keyof Omit<Line, "id">, v: string) => setLines((p) => p.map((l) => (l.id === id ? { ...l, [f]: v } : l)));

  const save = async () => {
    if (invalid || busy) return;
    setBusy(true);
    const patch: Record<string, unknown> = { date, note: note.trim() || null };
    if (!isPayment) patch["po_number"] = po.trim() || null;
    if (isBill) { patch["product_name"] = encodeBillItems(items); patch["amount"] = billTotal(items); }
    else if (entry.entry_type === "loan") patch["amount"] = num(amount);
    else if (!isReturn) { patch["amount"] = num(amount); patch["discount"] = num(discount); patch["tax"] = num(tax); }
    const { error } = await db.from("finance_entries").update(patch).eq("id", entry.id);
    setBusy(false);
    if (error) return toast.error(error.message);
    toast.success("Entry updated");
    onClose(); await onSaved();
  };

  return (
    <Dialog open onOpenChange={(o) => { if (!o && !busy) onClose(); }}>
      <DialogContent className="max-h-[90dvh] w-[calc(100%-2rem)] overflow-y-auto sm:max-w-3xl">
        <DialogHeader><DialogTitle>Edit {isReturn ? "return" : isPayment ? "payment" : isBill ? "bill" : "loan"}</DialogTitle></DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <div><Label>Date</Label><Input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></div>
          {!isPayment && <div><Label>PO number</Label><Input value={po} onChange={(e) => setPo(e.target.value)} /></div>}
          {entry.entry_type === "loan" && <div><Label>Amount</Label><Input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} /></div>}
          {isPayment && !isReturn && <>
            <div><Label>Amount paid</Label><Input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} /></div>
            <div><Label>Discount</Label><Input inputMode="decimal" value={discount} onChange={(e) => setDiscount(e.target.value)} /></div>
            <div><Label>VAT / Tax deducted</Label><Input inputMode="decimal" value={tax} onChange={(e) => setTax(e.target.value)} /></div>
          </>}
          {isReturn && <p className="text-sm text-muted-foreground sm:col-span-2">Returned items can't be changed here. To fix them, delete this return and record it again.</p>}
          {isBill && <div className="space-y-3 sm:col-span-2">
            <div className="flex items-center justify-between"><Label>Products</Label>
              <Button type="button" size="sm" variant="outline" onClick={() => setLines((p) => [...p, { id: crypto.randomUUID(), name: "", quantity: "1", unitPrice: "" }])}><Plus className="mr-1 h-4 w-4" />Add product</Button>
            </div>
            {lines.map((l, i) => (
              <div key={l.id} className="grid grid-cols-2 gap-2 border-b pb-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_2.5rem] sm:items-end">
                <div className="col-span-2 sm:col-span-1"><Label>Product name</Label><Input aria-label={`Product name ${i + 1}`} value={l.name} onChange={(e) => update(l.id, "name", e.target.value)} /></div>
                <div><Label>Quantity</Label><Input inputMode="decimal" value={l.quantity} onChange={(e) => update(l.id, "quantity", e.target.value)} /></div>
                <div><Label>Unit price</Label><Input inputMode="decimal" value={l.unitPrice} onChange={(e) => update(l.id, "unitPrice", e.target.value)} /></div>
                <Button type="button" size="icon" variant="ghost" aria-label={`Remove product ${i + 1}`} disabled={lines.length === 1} onClick={() => setLines((p) => p.filter((x) => x.id !== l.id))}><Trash2 className="h-4 w-4" /></Button>
              </div>
            ))}
            <div className="flex justify-between font-semibold"><span>Bill total</span><span>{Number.isFinite(billTotal(items)) ? formatCurrency(billTotal(items)) : "—"}</span></div>
          </div>}
          <div className="sm:col-span-2"><Label>Note</Label><Input value={note} onChange={(e) => setNote(e.target.value)} /></div>
        </div>
        <DialogFooter><Button onClick={save} disabled={busy || invalid}>{busy ? "Saving…" : "Save changes"}</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
