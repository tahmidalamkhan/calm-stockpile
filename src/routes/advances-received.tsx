import { createFileRoute } from "@tanstack/react-router";
import { AdvancesPage } from "@/components/app/FinanceLedger";

export const Route = createFileRoute("/advances-received")({
  head: () => ({
    meta: [
      { title: "Advance Received from Customers — StockHub" },
      { name: "description", content: "Customer advances received before delivery." },
    ],
  }),
  component: () => <AdvancesPage kind="receivable" />,
});
