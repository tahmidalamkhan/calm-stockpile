import { createFileRoute } from "@tanstack/react-router";
import { AdvanceOrdersPage } from "@/components/app/AdvanceOrdersPage";

export const Route = createFileRoute("/advances-received")({
  head: () => ({
    meta: [
      { title: "Advance Received from Customers — StockHub" },
      { name: "description", content: "Customer advances received before delivery." },
      { property: "og:title", content: "Advance Received from Customers — StockHub" },
      { property: "og:description", content: "Customer advances received before delivery." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: () => <AdvanceOrdersPage kind="receivable" />,
});
