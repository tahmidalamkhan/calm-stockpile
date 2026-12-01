import { createFileRoute } from "@tanstack/react-router";
import { AdvanceOrdersPage } from "@/components/app/AdvanceOrdersPage";

export const Route = createFileRoute("/advances-received")({
  head: () => ({
    meta: [
      { title: "Advance Received from Customers — StockHub" },
      { name: "description", content: "Customer advances received before delivery." },
    ],
  }),
  component: () => <AdvanceOrdersPage kind="receivable" />,
});
