import * as React from "react";
import { toast } from "sonner";
import { Plus, ArrowLeft, Trash2, Eye, EyeOff, FileText, Undo2, Pencil } from "lucide-react";
import { FinanceDocumentDialog } from "@/components/app/FinanceDocumentDialog";
import { EditFinanceEntryDialog } from "@/components/app/EditFinanceEntryDialog";
import { supabase } from "@/integrations/supabase/custom-client";
import { PageHeader } from "@/components/app/PageHeader";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import { useAuth } from "@/hooks/use-auth";
import { formatCurrency, formatDate } from "@/lib/format";
import { matchesSearchText } from "@/lib/product-search";
import {
  openBalance, partyBalance, settledBy, billTotal, itemTotal, validBillItems,
  paymentAllocationTotals, validPaymentAllocations, partyBillsDue, advanceRemaining, isAdvanceApplication,
  encodeAdvanceApplication, encodeFx, decodeFx, fxLabel, fxToBdt, kindAdvanceTotal, canViewAdvances, type ForeignCurrency,
  encodeBillItems, decodeBillItems, billProductLabel,
  encodeReturnItems, isReturnEntry, isAdvanceEntry, returnLabel, returnedQuantities,
  financePartyPrivacy, encodeFinancePartyPrivacy, canViewFinanceParty, canViewFinanceTotals,
  type FinanceEntry, type FinanceKind, type FinanceParty,
} from "@/lib/finance";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;
const today = () => new Date().toISOString().slice(0, 10);
const num = (v: string) => (v.trim() === "" ? 0 : Number(v));

export function useFinance() {
  const { role, user } = useAuth();
  const [parties, setParties] = React.useState<FinanceParty[]>([]);
  const [entries, setEntries] = React.useState<FinanceEntry[]>([]);
  const [error, setError] = React.useState<string | null>(null);
  const [privacyReady, setPrivacyReady] = React.useState(false);
  const load = React.useCallback(async () => {
    if (!user || !role) { setParties([]); setEntries([]); setPrivacyReady(false); return; }
    const [p, e, privacy] = await Promise.all([
      db.from("finance_parties").select("*").order("name"),
      db.from("finance_entries").select("*").order("date").order("created_at"),
      db.rpc("finance_privacy_ready"),
    ]);
    if (p.error || e.error) {
      setError((p.error ?? e.error).message);
      return;
    }
    setError(null);
    setPrivacyReady(!privacy.error && privacy.data === true);
    setParties(p.data ?? []);
    setEntries((e.data ?? []).map((r: FinanceEntry) => ({
      ...r, amount: Number(r.amount), discount: Number(r.discount), tax: Number(r.tax),
    })));
  }, [user?.id, role]);
  React.useEffect(() => { void load(); }, [load]);
  const visibleParties = parties.filter((p) => canViewFinanceParty(p, role));
  const visibleIds = new Set(visibleParties.map((p) => p.id));
  return { parties: visibleParties, entries: entries.filter((e) => visibleIds.has(e.party_id)), privacyReady, error, reload: load };
}

