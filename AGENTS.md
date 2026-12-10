# Project rules

- Keep AR/AP recipient privacy in a versioned notes payload, enforce it with restrictive database policies on parties and entries, and enable visibility changes only after the external database readiness RPC succeeds; UI filtering alone is not a security boundary.

- Store manual finance bill items (and goods returns, as settlement entries with a return payload) as versioned payloads in the existing product_name field and use the browser-safe finance helpers to calculate totals and read legacy names; accounting stays independent of inventory without requiring a schema change.
- Use the shared product-search matcher for product lists and selectors so keyword behavior stays consistent across the application.
- Keep inactivity timing in the browser-safe session-inactivity helper and mount its watcher in AuthProvider; user-scoped shared timestamps preserve deadlines across reloads and tabs without additional auth polling.
- Build Products PDF rows through the browser-safe product-report helper and render them with the shared PDF exporter so account-based price visibility is testable without downloading a file.
- Build AR/AP documents through browser-safe finance-document helpers using chronological saved ledger order; authorize recipient visibility before rendering and support selected bill sets, excluding their charges and settlements from carried balances to prevent double counting. Keep PDF generation client-triggered.
- Users page talks to the database directly from the browser so it works on static hosting (cPanel); static builds use vite.spa.config.ts.
- Advance applications are settlement entries with a versioned advance-apply payload and foreign-currency details a versioned fx payload, both in product_name; balances stay in BDT and no schema change is needed.
- Advance Paid/Received pages are separate from AR/AP: their parties carry an advance marker prefix in finance_parties.notes and order lines are invoice entries with a versioned advance-order payload (status production/ship/arrived) in product_name; in-ship and arrived values reduce the advance, so no schema change is needed.
