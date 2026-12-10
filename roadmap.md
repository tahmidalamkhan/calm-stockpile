# Roadmap

- [x] Add multiple-bill selection to AR/AP invoices (60 tests pass; combined AR/AP sample PDFs generated; invoice layout visually checked).
- [ ] Verify multiple-bill selection and downloads with a signed-in external account — blocked: browser reaches Sign in; no authenticated external-backend session available.

- [x] Add combined AR/AP payments across multiple selected bills with per-bill paid, discount and tax amounts (16 finance tests pass; build and typecheck OK)
- [ ] Verify combined payments with a signed-in external account — blocked: no authenticated session for the app's external backend

- [x] Deployable to own hosting: Vercel and plain-Node build targets both produce a working server, every page serves 200, deploy guide written (42 tests pass)
- [ ] Verify signed-in pages (dashboard sidebar, Users page) on a real deployment — blocked: no authenticated session for the app's external backend

- [x] Staff/manager inactivity logout with a one-minute warning; admin exempt (seven timing tests pass; warning and actions browser-checked on desktop/mobile)
- [ ] Verify inactivity logout with a real signed-in staff/manager account — blocked: no authenticated session for the app's external backend

- [x] Add AR/AP invoice and statement PDFs with shop selection, previous balance, itemized bills and print preview (16 finance tests pass; both shop sample PDFs visually checked; build OK)
- [ ] Verify invoice downloads with a signed-in external account — blocked: both account pages reach sign-in; no authenticated external-backend session available

- [x] Add admin-controlled AR/AP recipient visibility controls and no staff bottom balance totals (11 finance tests pass; build OK)
- [ ] Enable recipient privacy on the external database — blocked: the migration tool targets Lovable Cloud, not the app's external database; run supabase-sql/04_finance_privacy.sql there
- [ ] Verify hidden recipients with real admin/staff accounts — blocked: no authenticated external-backend session; both account pages reach sign-in

- [x] Add multiple manual product lines per AR/AP bill, calculated totals, readable legacy entries and PO payment labels (eight finance tests pass)
- [ ] Verify multi-product accounting save and payment with signed-in access — blocked: preview reaches external-backend sign-in; available managed session belongs to a different backend

- [x] Add Products PDF export for filtered results with admin-only prices (nine tests pass; PDF skill visual QA found no clipping or overlap in admin/staff sample reports)
- [ ] Verify Products PDF download with signed-in inventory — blocked by unavailable external-backend session; browser reaches sign-in screen

- [x] Match product search keywords anywhere in names and SKUs across pages and stock windows (five matching tests pass)
- [ ] Verify searches against signed-in inventory — blocked because the available preview session does not sign into the external backend

- [x] Bulk Excel stock-in always counts as a purchase (new and existing SKUs, incl. past imports)
- [x] Show cost breakdown on Stock History (units purchased, average, unpriced receipts)
- [x] Classify legacy bulk-import adjustments as purchases without counting normal adjustments
- [x] Use the corrected weighted average in warehouse stock valuation
- [ ] Confirm SKU "-003 far" reads 109.72 in the external production database — blocked by unavailable authenticated external inventory access
- [x] Show full product names with SKUs across pages and product selectors
- [x] Read product names from common Excel header formats during bulk import
- [x] Bulk Excel import can stock multiple warehouses at once (side-by-side warehouse columns, all warehouses matched)
- [x] Combined Stock Out & Transfer window on Stock Control
- [x] Accounts Receivable/Payable with PO-wise payments, discount, VAT/tax, loans; admin dashboard totals
- [x] Accounts tables confirmed present in the external database
- [ ] Bank & cash accounts (admin + manager only, not staff) — waiting on user
- [x] Accounts section (bank/cash): admin+manager only, hide accounts from manager
- [x] Show combined advance balance, in-ship and production totals in USD/RMB and BDT on advance pages and Dashboard (56 tests pass; build OK)
