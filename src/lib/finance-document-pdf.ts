import { buildFinanceInvoice, buildFinanceStatement, type InvoiceShop } from "./finance-document";
import { billProductLabel, decodeBillItems, itemTotal, type FinanceEntry, type FinanceParty } from "./finance";
import { formatCurrency, formatDate } from "./format";

export async function createFinanceDocumentPdf(party: FinanceParty, entries: FinanceEntry[], shop: InvoiceShop, role: string | null, billId?: string | string[]) {
  const invoice = billId ? buildFinanceInvoice(party, entries, billId, role) : null;
  const statement = invoice ? null : buildFinanceStatement(party, entries, role);
  const { jsPDF } = await import("jspdf");
  const autoTable = (await import("jspdf-autotable")).default;
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const width = doc.internal.pageSize.getWidth();
  const title = invoice ? (party.kind === "receivable" ? "INVOICE" : "PAYABLE BILL") : "STATEMENT OF ACCOUNT";
  doc.setFont("helvetica", "bold"); doc.setFontSize(21);
  doc.text(shop.name, 40, 44);
  doc.setFont("helvetica", "normal"); doc.setFontSize(10);
  doc.text(shop.address, 40, 63); doc.text(`Phone: ${shop.phone}`, 40, 79);
  doc.setFont("helvetica", "bold"); doc.setFontSize(14); doc.text(title, 40, 112);
  doc.setFont("helvetica", "normal"); doc.setFontSize(10);
  const recipient = `${party.kind === "receivable" ? "Bill to" : "Vendor"}: ${party.name}${party.phone ? `\nPhone: ${party.phone}` : ""}`;
  const recipientLines = doc.splitTextToSize(recipient, width - 80);
  doc.text(recipientLines, 40, 135);
  let startY = 135 + recipientLines.length * 13 + 12;
  doc.text(invoice ? (invoice.bills.length === 1 ? `Date: ${formatDate(invoice.bill.date)}    PO: ${invoice.bill.po_number || "—"}    Ref: ${invoice.bill.id.slice(0, 8)}` : `${invoice.bills.length} selected bills    Dates: ${formatDate(invoice.bills[0].date)} - ${formatDate(invoice.bill.date)}`) : `Issued: ${formatDate(new Date().toISOString())}`, 40, startY);
  startY += 18;
  const styles = { fontSize: 9, cellPadding: 6, overflow: "linebreak" as const };
  if (invoice) {
    const body: string[][] = [];
    for (const bill of invoice.bills) {
      const reference = `${bill.po_number || bill.id.slice(0, 8)}\n${formatDate(bill.date)}\nRef: ${bill.id.slice(0, 8)}`;
      const items = decodeBillItems(bill.product_name);
      if (items?.length) {
        items.forEach((item, i) => body.push([String(body.length + 1), i === 0 ? reference : "", item.name, String(item.quantity), formatCurrency(item.unitPrice), formatCurrency(itemTotal(item))]));
      } else {
        body.push([String(body.length + 1), reference, bill.entry_type === "loan" ? "Loan" : billProductLabel(bill.product_name) || "Bill", "—", "—", formatCurrency(Number(bill.amount))]);
      }
    }
    autoTable(doc, { head: [["#", "Bill / PO", "Item name", "Qty", "Item price", "Total"]], body, startY, margin: 40, styles, theme: "grid", columnStyles: { 0: { cellWidth: 28 }, 1: { cellWidth: 95 }, 2: { cellWidth: 170 }, 3: { halign: "right" }, 4: { halign: "right" }, 5: { halign: "right" } } });
    const lastY = (doc as typeof doc & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? startY;
    autoTable(doc, { startY: lastY + 16, margin: { left: 220, right: 40 }, theme: "plain", styles,
      body: [["Selected bills subtotal", formatCurrency(invoice.subtotal)], ["Other balance at issue", formatCurrency(invoice.previousBalance)], ["Total due at issue", formatCurrency(invoice.totalDue)], ["Paid against selected bills", formatCurrency(invoice.paid)], ["Discount against selected bills", formatCurrency(invoice.discount)], ["VAT / Tax against selected bills", formatCurrency(invoice.tax)], ["Goods returned against selected bills", formatCurrency(invoice.returned)], ["Outstanding incl. previous balance", formatCurrency(invoice.outstanding)]], columnStyles: { 1: { halign: "right" } } });
    let y = ((doc as typeof doc & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? lastY) + 24;
    const notes = ["Other balance includes unselected ledger activity through the last selected bill. Deductions above apply only to selected bills.", ...invoice.bills.filter((bill) => bill.note).map((bill) => `${bill.po_number || bill.id.slice(0, 8)}: ${bill.note}`)];
    const lines = doc.splitTextToSize(notes.join("\n"), width - 80);
    if (y + lines.length * 12 + 80 > doc.internal.pageSize.getHeight() - 40) { doc.addPage(); y = 45; }
    doc.setFontSize(9); doc.text(lines, 40, y);
    y += lines.length * 12 + 50;
    doc.line(40, y, 220, y); doc.line(width - 220, y, width - 40, y);
    doc.text("Authorized signature / seal", 40, y + 14); doc.text("Receiver signature", width - 220, y + 14);
  } else if (statement) {
    const body: string[][] = [];
    for (const row of statement.rows) {
      const items = row.entry.entry_type === "payment" ? null : decodeBillItems(row.entry.product_name);
      const credit = row.paid + row.returned + row.discount + row.tax;
      const creditParts = [row.paid && `Paid ${formatCurrency(row.paid)}`, row.returned && `Returned ${formatCurrency(row.returned)}`, row.discount && `Discount ${formatCurrency(row.discount)}`, row.tax && `VAT/Tax ${formatCurrency(row.tax)}`].filter(Boolean).join("\n");
      const note = row.entry.note ? `\n${row.entry.note}` : "";
      if (items?.length) {
        items.forEach((item, i) => body.push([i === 0 ? formatDate(row.entry.date) : "", i === 0 ? row.reference : "", `${item.name}${i === items.length - 1 ? note : ""}`, String(item.quantity), formatCurrency(item.unitPrice), formatCurrency(itemTotal(item)), "", i === items.length - 1 ? formatCurrency(row.balance) : ""]));
      } else {
        body.push([formatDate(row.entry.date), row.reference, `${row.description}${note}`, "—", "—", row.charge ? formatCurrency(row.charge) : "", credit ? (creditParts || formatCurrency(credit)) : "", formatCurrency(row.balance)]);
      }
    }
    autoTable(doc, { head: [["Date", "PO / Ref", "Item / Description", "Qty", "Item price", "Charge", "Credit", "Balance"]], body,
      foot: [["Closing balance", "", "", "", "", "", "", formatCurrency(statement.balance)]], showFoot: "lastPage", startY, margin: 40, styles: { ...styles, fontSize: 7.5, cellPadding: 4 }, theme: "grid",
      columnStyles: { 0: { cellWidth: 55 }, 1: { cellWidth: 55 }, 2: { cellWidth: 140 }, 3: { halign: "right", cellWidth: 32 }, 4: { halign: "right" }, 5: { halign: "right" }, 6: { halign: "right" }, 7: { halign: "right" } } });
  }
  const pages = doc.getNumberOfPages();
  for (let page = 1; page <= pages; page++) {
    doc.setPage(page); doc.setFontSize(8);
    doc.text(`${shop.name} · ${title} · ${page} / ${pages}`, 40, doc.internal.pageSize.getHeight() - 20);
  }
  return doc;
}