export function FinanceLedger({ kind }: { kind: FinanceKind }) {
  const { role } = useAuth();
  const { parties, entries, privacyReady, error, reload } = useFinance();
  const [selected, setSelected] = React.useState<string | null>(null);
  const [q, setQ] = React.useState("");
  const [partyOpen, setPartyOpen] = React.useState(false);
  const [chargeOpen, setChargeOpen] = React.useState(false);
  const [payOpen, setPayOpen] = React.useState(false);
  const [returnOpen, setReturnOpen] = React.useState(false);
  const [documentOpen, setDocumentOpen] = React.useState(false);
  const [documentBillId, setDocumentBillId] = React.useState<string | null>(null);
  const [editing, setEditing] = React.useState<FinanceEntry | null>(null);
  const [visibilityBusy, setVisibilityBusy] = React.useState<string | null>(null);
  const visibilitySaving = React.useRef(false);

  const isAR = kind === "receivable";
  const title = isAR ? "Accounts Receivable" : "Accounts Payable";
  const list = parties.filter((p) => p.kind === kind && matchesSearchText(p.name, q));
  const party = parties.find((p) => p.id === selected && p.kind === kind) ?? null;
  const showAdvances = canViewAdvances(kind, role);
  const balanceOf = (id: string) => showAdvances ? partyBalance(id, entries) : partyBillsDue(id, entries);
  const [applyOpen, setApplyOpen] = React.useState(false);
  const toggleVisibility = async (recipient: FinanceParty) => {
    if (role !== "admin" || !privacyReady || visibilitySaving.current) return;
    visibilitySaving.current = true;
    setVisibilityBusy(recipient.id);
    const hidden = !financePartyPrivacy(recipient.notes).hiddenFromStaff;
    try {
      const { error } = await db.rpc("set_finance_party_visibility", { party: recipient.id, hidden });
      if (error) throw error;
      await reload();
      toast.success(hidden ? "Recipient hidden from staff" : "Recipient visible to staff");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not update recipient visibility.");
    } finally { visibilitySaving.current = false; setVisibilityBusy(null); }
  };
  const removeParty = async (id: string, name: string) => {
    if (!confirm(`Delete ${name} and all their bills, loans and payments? This cannot be undone.`)) return;
    const { error } = await db.from("finance_parties").delete().eq("id", id);
    if (error) return toast.error(error.message);
    toast.success(`${name} deleted`);
    setSelected(null);
    void reload();
  };

  if (error) {
    return (
      <>
        <PageHeader title={title} description="Ledger setup needed" />
        <Card><CardContent className="pt-6 text-sm text-muted-foreground">
          The accounts tables are not set up in the database yet. Run the file
          supabase-sql/03_finance.sql once in your database SQL editor, then reload. ({error})
        </CardContent></Card>
      </>
    );
  }

  if (party) {
    const allOwn = entries.filter((e) => e.party_id === party.id);
    const own = showAdvances ? allOwn : allOwn.filter((e) => !isAdvanceEntry(e) && !isAdvanceApplication(e));
    const charges = own.filter((e) => e.entry_type !== "payment");
    const payments = own.filter((e) => e.entry_type === "payment");
    const advances = showAdvances ? own.filter(isAdvanceEntry).map((a) => ({ a, left: advanceRemaining(a, allOwn) })).filter((x) => x.left > 0) : [];
    const advanceLeft = advances.reduce((sum, x) => sum + x.left, 0);
    const poOf = (id: string | null) => charges.find((c) => c.id === id)?.po_number || "—";
    const remove = async (id: string) => {
      if (!confirm("Delete this entry?")) return;
      const { error } = await db.from("finance_entries").delete().eq("id", id);
      if (error) toast.error(error.message); else void reload();
    };
    return (
      <>
        <PageHeader
          title={party.name}
          description={`${isAR ? "Receivable" : "Payable"} balance: ${formatCurrency(balanceOf(party.id))}${advanceLeft > 0 ? ` · Advance ${isAR ? "received" : "paid"} not yet used: ${formatCurrency(advanceLeft)}` : ""}`}
          actions={
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" onClick={() => setSelected(null)}><ArrowLeft className="mr-1 h-4 w-4" />Back</Button>
              <Button variant="outline" onClick={() => { setDocumentBillId(null); setDocumentOpen(true); }}><FileText className="mr-1 h-4 w-4" />Invoice / Statement</Button>
              <Button variant="outline" onClick={() => setChargeOpen(true)}><Plus className="mr-1 h-4 w-4" />Add amount / loan</Button>
              <Button variant="outline" onClick={() => setReturnOpen(true)}><Undo2 className="mr-1 h-4 w-4" />Return goods</Button>
              {advanceLeft > 0 && <Button variant="outline" onClick={() => setApplyOpen(true)}>Apply advance to goods</Button>}
              <Button onClick={() => setPayOpen(true)}>{isAR ? "Receive payment" : "Make payment"}</Button>
              {role === "admin" && <Button variant="outline" aria-label="Delete" onClick={() => removeParty(party.id, party.name)}><Trash2 className="mr-1 h-4 w-4" />Delete</Button>}
              {role === "admin" && <Button variant="outline" disabled={!privacyReady || visibilityBusy !== null} onClick={() => void toggleVisibility(party)}>
                {financePartyPrivacy(party.notes).hiddenFromStaff ? <Eye className="mr-1 h-4 w-4" /> : <EyeOff className="mr-1 h-4 w-4" />}
                {financePartyPrivacy(party.notes).hiddenFromStaff ? "Show to staff" : "Hide from staff"}
              </Button>}
            </div>
          }
        />
        {role === "admin" && financePartyPrivacy(party.notes).hiddenFromStaff && <Badge variant="secondary" className="mb-4">Hidden from staff</Badge>}
        <Card className="mb-6">
          <CardHeader><CardTitle className="text-base">Bills & loans</CardTitle></CardHeader>
          <CardContent>
            <Table>
              <TableHeader><TableRow>
                <TableHead>Date</TableHead><TableHead>Type</TableHead><TableHead>PO number</TableHead>
                <TableHead>Product</TableHead><TableHead className="text-right">Amount</TableHead>
                <TableHead className="text-right">Due</TableHead><TableHead>Invoice</TableHead>{role === "admin" && <TableHead />}
              </TableRow></TableHeader>
              <TableBody>
                {charges.length === 0 && <TableRow><TableCell colSpan={role === "admin" ? 8 : 7} className="text-center text-muted-foreground">No entries yet</TableCell></TableRow>}
                {charges.map((c) => (
                  <TableRow key={c.id}>
                    <TableCell>{formatDate(c.date)}</TableCell>
                    <TableCell><Badge variant={c.entry_type === "loan" ? "secondary" : "outline"} className="capitalize">{c.entry_type === "invoice" ? "Bill" : "Loan"}</Badge></TableCell>
                    <TableCell>{c.po_number || "—"}</TableCell>
                    <TableCell className="min-w-48 whitespace-normal">
                      {decodeBillItems(c.product_name)?.map((item, index) => (
                        <div key={index} className="mb-2 last:mb-0">
                          <div className="font-medium break-words">{item.name}</div>
                          <div className="text-xs text-muted-foreground">{item.quantity} × {formatCurrency(item.unitPrice)} = {formatCurrency(itemTotal(item))}</div>
                        </div>
                      )) ?? (c.product_name || "—")}
                    </TableCell>
                    <TableCell className="text-right">{formatCurrency(c.amount)}</TableCell>
                    <TableCell className="text-right font-medium">{formatCurrency(openBalance(c, own))}</TableCell>
                    <TableCell><Button size="icon" variant="ghost" title="Generate invoice" aria-label={`Generate invoice for ${c.po_number || c.id}`} onClick={() => { setDocumentBillId(c.id); setDocumentOpen(true); }}><FileText className="h-4 w-4" /></Button></TableCell>
                    {role === "admin" && <TableCell><div className="flex gap-1"><Button size="icon" variant="ghost" title="Edit" aria-label="Edit entry" onClick={() => setEditing(c)}><Pencil className="h-4 w-4" /></Button><Button size="icon" variant="ghost" onClick={() => remove(c.id)}><Trash2 className="h-4 w-4" /></Button></div></TableCell>}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle className="text-base">Payments & returns</CardTitle></CardHeader>
          <CardContent>
            <Table>
              <TableHeader><TableRow>
                <TableHead>Date</TableHead><TableHead>Against PO</TableHead><TableHead className="text-right">Paid / returned</TableHead>
                <TableHead className="text-right">Discount</TableHead><TableHead className="text-right">VAT / Tax</TableHead>
                <TableHead className="text-right">Total cleared</TableHead><TableHead>Note</TableHead>{role === "admin" && <TableHead />}
              </TableRow></TableHeader>
              <TableBody>
                {payments.length === 0 && <TableRow><TableCell colSpan={8} className="text-center text-muted-foreground">No payments yet</TableCell></TableRow>}
                {payments.map((p) => (
                  <TableRow key={p.id}>
                    <TableCell>{formatDate(p.date)}</TableCell>
                    <TableCell>{isAdvanceEntry(p) ? <><Badge variant="outline">{p.po_number === "OPENING" ? "Opening advance" : "Advance"}</Badge><div className="mt-1 text-xs text-muted-foreground">Unused {formatCurrency(advanceRemaining(p, allOwn))}</div></> : isAdvanceApplication(p) ? <>{poOf(p.parent_id)}<Badge variant="secondary" className="ml-2">From advance</Badge></> : poOf(p.parent_id)}</TableCell>
                    <TableCell className="text-right">{formatCurrency(p.amount)}</TableCell>
                    <TableCell className="text-right">{formatCurrency(p.discount)}</TableCell>
                    <TableCell className="text-right">{formatCurrency(p.tax)}</TableCell>
                    <TableCell className="text-right font-medium">{formatCurrency(settledBy(p))}</TableCell>
                    <TableCell className="whitespace-pre-line">{isReturnEntry(p) ? <><Badge variant="secondary" className="mb-1">Goods return</Badge>{"\n"}{returnLabel(p.product_name)}{p.note ? `\n${p.note}` : ""}</> : [decodeFx(p.product_name) && fxLabel(decodeFx(p.product_name)!), p.note].filter(Boolean).join("\n") || "—"}</TableCell>
                    {role === "admin" && <TableCell><div className="flex gap-1"><Button size="icon" variant="ghost" title="Edit" aria-label="Edit entry" onClick={() => setEditing(p)}><Pencil className="h-4 w-4" /></Button><Button size="icon" variant="ghost" onClick={() => remove(p.id)}><Trash2 className="h-4 w-4" /></Button></div></TableCell>}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
        {role === "admin" && editing && <EditFinanceEntryDialog entry={editing} onClose={() => setEditing(null)} onSaved={reload} />}
        <ChargeDialog open={chargeOpen} onOpenChange={setChargeOpen} partyId={party.id} bills={charges.filter((c) => c.entry_type === "invoice")} onSaved={reload} />
        <FinanceDocumentDialog open={documentOpen} onOpenChange={setDocumentOpen} party={party} entries={showAdvances ? allOwn : own} role={role} initialBillId={documentBillId} />
        <ReturnDialog open={returnOpen} onOpenChange={setReturnOpen} partyId={party.id}
          charges={charges.filter((c) => decodeBillItems(c.product_name)).map((c) => ({ c, due: openBalance(c, own), returned: returnedQuantities(c.id, own) }))}
          onSaved={reload} />
        <PaymentDialog open={payOpen} onOpenChange={setPayOpen} partyId={party.id}
          charges={charges.map((c) => ({ c, due: openBalance(c, own) })).filter((x) => x.due > 0)}
          onSaved={reload} title={isAR ? "Receive payment" : "Make payment"} allowAdvance={showAdvances} isAR={isAR} />
        {showAdvances && <ApplyAdvanceDialog open={applyOpen} onOpenChange={setApplyOpen} partyId={party.id} advances={advances}
          charges={charges.map((c) => ({ c, due: openBalance(c, own) })).filter((x) => x.due > 0)} onSaved={reload} />}
      </>
    );
  }

  const total = list.reduce((s, p) => s + balanceOf(p.id), 0);
  const advanceTotal = showAdvances ? kindAdvanceTotal(kind, parties, entries) : 0;
  return (
    <>
      <PageHeader
        title={title}
        description={isAR ? "People and companies who owe you, including loans you gave." : "People and companies you owe, including loans you took."}
        actions={<Button onClick={() => setPartyOpen(true)}><Plus className="mr-1 h-4 w-4" />Add {isAR ? "customer" : "vendor"}</Button>}
      />
      {role === "admin" && !privacyReady && <p className="mb-4 text-sm text-muted-foreground">Recipient privacy needs a one-time database update. Run supabase-sql/04_finance_privacy.sql on your connected database to enable these controls.</p>}
      {showAdvances && <Card className="mb-4"><CardContent className="flex flex-wrap items-center justify-between gap-2 pt-6">
        <span className="text-sm text-muted-foreground">{isAR ? "Total advance received from customers (not yet delivered)" : "Total advance paid to suppliers (goods not yet received)"}</span>
        <span className="text-lg font-semibold">{formatCurrency(advanceTotal)}</span>
      </CardContent></Card>}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-4">
          <CardTitle className="text-base">{list.length} {isAR ? "customers" : "vendors"}</CardTitle>
          <Input className="max-w-xs" placeholder="Search name…" value={q} onChange={(e) => setQ(e.target.value)} />
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader><TableRow><TableHead>Name</TableHead><TableHead>Phone</TableHead><TableHead className="text-right">Balance</TableHead>{role === "admin" && <TableHead />}</TableRow></TableHeader>
            <TableBody>
              {list.length === 0 && <TableRow><TableCell colSpan={4} className="text-center text-muted-foreground">None yet</TableCell></TableRow>}
              {list.map((p) => (
                <TableRow key={p.id} className="cursor-pointer" onClick={() => setSelected(p.id)}>
                  <TableCell className="font-medium">{p.name}{role === "admin" && financePartyPrivacy(p.notes).hiddenFromStaff && <Badge variant="secondary" className="ml-2">Hidden from staff</Badge>}</TableCell>
                  <TableCell>{p.phone || "—"}</TableCell>
                  <TableCell className="text-right font-medium">{formatCurrency(balanceOf(p.id))}</TableCell>
                  {role === "admin" && <TableCell><div className="flex justify-end gap-1">
                    <Button size="icon" variant="ghost" disabled={!privacyReady || visibilityBusy !== null} title={financePartyPrivacy(p.notes).hiddenFromStaff ? "Show to staff" : "Hide from staff"} aria-label={`${financePartyPrivacy(p.notes).hiddenFromStaff ? "Show to staff" : "Hide from staff"}: ${p.name}`} onClick={(e) => { e.stopPropagation(); void toggleVisibility(p); }}>{financePartyPrivacy(p.notes).hiddenFromStaff ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}</Button>
                    <Button size="icon" variant="ghost" aria-label={`Delete ${p.name}`} onClick={(e) => { e.stopPropagation(); void removeParty(p.id, p.name); }}><Trash2 className="h-4 w-4" /></Button>
                  </div></TableCell>}
                </TableRow>
              ))}
            </TableBody>
            {canViewFinanceTotals(role) && list.length > 0 && (
              <TableFooter><TableRow><TableCell colSpan={2}>Total</TableCell><TableCell className="text-right">{formatCurrency(total)}</TableCell></TableRow></TableFooter>
            )}
          </Table>
        </CardContent>
      </Card>
      <PartyDialog open={partyOpen} onOpenChange={setPartyOpen} kind={kind} onSaved={reload} privacyReady={privacyReady} />
    </>
  );
}

type DlgProps = { open: boolean; onOpenChange: (o: boolean) => void; onSaved: () => void | Promise<void> };

function PartyDialog({ open, onOpenChange, kind, onSaved, privacyReady }: DlgProps & { kind: FinanceKind; privacyReady: boolean }) {
  const { role } = useAuth();
  const [name, setName] = React.useState("");
  const [phone, setPhone] = React.useState("");
  const [hidden, setHidden] = React.useState(false);
  const [opening, setOpening] = React.useState("");
  const [openingType, setOpeningType] = React.useState<"due" | "advance">("due");
  const [openingDate, setOpeningDate] = React.useState(today());
  const [busy, setBusy] = React.useState(false);
  const openingAmount = opening.trim() ? num(opening) : 0;
  const openingInvalid = Number.isNaN(openingAmount) || openingAmount < 0 || (openingAmount > 0 && !openingDate);
  const isAR = kind === "receivable";
  const save = async () => {
    if (!name.trim() || busy || openingInvalid) return;
    setBusy(true);
    if (hidden && role === "admin" && !privacyReady) { setBusy(false); return; }
    const { data: created, error } = await db.from("finance_parties").insert({ kind, name: name.trim(), phone: phone.trim() || null,
      notes: role === "admin" && hidden ? encodeFinancePartyPrivacy(null, true) : null }).select("id").single();
    if (error || !created) { setBusy(false); return toast.error(error?.message ?? "Could not save."); }
    if (openingAmount > 0) {
      const { error: openErr } = await db.from("finance_entries").insert(openingType === "due"
        ? { party_id: created.id, entry_type: "invoice", po_number: "OPENING", date: openingDate, product_name: "Opening balance", amount: openingAmount, note: "Opening balance" }
        : { party_id: created.id, entry_type: "payment", parent_id: null, po_number: "OPENING", date: openingDate, amount: openingAmount, discount: 0, tax: 0, note: "Opening advance balance" });
      if (openErr) toast.error(`Saved, but opening balance failed: ${openErr.message}`);
    }
    setBusy(false);
    setName(""); setPhone(""); setHidden(false); setOpening(""); setOpeningType("due"); setOpeningDate(today()); onOpenChange(false); await onSaved();
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader><DialogTitle>Add person or company</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <div><Label>Name</Label><Input value={name} onChange={(e) => setName(e.target.value)} /></div>
          <div><Label>Phone (optional)</Label><Input value={phone} onChange={(e) => setPhone(e.target.value)} /></div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div><Label>Opening balance (optional)</Label><Input inputMode="decimal" placeholder="0" value={opening} onChange={(e) => setOpening(e.target.value)} /></div>
            <div><Label>As of date</Label><Input type="date" value={openingDate} onChange={(e) => setOpeningDate(e.target.value)} /></div>
            <div className="sm:col-span-2"><Label>Balance type</Label>
              <Select value={openingType} onValueChange={(v) => setOpeningType(v as "due" | "advance")}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="due">{isAR ? "Customer owes us (due)" : "We owe supplier (due)"}</SelectItem>
                  <SelectItem value="advance">{isAR ? "Customer paid in advance (credit)" : "We paid supplier in advance (credit)"}</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {openingInvalid && <p className="text-sm text-destructive sm:col-span-2">Enter a valid opening amount.</p>}
          </div>
          {role === "admin" && <div className="flex items-center gap-2"><Checkbox id="hide-recipient" checked={hidden} disabled={!privacyReady || busy} onCheckedChange={(value) => setHidden(value === true)} /><Label htmlFor="hide-recipient">Hide from staff account</Label></div>}
        </div>
        <DialogFooter><Button onClick={save} disabled={busy || !name.trim() || openingInvalid}>{busy ? "Saving…" : "Save"}</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ChargeDialog({ open, onOpenChange, partyId, bills, onSaved }: DlgProps & { partyId: string; bills: FinanceEntry[] }) {
  const [target, setTarget] = React.useState("__new");
  const existing = bills.find((b) => b.id === target);
  const [type, setType] = React.useState<"invoice" | "loan">("invoice");
  const [po, setPo] = React.useState("");
  const [date, setDate] = React.useState(today());
  const newLine = () => ({ id: crypto.randomUUID(), name: "", quantity: "1", unitPrice: "" });
  const [lines, setLines] = React.useState(() => [newLine()]);
  const [amount, setAmount] = React.useState("");
  const [note, setNote] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const saving = React.useRef(false);
  const items = lines.map((line) => ({ name: line.name, quantity: num(line.quantity), unitPrice: num(line.unitPrice) }));
  const total = type === "invoice" ? billTotal(items) : num(amount);
  const invalid = !date || (type === "invoice" ? !validBillItems(items) : !Number.isFinite(total) || total <= 0);
  const updateLine = (id: string, field: "name" | "quantity" | "unitPrice", value: string) =>
    setLines((previous) => previous.map((line) => line.id === id ? { ...line, [field]: value } : line));
  const save = async () => {
    if (invalid || saving.current) return;
    saving.current = true;
    setBusy(true);
    try {
      if (existing) {
        const prior = decodeBillItems(existing.product_name) ?? [{ name: existing.product_name || existing.po_number || "Item", quantity: 1, unitPrice: Number(existing.amount) }];
        const merged = [...prior, ...items];
        const { error } = await db.from("finance_entries").update({ product_name: encodeBillItems(merged), amount: billTotal(merged) }).eq("id", existing.id);
        if (error) throw error;
        setTarget("__new"); setLines([newLine()]); onOpenChange(false); await onSaved();
        return;
      }
      const { error } = await db.from("finance_entries").insert({
        party_id: partyId, entry_type: type, po_number: po.trim() || null, date,
        product_name: type === "invoice" ? encodeBillItems(items) : null,
        amount: total, note: note.trim() || null,
      });
      if (error) throw error;
      setPo(""); setLines([newLine()]); setAmount(""); setNote(""); onOpenChange(false); await onSaved();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save this entry.");
    } finally { saving.current = false; setBusy(false); }
  };
  return (
    <Dialog open={open} onOpenChange={(value) => { if (!busy) onOpenChange(value); }}>
      <DialogContent className="max-h-[90dvh] w-[calc(100%-2rem)] overflow-y-auto sm:max-w-3xl">
        <DialogHeader><DialogTitle>Add amount</DialogTitle></DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="sm:col-span-2"><Label>Add to</Label>
            <Select value={target} onValueChange={(v) => { setTarget(v); if (v !== "__new") setType("invoice"); }}>
              <SelectTrigger aria-label="Add to PO"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="__new">New bill / PO / loan</SelectItem>
                {bills.map((b) => <SelectItem key={b.id} value={b.id}>Existing PO: {b.po_number || "Bill"} · {formatDate(b.date)} · {formatCurrency(b.amount)}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          {!existing && <><div><Label>Type</Label>
            <Select value={type} onValueChange={(v) => setType(v as "invoice" | "loan")}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="invoice">Bill / PO</SelectItem><SelectItem value="loan">Loan</SelectItem></SelectContent>
            </Select>
          </div>
          <div><Label>Date</Label><Input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></div>
          <div><Label>PO number</Label><Input value={po} onChange={(e) => setPo(e.target.value)} /></div></>}
          {type === "loan" && <div><Label>Amount</Label><Input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} /></div>}
          {type === "invoice" && <div className="sm:col-span-2 space-y-3">
            <div className="flex items-center justify-between"><Label>Products</Label>
              <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => setLines((previous) => [...previous, newLine()])}><Plus className="mr-1 h-4 w-4" />Add product</Button>
            </div>
            {lines.map((line, index) => (
              <div key={line.id} className="grid grid-cols-2 gap-2 border-b pb-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_2.5rem] sm:items-end">
                <div className="col-span-2 min-w-0 sm:col-span-1"><Label htmlFor={`name-${line.id}`}>Product name</Label><Input id={`name-${line.id}`} aria-label={`Product name ${index + 1}`} value={line.name} disabled={busy} onChange={(e) => updateLine(line.id, "name", e.target.value)} /></div>
                <div className="min-w-0"><Label htmlFor={`qty-${line.id}`}>Quantity</Label><Input id={`qty-${line.id}`} aria-label={`Quantity ${index + 1}`} inputMode="decimal" value={line.quantity} disabled={busy} onChange={(e) => updateLine(line.id, "quantity", e.target.value)} /></div>
                <div className="min-w-0"><Label htmlFor={`price-${line.id}`}>Unit price</Label><Input id={`price-${line.id}`} aria-label={`Unit price ${index + 1}`} inputMode="decimal" value={line.unitPrice} disabled={busy} onChange={(e) => updateLine(line.id, "unitPrice", e.target.value)} /></div>
                <div className="min-w-0"><Label>Total</Label><div className="flex min-h-9 items-center break-all text-sm font-medium">{Number.isFinite(itemTotal(items[index])) ? formatCurrency(itemTotal(items[index])) : "—"}</div></div>
                <Button type="button" size="icon" variant="ghost" className="justify-self-end" aria-label={`Remove product ${index + 1}`} title="Remove product" disabled={busy || lines.length === 1} onClick={() => setLines((previous) => previous.filter((item) => item.id !== line.id))}><Trash2 className="h-4 w-4" /></Button>
              </div>
            ))}
            <div className="flex justify-between gap-4 font-semibold"><span>{existing ? "Adding to bill" : "Bill total"}</span><span>{Number.isFinite(total) ? formatCurrency(total) : "—"}</span></div>
            {existing && <div className="flex justify-between gap-4 text-sm text-muted-foreground"><span>New PO total</span><span>{formatCurrency(Number(existing.amount) + (Number.isFinite(total) ? total : 0))}</span></div>}
          </div>}
          {!existing && <div className="sm:col-span-2"><Label>Note</Label><Input value={note} onChange={(e) => setNote(e.target.value)} /></div>}
        </div>
        <DialogFooter><Button onClick={save} disabled={busy || invalid}>{busy ? "Saving…" : "Save"}</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

type PaymentLine = { amount: string; discount: string; tax: string };
const blankPaymentLine = (): PaymentLine => ({ amount: "", discount: "", tax: "" });

function PaymentDialog({ open, onOpenChange, partyId, charges, onSaved, title, allowAdvance, isAR, advanceOnly }: DlgProps & {
  partyId: string; charges: { c: FinanceEntry; due: number }[]; title: string; allowAdvance: boolean; isAR: boolean; advanceOnly?: boolean;
}) {
  const [currency, setCurrency] = React.useState<"BDT" | ForeignCurrency>("BDT");
  const [foreign, setForeign] = React.useState("");
  const [rate, setRate] = React.useState("");
  const [mode, setMode] = React.useState<"bills" | "advance">(advanceOnly ? "advance" : "bills");
  const [selected, setSelected] = React.useState<string[]>([]);
  const [lines, setLines] = React.useState<Record<string, PaymentLine>>({});
  const [date, setDate] = React.useState(today());
  const [amount, setAmount] = React.useState("");
  const [discount, setDiscount] = React.useState("");
  const [tax, setTax] = React.useState("");
  const [note, setNote] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const saving = React.useRef(false);
  const allocations = selected.map((chargeId) => {
    const line = lines[chargeId] ?? blankPaymentLine();
    return { chargeId, amount: num(line.amount), discount: num(line.discount), tax: num(line.tax) };
  });
  const totals = paymentAllocationTotals(allocations);
  const totalDue = charges.filter(({ c }) => selected.includes(c.id)).reduce((sum, item) => sum + item.due, 0);
  const isFx = currency !== "BDT";
  const fxInvalid = isFx && !(num(foreign) > 0 && num(rate) > 0);
  const advanceAmount = isFx ? (fxInvalid ? NaN : fxToBdt(num(foreign), num(rate))) : num(amount);
  const advanceCleared = advanceAmount + num(discount) + num(tax);
  const advanceInvalid = fxInvalid || !Number.isFinite(advanceCleared) || advanceCleared <= 0 ||
    [String(advanceAmount), discount, tax].some((value) => !Number.isFinite(num(value)) || num(value) < 0);
  const invalid = !date || (mode === "advance" ? advanceInvalid :
    !validPaymentAllocations(allocations, charges.map(({ c, due }) => ({ id: c.id, due }))));
  const shown = (value: number) => Number.isFinite(value) ? formatCurrency(value) : "—";
  const toggle = (id: string, checked: boolean) => {
    setSelected((previous) => checked ? [...previous, id] : previous.filter((item) => item !== id));
    if (checked) setLines((previous) => ({ ...previous, [id]: previous[id] ?? blankPaymentLine() }));
  };
  const updateLine = (id: string, field: keyof PaymentLine, value: string) =>
    setLines((previous) => ({ ...previous, [id]: { ...(previous[id] ?? blankPaymentLine()), [field]: value } }));
  const fillFullDues = () => setLines((previous) => {
    const next = { ...previous };
    for (const { c, due } of charges) if (selected.includes(c.id)) next[c.id] = { amount: String(due), discount: "", tax: "" };
    return next;
  });
  const save = async () => {
    if (invalid || saving.current) return;
    saving.current = true;
    setBusy(true);
    try {
      const rows = mode === "advance" ? [{ party_id: partyId, entry_type: "payment", parent_id: null, date,
        product_name: isFx ? encodeFx({ currency, foreignAmount: num(foreign), rate: num(rate) }) : null,
        amount: advanceAmount, discount: num(discount), tax: num(tax), note: note.trim() || null }]
        : allocations.map((allocation) => ({ party_id: partyId, entry_type: "payment", parent_id: allocation.chargeId, date,
          amount: allocation.amount, discount: allocation.discount, tax: allocation.tax, note: note.trim() || null }));
      const { error } = await db.from("finance_entries").insert(rows);
      if (error) throw error;
      toast.success(mode === "advance" ? "Advance payment saved" : `Payment saved across ${rows.length} ${rows.length === 1 ? "bill" : "bills"}`);
      setSelected([]); setLines({}); setAmount(""); setDiscount(""); setTax(""); setNote(""); setMode(advanceOnly ? "advance" : "bills"); setCurrency("BDT"); setForeign(""); setRate("");
      onOpenChange(false); await onSaved();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save this payment.");
    } finally { saving.current = false; setBusy(false); }
  };
  return (
    <Dialog open={open} onOpenChange={(value) => { if (!busy) onOpenChange(value); }}>
      <DialogContent className="max-h-[90dvh] w-[calc(100%-2rem)] overflow-y-auto sm:max-w-4xl">
        <DialogHeader><DialogTitle>{title}</DialogTitle></DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          {!advanceOnly && <div><Label>Payment type</Label>
            <Select value={mode} onValueChange={(value) => setMode(value as "bills" | "advance")} disabled={busy}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="bills">One or more bills / loans</SelectItem>
                {allowAdvance && <SelectItem value="advance">{isAR ? "Advance received from customer (no bill)" : "Advance paid to supplier (no bill)"}</SelectItem>}
              </SelectContent>
            </Select>
          </div>}
          <div><Label>Date</Label><Input type="date" value={date} disabled={busy} onChange={(e) => setDate(e.target.value)} /></div>
          {mode === "advance" ? <>
            <div><Label>Currency</Label>
              <Select value={currency} onValueChange={(v) => setCurrency(v as "BDT" | ForeignCurrency)} disabled={busy}>
                <SelectTrigger aria-label="Currency"><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="BDT">BDT</SelectItem><SelectItem value="USD">USD ($)</SelectItem><SelectItem value="RMB">RMB (¥)</SelectItem></SelectContent>
              </Select>
            </div>
            {isFx ? <>
              <div><Label htmlFor="fx-amount">Amount in {currency}</Label><Input id="fx-amount" inputMode="decimal" value={foreign} disabled={busy} onChange={(e) => setForeign(e.target.value)} /></div>
              <div><Label htmlFor="fx-rate">Conversion rate (BDT per 1 {currency})</Label><Input id="fx-rate" inputMode="decimal" value={rate} disabled={busy} onChange={(e) => setRate(e.target.value)} /></div>
              <p className="self-end text-sm font-medium">= {shown(advanceAmount)} BDT</p>
            </> : <div><Label>Amount paid</Label><Input inputMode="decimal" value={amount} disabled={busy} onChange={(e) => setAmount(e.target.value)} /></div>}
            <div><Label>Discount</Label><Input inputMode="decimal" value={discount} disabled={busy} onChange={(e) => setDiscount(e.target.value)} /></div>
            <div><Label>VAT / Tax deducted</Label><Input inputMode="decimal" value={tax} disabled={busy} onChange={(e) => setTax(e.target.value)} /></div>
            <p className="self-end text-sm text-muted-foreground">Records an advance of {shown(advanceCleared)} and reduces the overall balance.</p>
          </> : <div className="space-y-3 sm:col-span-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Label>Select every bill or loan this payment covers</Label>
              <Button type="button" size="sm" variant="outline" disabled={busy || !selected.length} onClick={fillFullDues}>Fill full dues</Button>
            </div>
            {charges.length === 0 && <p className="rounded-md border p-4 text-sm text-muted-foreground">No unpaid bills or loans. Use an advance payment instead.</p>}
            {charges.map(({ c, due }) => {
              const checked = selected.includes(c.id);
              const line = lines[c.id] ?? blankPaymentLine();
              const cleared = num(line.amount) + num(line.discount) + num(line.tax);
              const label = c.po_number || (c.entry_type === "loan" ? "Loan" : "Bill");
              const over = Number.isFinite(cleared) && cleared > due + 0.001;
              return <div key={c.id} className="rounded-md border p-3">
                <div className="flex items-start gap-3">
                  <Checkbox id={`pay-${c.id}`} checked={checked} disabled={busy} onCheckedChange={(value) => toggle(c.id, value === true)} />
                  <Label htmlFor={`pay-${c.id}`} className="min-w-0 flex-1 cursor-pointer">
                    <span className="block font-medium">{label}</span>
                    <span className="block text-xs font-normal text-muted-foreground">{formatDate(c.date)}{c.product_name ? ` · ${billProductLabel(c.product_name)}` : ""}</span>
                  </Label>
                  <div className="text-right text-sm"><span className="block text-xs text-muted-foreground">Due</span><span className="font-medium">{formatCurrency(due)}</span></div>
                </div>
                {checked && <div className="mt-3 grid grid-cols-2 gap-2 border-t pt-3 sm:grid-cols-4">
                  <div><Label htmlFor={`paid-${c.id}`}>Amount paid</Label><Input id={`paid-${c.id}`} inputMode="decimal" value={line.amount} disabled={busy} onChange={(e) => updateLine(c.id, "amount", e.target.value)} /></div>
                  <div><Label htmlFor={`discount-${c.id}`}>Discount</Label><Input id={`discount-${c.id}`} inputMode="decimal" value={line.discount} disabled={busy} onChange={(e) => updateLine(c.id, "discount", e.target.value)} /></div>
                  <div><Label htmlFor={`tax-${c.id}`}>VAT / Tax</Label><Input id={`tax-${c.id}`} inputMode="decimal" value={line.tax} disabled={busy} onChange={(e) => updateLine(c.id, "tax", e.target.value)} /></div>
                  <div className="col-span-2 text-sm sm:col-span-1">
                    <Label>Remaining</Label>
                    <p className={`mt-2 font-medium ${over ? "text-destructive" : ""}`}>{shown(Math.max(0, due - cleared))}{over ? " · over due" : ""}</p>
                  </div>
                </div>}
              </div>;
            })}
            {selected.length > 0 && <div className="rounded-md bg-muted/50 p-3 text-sm">
              <div className="flex flex-wrap justify-between gap-2"><span>{selected.length} selected · total due {shown(totalDue)}</span><span className="font-semibold">Total cleared {shown(totals.cleared)}</span></div>
              <div className="mt-1 text-muted-foreground">Paid {shown(totals.amount)} · Discount {shown(totals.discount)} · VAT / Tax {shown(totals.tax)} · Remaining {shown(Math.max(0, totalDue - totals.cleared))}</div>
            </div>}
          </div>}
          <div className="sm:col-span-2"><Label>Note</Label><Input value={note} disabled={busy} onChange={(e) => setNote(e.target.value)} placeholder="Optional shared note for this payment" /></div>
        </div>
        <DialogFooter><Button onClick={save} disabled={busy || invalid}>{busy ? "Saving…" : "Save payment"}</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ApplyAdvanceDialog({ open, onOpenChange, partyId, advances, charges, onSaved }: DlgProps & {
  partyId: string; advances: { a: FinanceEntry; left: number }[]; charges: { c: FinanceEntry; due: number }[];
}) {
  const [advanceId, setAdvanceId] = React.useState("");
  const [date, setDate] = React.useState(today());
  const [amounts, setAmounts] = React.useState<Record<string, string>>({});
  const [busy, setBusy] = React.useState(false);
  const saving = React.useRef(false);
  const adv = advances.find((x) => x.a.id === advanceId) ?? advances[0];
  const picks = charges.map(({ c, due }) => ({ c, due, v: num(amounts[c.id] ?? "") })).filter((x) => x.v !== 0);
  const total = Math.round(picks.reduce((s, x) => s + x.v, 0) * 100) / 100;
  const invalid = !adv || !date || picks.length === 0 || total > adv.left + 0.001 ||
    picks.some((x) => !Number.isFinite(x.v) || x.v < 0 || x.v > x.due + 0.001);
  const fill = () => {
    if (!adv) return;
    let left = adv.left; const next: Record<string, string> = {};
    for (const { c, due } of charges) { const take = Math.min(due, left); if (take > 0) { next[c.id] = String(Math.round(take * 100) / 100); left -= take; } }
    setAmounts(next);
  };
  const save = async () => {
    if (invalid || saving.current || !adv) return;
    saving.current = true; setBusy(true);
    try {
      const { error } = await db.from("finance_entries").insert(picks.map((x) => ({ party_id: partyId, entry_type: "payment", parent_id: x.c.id, date,
        product_name: encodeAdvanceApplication(adv.a.id), amount: x.v, discount: 0, tax: 0, note: "Paid from advance" })));
      if (error) throw error;
      toast.success("Advance applied to goods received");
      setAmounts({}); onOpenChange(false); await onSaved();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not apply the advance.");
    } finally { saving.current = false; setBusy(false); }
  };
  return (
    <Dialog open={open} onOpenChange={(value) => { if (!busy) onOpenChange(value); }}>
      <DialogContent className="max-h-[90dvh] w-[calc(100%-2rem)] overflow-y-auto sm:max-w-2xl">
        <DialogHeader><DialogTitle>Apply advance to goods</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div><Label>Advance</Label>
              <Select value={adv?.a.id ?? ""} onValueChange={(v) => { setAdvanceId(v); setAmounts({}); }}>
                <SelectTrigger aria-label="Advance"><SelectValue placeholder="Select advance" /></SelectTrigger>
                <SelectContent>{advances.map(({ a, left }) => { const fx = decodeFx(a.product_name); return <SelectItem key={a.id} value={a.id}>{formatDate(a.date)} · unused {formatCurrency(left)}{fx ? ` · ${fxLabel(fx)}` : ""}</SelectItem>; })}</SelectContent>
              </Select>
            </div>
            <div><Label>Date</Label><Input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></div>
          </div>
          <div className="flex items-center justify-between"><Label>Goods received (bills) to settle</Label><Button size="sm" variant="outline" onClick={fill} disabled={!charges.length}>Fill automatically</Button></div>
          {charges.length === 0 && <p className="rounded-md border p-4 text-sm text-muted-foreground">No unpaid bills. Add the goods received first with “Add amount / loan”.</p>}
          {charges.map(({ c, due }) => (
            <div key={c.id} className="grid grid-cols-[minmax(0,1fr)_8rem] items-center gap-3 rounded-md border p-3">
              <div className="min-w-0"><div className="font-medium">{c.po_number || "Bill"} · due {formatCurrency(due)}</div>
                <div className="text-xs text-muted-foreground break-words">{formatDate(c.date)}{c.product_name ? ` · ${billProductLabel(c.product_name)}` : ""}</div></div>
              <Input aria-label={`Apply to ${c.po_number || c.id}`} inputMode="decimal" placeholder="0" value={amounts[c.id] ?? ""} onChange={(e) => setAmounts((p) => ({ ...p, [c.id]: e.target.value }))} />
            </div>
          ))}
          {adv && <p className={`text-sm ${total > adv.left + 0.001 ? "text-destructive" : "text-muted-foreground"}`}>Applying {formatCurrency(total)} · advance left after this: {formatCurrency(Math.max(0, adv.left - total))}</p>}
        </div>
        <DialogFooter><Button onClick={save} disabled={busy || invalid}>{busy ? "Saving…" : "Apply advance"}</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ReturnDialog({ open, onOpenChange, partyId, charges, onSaved }: DlgProps & {
  partyId: string; charges: { c: FinanceEntry; due: number; returned: Record<number, number> }[];
}) {
  const [chargeId, setChargeId] = React.useState("");
  const [date, setDate] = React.useState(today());
  const [qty, setQty] = React.useState<Record<number, string>>({});
  const [note, setNote] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const sel = charges.find((x) => x.c.id === chargeId);
  const items = sel ? decodeBillItems(sel.c.product_name) ?? [] : [];
  const lines = items.map((item, lineIndex) => ({ ...item, lineIndex, left: item.quantity - (sel?.returned[lineIndex] ?? 0), q: num(qty[lineIndex] ?? "") }));
  const total = Math.round(lines.reduce((s, l) => s + (l.q > 0 ? l.q * l.unitPrice : 0), 0) * 100) / 100;
  const badLine = lines.some((l) => Number.isNaN(l.q) || l.q < 0 || l.q > l.left + 1e-9);
  const invalid = !sel || total <= 0 || badLine || total > (sel?.due ?? 0) + 0.001;
  const save = async () => {
    if (invalid || busy || !sel) return;
    setBusy(true);
    try {
      const payload = encodeReturnItems(lines.filter((l) => l.q > 0).map((l) => ({ name: l.name, quantity: l.q, unitPrice: l.unitPrice, lineIndex: l.lineIndex })));
      const { error } = await db.from("finance_entries").insert({
        party_id: partyId, entry_type: "payment", parent_id: chargeId, date, product_name: payload,
        amount: total, discount: 0, tax: 0, note: note.trim() || null,
      });
      if (error) throw error;
      setChargeId(""); setQty({}); setNote(""); onOpenChange(false); await onSaved();
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader><DialogTitle>Return goods</DialogTitle></DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="sm:col-span-2"><Label>Bill / PO</Label>
            <Select value={chargeId} onValueChange={(v) => { setChargeId(v); setQty({}); }}>
              <SelectTrigger><SelectValue placeholder={charges.length ? "Select bill" : "No bills with items"} /></SelectTrigger>
              <SelectContent>
                {charges.map(({ c, due }) => (
                  <SelectItem key={c.id} value={c.id}>{c.po_number || "Bill"} · {formatDate(c.date)} · {billProductLabel(c.product_name)} — due {formatCurrency(due)}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {sel && (
            <div className="sm:col-span-2">
              <Table>
                <TableHeader><TableRow><TableHead>Item</TableHead><TableHead className="text-right">Sold</TableHead><TableHead className="text-right">Can return</TableHead><TableHead className="text-right">Unit price</TableHead><TableHead className="w-28">Return qty</TableHead><TableHead className="text-right">Credit</TableHead></TableRow></TableHeader>
                <TableBody>
                  {lines.map((l) => (
                    <TableRow key={l.lineIndex}>
                      <TableCell className="whitespace-normal">{l.name}</TableCell>
                      <TableCell className="text-right">{l.quantity}</TableCell>
                      <TableCell className="text-right">{l.left}</TableCell>
                      <TableCell className="text-right">{formatCurrency(l.unitPrice)}</TableCell>
                      <TableCell><Input inputMode="decimal" aria-label={`Return quantity for ${l.name}`} disabled={l.left <= 0} value={qty[l.lineIndex] ?? ""} onChange={(e) => setQty({ ...qty, [l.lineIndex]: e.target.value })} className={l.q > l.left || l.q < 0 ? "border-destructive" : ""} /></TableCell>
                      <TableCell className="text-right">{formatCurrency(l.q > 0 ? l.q * l.unitPrice : 0)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
          <div><Label>Date</Label><Input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></div>
          <div><Label>Note</Label><Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. defective" /></div>
          {sel && <p className="text-sm text-muted-foreground sm:col-span-2">
            Return credit {formatCurrency(total)} · bill due {formatCurrency(sel.due)} · remaining {formatCurrency(Math.max(0, sel.due - total))}
            {badLine && <span className="text-destructive"> — return quantity is more than what can be returned</span>}
            {!badLine && total > sel.due + 0.001 && <span className="text-destructive"> — more than what is due on this bill</span>}
          </p>}
        </div>
        <DialogFooter><Button onClick={save} disabled={busy || invalid}>{busy ? "Saving…" : "Save return"}</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function AdvancesPage({ kind }: { kind: FinanceKind }) {
  const { role } = useAuth();
  const { parties, entries, error, reload } = useFinance();
  const isAR = kind === "receivable";
  const [partyId, setPartyId] = React.useState("");
  const [recordOpen, setRecordOpen] = React.useState(false);
  const [applyFor, setApplyFor] = React.useState<string | null>(null);
  const title = isAR ? "Advance Received from Customers" : "Advance Paid to Suppliers";
  if (role && !canViewAdvances(kind, role)) return <><PageHeader title={title} /><Card><CardContent className="pt-6 text-sm text-muted-foreground">This page is available to admin only.</CardContent></Card></>;
  if (error) return <><PageHeader title={title} /><Card><CardContent className="pt-6 text-sm text-muted-foreground">Could not load finance data. ({error})</CardContent></Card></>;
  const list = parties.filter((p) => p.kind === kind);
  const rows = list.map((p) => {
    const own = entries.filter((e) => e.party_id === p.id);
    const advs = own.filter(isAdvanceEntry);
    const given = advs.reduce((s, a) => s + settledBy(a), 0);
    const unused = advs.reduce((s, a) => s + advanceRemaining(a, own), 0);
    const charges = own.filter((e) => e.entry_type !== "payment").map((c) => ({ c, due: openBalance(c, own) })).filter((x) => x.due > 0);
    return { p, own, advs, given, unused, charges, credit: Math.max(0, -partyBalance(p.id, entries)) };
  });
  const withAdv = rows.filter((r) => r.advs.length > 0);
  const total = kindAdvanceTotal(kind, parties, entries);
  const allAdvances = withAdv.flatMap((r) => r.advs.map((a) => ({ a, r }))).sort((x, y) => y.a.date.localeCompare(x.a.date));
  const applyRow = rows.find((r) => r.p.id === applyFor);
  const recordParty = rows.find((r) => r.p.id === partyId);
  return (
    <>
      <PageHeader title={title}
        description={isAR ? "Money customers paid before goods were delivered." : "Money sent to suppliers before goods were received."}
        actions={<div className="flex flex-wrap items-center gap-2">
          <Select value={partyId} onValueChange={setPartyId}>
            <SelectTrigger className="w-56" aria-label={isAR ? "Customer" : "Supplier"}><SelectValue placeholder={isAR ? "Select customer" : "Select supplier"} /></SelectTrigger>
            <SelectContent>{list.map((p) => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}</SelectContent>
          </Select>
          <Button disabled={!recordParty} onClick={() => setRecordOpen(true)}><Plus className="mr-1 h-4 w-4" />{isAR ? "Receive advance" : "Pay advance"}</Button>
        </div>}
      />
      <Card className="mb-4"><CardContent className="flex flex-wrap items-center justify-between gap-2 pt-6">
        <span className="text-sm text-muted-foreground">{isAR ? "Total advance held for customers" : "Total advance with suppliers"}</span>
        <span className="text-lg font-semibold">{formatCurrency(total)}</span>
      </CardContent></Card>
      <Card className="mb-6">
        <CardHeader><CardTitle className="text-base">{isAR ? "Customers" : "Suppliers"} with advances</CardTitle></CardHeader>
        <CardContent><Table>
          <TableHeader><TableRow><TableHead>Name</TableHead><TableHead className="text-right">Advance total</TableHead><TableHead className="text-right">Used on goods</TableHead><TableHead className="text-right">Unused</TableHead><TableHead className="text-right">Bills due</TableHead><TableHead /></TableRow></TableHeader>
          <TableBody>
            {withAdv.length === 0 && <TableRow><TableCell colSpan={6} className="text-center text-muted-foreground">No advances yet</TableCell></TableRow>}
            {withAdv.map((r) => <TableRow key={r.p.id}>
              <TableCell className="font-medium">{r.p.name}</TableCell>
              <TableCell className="text-right">{formatCurrency(r.given)}</TableCell>
              <TableCell className="text-right">{formatCurrency(r.given - r.unused)}</TableCell>
              <TableCell className="text-right font-medium">{formatCurrency(r.unused)}</TableCell>
              <TableCell className="text-right">{formatCurrency(r.charges.reduce((s, x) => s + x.due, 0))}</TableCell>
              <TableCell className="text-right"><Button size="sm" variant="outline" disabled={r.unused <= 0} onClick={() => setApplyFor(r.p.id)}>Apply to goods</Button></TableCell>
            </TableRow>)}
          </TableBody>
        </Table></CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle className="text-base">Advance history</CardTitle></CardHeader>
        <CardContent><Table>
          <TableHeader><TableRow><TableHead>Date</TableHead><TableHead>Name</TableHead><TableHead className="text-right">Amount (BDT)</TableHead><TableHead>Currency</TableHead><TableHead className="text-right">Unused</TableHead><TableHead>Note</TableHead></TableRow></TableHeader>
          <TableBody>
            {allAdvances.length === 0 && <TableRow><TableCell colSpan={6} className="text-center text-muted-foreground">No advances yet</TableCell></TableRow>}
            {allAdvances.map(({ a, r }) => { const fx = decodeFx(a.product_name); return <TableRow key={a.id}>
              <TableCell>{formatDate(a.date)}</TableCell><TableCell>{r.p.name}</TableCell>
              <TableCell className="text-right">{formatCurrency(settledBy(a))}</TableCell>
              <TableCell>{fx ? fxLabel(fx) : "BDT"}</TableCell>
              <TableCell className="text-right">{formatCurrency(advanceRemaining(a, r.own))}</TableCell>
              <TableCell>{a.po_number === "OPENING" ? "Opening advance" : a.note || "—"}</TableCell>
            </TableRow>; })}
          </TableBody>
        </Table></CardContent>
      </Card>
      {recordParty && <PaymentDialog key={recordParty.p.id} open={recordOpen} onOpenChange={setRecordOpen} partyId={recordParty.p.id} charges={recordParty.charges}
        onSaved={reload} title={`${isAR ? "Receive advance from" : "Pay advance to"} ${recordParty.p.name}`} allowAdvance isAR={isAR} advanceOnly />}
      {applyRow && <ApplyAdvanceDialog key={applyRow.p.id} open={!!applyFor} onOpenChange={(o) => { if (!o) setApplyFor(null); }} partyId={applyRow.p.id}
        advances={applyRow.advs.map((a) => ({ a, left: advanceRemaining(a, applyRow.own) })).filter((x) => x.left > 0)} charges={applyRow.charges} onSaved={reload} />}
    </>
  );
}
