import * as React from "react";
import { Download, Printer } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { invoiceShops, orderedPartyEntries } from "@/lib/finance-document";
import { createFinanceDocumentPdf } from "@/lib/finance-document-pdf";
import { canViewFinanceParty, type FinanceEntry, type FinanceParty } from "@/lib/finance";
import { formatCurrency, formatDate } from "@/lib/format";

export function FinanceDocumentDialog({ open, onOpenChange, party, entries, role, initialBillId }: {
  open: boolean; onOpenChange: (open: boolean) => void; party: FinanceParty; entries: FinanceEntry[]; role: string | null; initialBillId: string | null;
}) {
  const [shopId, setShopId] = React.useState<string>(invoiceShops[0].id);
  const [mode, setMode] = React.useState("invoice");
  const [billIds, setBillIds] = React.useState<string[]>([]);
  const [busy, setBusy] = React.useState(false);
  const running = React.useRef(false);
  const bills = orderedPartyEntries(party.id, entries).filter((entry) => entry.entry_type !== "payment").reverse();
  React.useEffect(() => {
    if (!open) return;
    try {
      const saved = window.localStorage.getItem("stockhub.invoice-shop");
      if (invoiceShops.some((shop) => shop.id === saved) && saved) setShopId(saved);
    } catch { /* Storage is optional. */ }
    setMode(initialBillId || bills.length ? "invoice" : "statement");
    const initial = initialBillId ?? bills[0]?.id;
    setBillIds(initial ? [initial] : []);
  }, [open, party.id, initialBillId]);
  const shop = invoiceShops.find((item) => item.id === shopId) ?? invoiceShops[0];
  const selectedBills = bills.filter((bill) => billIds.includes(bill.id));
  const invalid = busy || !canViewFinanceParty(party, role) || (mode === "invoice" && (!billIds.length || selectedBills.length !== billIds.length));
  const generate = async (preview: boolean) => {
    if (invalid || running.current) return;
    // Open synchronously so browsers do not block the preview after PDF generation.
    const tab = preview ? window.open("about:blank", "_blank") : null;
    if (preview && !tab) { toast.error("Allow pop-ups to open the print preview."); return; }
    running.current = true; setBusy(true);
    try {
      const doc = await createFinanceDocumentPdf(party, entries, shop, role, mode === "invoice" ? billIds : undefined);
      const filename = `${shop.id}-${mode}-${party.name.replace(/[^a-z0-9-]/gi, "_")}.pdf`;
      if (preview && tab) {
        tab.opener = null;
        const url = URL.createObjectURL(doc.output("blob"));
        tab.location.href = url;
        window.setTimeout(() => URL.revokeObjectURL(url), 300000);
      } else doc.save(filename);
    } catch (error) {
      tab?.close(); toast.error(error instanceof Error ? error.message : "Could not generate this document.");
    } finally { running.current = false; setBusy(false); }
  };
  return <Dialog open={open} onOpenChange={(value) => { if (!busy) onOpenChange(value); }}>
    <DialogContent className="max-h-[90dvh] overflow-y-auto">
      <DialogHeader><DialogTitle>Invoice / Statement</DialogTitle></DialogHeader>
      <div className="space-y-4">
        <div className="space-y-2"><Label>Shop header</Label>
          <Select value={shopId} onValueChange={(value) => { setShopId(value); try { window.localStorage.setItem("stockhub.invoice-shop", value); } catch { /* Optional. */ } }} disabled={busy}>
            <SelectTrigger aria-label="Shop header"><SelectValue /></SelectTrigger>
            <SelectContent>{invoiceShops.map((item) => <SelectItem key={item.id} value={item.id}>{item.name}</SelectItem>)}</SelectContent>
          </Select>
          <div className="text-sm text-muted-foreground">{shop.address}<br />{shop.phone}</div>
        </div>
        <div className="space-y-2"><Label>Document</Label>
          <Select value={mode} onValueChange={setMode} disabled={busy}>
            <SelectTrigger aria-label="Document type"><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value="invoice" disabled={!bills.length}>Selected bills + previous balance</SelectItem><SelectItem value="statement">Full statement</SelectItem></SelectContent>
          </Select>
        </div>
        {mode === "invoice" && <div className="space-y-2"><Label>Bills / POs / Loans</Label>
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm text-muted-foreground">Select one or more bills for this invoice.</p>
            <Button variant="ghost" size="sm" disabled={busy || !bills.length} onClick={() => setBillIds(selectedBills.length === bills.length ? [] : bills.map((bill) => bill.id))}>{selectedBills.length === bills.length ? "Clear selection" : "Select all"}</Button>
          </div>
          <div className="max-h-60 space-y-1 overflow-y-auto rounded-md border p-2">
            {bills.map((bill) => <label key={bill.id} className="flex cursor-pointer items-start gap-3 rounded-md p-2">
              <Checkbox className="mt-1" aria-label={`Select ${bill.po_number || (bill.entry_type === "loan" ? "Loan" : "Bill")} · ${formatDate(bill.date)} · ${bill.id.slice(0, 8)}`} checked={billIds.includes(bill.id)} disabled={busy}
                onCheckedChange={(checked) => setBillIds((ids) => checked === true ? [...ids.filter((id) => id !== bill.id), bill.id] : ids.filter((id) => id !== bill.id))} />
              <span className="min-w-0 flex-1 text-sm"><span className="block break-words font-medium">{bill.po_number || (bill.entry_type === "loan" ? "Loan" : "Bill")}</span><span className="text-muted-foreground">{formatDate(bill.date)} · {bill.id.slice(0, 8)} · {formatCurrency(Number(bill.amount))}</span></span>
            </label>)}
          </div>
          <p className="text-sm font-medium">{selectedBills.length} selected · Subtotal {formatCurrency(selectedBills.reduce((sum, bill) => sum + Number(bill.amount), 0))}</p>
          {!billIds.length && <p className="text-sm text-muted-foreground">Select at least one bill to continue.</p>}
        </div>}
      </div>
      <DialogFooter className="gap-2">
        <Button variant="outline" disabled={invalid} onClick={() => void generate(true)}><Printer className="mr-2 h-4 w-4" />Print preview</Button>
        <Button disabled={invalid} onClick={() => void generate(false)}><Download className="mr-2 h-4 w-4" />{busy ? "Generating…" : "Download PDF"}</Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>;
}