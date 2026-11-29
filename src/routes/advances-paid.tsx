import { createFileRoute } from "@tanstack/react-router";
import { AdvancesPage } from "@/components/app/FinanceLedger";

export const Route = createFileRoute("/advances-paid")({
  head: () => ({
    meta: [
      { title: "Advance Paid to Suppliers — StockHub" },
      { name: "description", content: "Supplier advances paid before goods are received." },
    ],
  }),
  component: () => <AdvancesPage kind="payable" />,
});
