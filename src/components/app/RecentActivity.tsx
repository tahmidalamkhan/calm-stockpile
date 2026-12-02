import { Link } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatCurrency, formatDate } from "@/lib/format";
import type { FinanceActivity } from "@/lib/recent-activity";
import type { BankTransaction } from "@/lib/bank-accounts";

export function FinanceActivityCard({ title, rows, nameLabel, onOpen, viewAll }: {
  title: string; rows: FinanceActivity[]; nameLabel: string; onOpen?: (partyId: string) => void; viewAll?: "/receivables" | "/payables";
}) {
  return (
    <Card className="mt-6">
      <CardHeader className="flex flex-row items-center justify-between space-y-0">
        <CardTitle className="text-base">{title}</CardTitle>
        {viewAll && <Button asChild variant="ghost" size="sm"><Link to={viewAll}>View all <ArrowRight className="ml-1 h-3 w-3" /></Link></Button>}
      </CardHeader>
      <CardContent className="overflow-x-auto">
        <Table>
          <TableHeader><TableRow><TableHead>Date</TableHead><TableHead>{nameLabel}</TableHead><TableHead>Type</TableHead><TableHead>PO / Ref</TableHead><TableHead>Details</TableHead><TableHead className="text-right">Amount</TableHead></TableRow></TableHeader>
          <TableBody>
            {rows.length === 0 && <TableRow><TableCell colSpan={6} className="text-center text-muted-foreground">No activity yet</TableCell></TableRow>}
            {rows.map((r) => (
              <TableRow key={r.id} className={onOpen ? "cursor-pointer" : undefined} onClick={onOpen ? () => onOpen(r.partyId) : undefined}>
                <TableCell className="whitespace-nowrap">{formatDate(r.date)}</TableCell>
                <TableCell className="font-medium">{r.partyName}</TableCell>
                <TableCell><Badge variant={r.credit ? "secondary" : "outline"}>{r.type}</Badge></TableCell>
                <TableCell>{r.ref || "—"}</TableCell>
                <TableCell className="max-w-xs truncate text-muted-foreground">{r.details || "—"}</TableCell>
                <TableCell className={`text-right font-medium ${r.credit ? "text-emerald-600" : ""}`}>{formatCurrency(r.amount)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}

export function BankActivityCard({ rows, onOpen, viewAll }: {
  rows: (BankTransaction & { accountName: string })[]; onOpen?: (accountId: string) => void; viewAll?: boolean;
}) {
  return (
    <Card className="mt-6">
      <CardHeader className="flex flex-row items-center justify-between space-y-0">
        <CardTitle className="text-base">Recent bank & cash activity</CardTitle>
        {viewAll && <Button asChild variant="ghost" size="sm"><Link to="/accounts">View all <ArrowRight className="ml-1 h-3 w-3" /></Link></Button>}
      </CardHeader>
      <CardContent className="overflow-x-auto">
        <Table>
          <TableHeader><TableRow><TableHead>Date</TableHead><TableHead>Account</TableHead><TableHead>Type</TableHead><TableHead>Note</TableHead><TableHead className="text-right">Amount</TableHead></TableRow></TableHeader>
          <TableBody>
            {rows.length === 0 && <TableRow><TableCell colSpan={5} className="text-center text-muted-foreground">No activity yet</TableCell></TableRow>}
            {rows.map((t) => (
              <TableRow key={t.id} className={onOpen ? "cursor-pointer" : undefined} onClick={onOpen ? () => onOpen(t.account_id) : undefined}>
                <TableCell className="whitespace-nowrap">{formatDate(t.date)}</TableCell>
                <TableCell className="font-medium">{t.accountName}</TableCell>
                <TableCell><Badge variant={t.direction === "in" ? "secondary" : "outline"}>{t.direction === "in" ? "Added" : "Subtracted"}</Badge></TableCell>
                <TableCell className="max-w-xs truncate text-muted-foreground">{t.note || "—"}</TableCell>
                <TableCell className={`text-right font-medium ${t.direction === "in" ? "text-emerald-600" : "text-destructive"}`}>{t.direction === "in" ? "+" : "−"}{formatCurrency(Number(t.amount))}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}
