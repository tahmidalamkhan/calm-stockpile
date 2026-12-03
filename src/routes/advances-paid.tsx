import { createFileRoute } from "@tanstack/react-router";
import { AdvanceOrdersPage } from "@/components/app/AdvanceOrdersPage";

export const Route = createFileRoute("/advances-paid")({
  head: () => ({
    meta: [
      { title: "Advance Paid to Suppliers — StockHub" },
      { name: "description", content: "Supplier advances paid before goods are received." },
      { property: "og:title", content: "Advance Paid to Suppliers — StockHub" },
      { property: "og:description", content: "Supplier advances paid before goods are received." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: () => <AdvanceOrdersPage kind="payable" />,
});
