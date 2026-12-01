import { createFileRoute } from "@tanstack/react-router";
import { AdvanceOrdersPage } from "@/components/app/AdvanceOrdersPage";

export const Route = createFileRoute("/advances-paid")({
  head: () => ({
    meta: [
      { title: "Advance Paid to Suppliers — StockHub" },
      { name: "description", content: "Supplier advances paid before goods are received." },
    ],
  }),
  component: () => <AdvanceOrdersPage kind="payable" />,
});
