# Integration checkpoint (final master integration)

Resume point for the integration work. Evidence below comes from commands run on 2026-12-09 (branch `feature/tariq-phases-01-10`, `main` merged up to `e23ee00`). Nothing was written to any shared API: every API call in this audit was a read (GET).

## 1. Live API audit (read only)

All 17 configured resources answer HTTP 200 (users, companies, notifications, contactMessages, bookings, services, rentals, orders, categories, products, carts, reviews, events, comments, deliveries, masterOrders, SmartEvent).

| Finding | Evidence | Status |
|---|---|---|
| **AI catalog 404 (root cause)** | `AiCatalogService` used `MockApiService`, whose base URL is the users/companies project. `GET <that project>/products`, `/services`, `/rentals`, `/orders` all return 404, and `MockApiService.list` turns 404 into `[]`: the AI silently saw an empty catalog. It also read other field names than the real records. | **Fixed**: it now reads `ProductService`, `ServiceCatalogService`, `CompanyService`, `RentalService`, `OrderService` (the same data customers see: published items of approved companies). A failed read throws `CatalogUnavailableError` (`not-found`, `unauthorized`, `server`, `network`, `invalid-data`). 6 new tests (`core/ai/tests/catalog.spec.ts`). |
| Delivery category | `categories` has 14 rows: 7 service (slugs `venue-space-booking` ... `transport-delivery-setup`) and 7 product. No `delivery` slug. | **Blocked: shared API write.** `scripts/migrate-delivery-setup.mjs` is a dry run by default and proposes the row; writing needs `--apply` and `SMARTEVENT_ALLOW_API_WRITES=yes`. Not run. |
| Companies 20 and 21 | `companies` has ids 1 to 15. Ids 7 to 15 are placeholder rows (`slug 7`, `status 7`). 20 and 21 do not exist. | Reported. No delivery provider exists, so no contract can be created (the script lists this as a blocker; it never fabricates a company). |
| `deliveries` resource | 14 rows, none with `recordType`; every row has both `orderId` and `rentalId`; every `deliveryProviderCompanyId` (20, 21) points to a missing company; no contract row. | **Fixed in code**: `normalizeDeliveryShipment` (members/dana/delivery/delivery-rules.ts) accepts only `recordType: "shipment"` and rejects rows with no transaction, or with both ids unless `sourceType` says which. Legacy rows are left untouched. Test added. |
| Services resource | 8 rows; ids 10 to 15 are empty placeholder rows; service 7 (venue) uses categoryId 8 (a product category) and service 9 categoryId 9. | Reported. `toListing` skips rows without name and price. Category data needs a team fix. |
| RFQ HTTP 500 | `GET /SmartEvent` answers 200 with 4 rows. The 500 was not reproduced by a read. | Not reproduced (a write may be the failing call; not tested because it needs a write). |

## 2. Dependency injection

`MARWA_COMMENT_THREAD_PROVIDER` was defined but never provided, and `ENSEMBLE_REVIEW_LINKS` and `ENSEMBLE_CATALOG` had no provider anywhere (all consumers inject them as optional, so the features silently did nothing).

**Fixed**: `core/integration/app-integrations.ts`, registered once in `AppModule`:
- `ENSEMBLE_COMMENTS` <- the existing `MARWA_COMMENT_THREAD_PROVIDER` (no second CommentService).
- `ENSEMBLE_REVIEW_LINKS`: `verifyPurchase` reads the customer's own completed orders, rentals and bookings (null when none qualifies); `updateRating` writes product, service and company ratings from the average and count that `ReviewService` calculates from published reviews.
- `ENSEMBLE_CATALOG`: products and services through the real services (`toCartProduct`).

Verified: TypeScript check, production build, no circular dependency found by reading the injected services. **Not verified at runtime in a browser**: comment threads, rating updates after publish/hide/restore, wishlist and cart product reads.

## 3. Test results (earlier run; see section 9 for the latest)

| Suite | Result |
|---|---|
| auth (`core/auth/tests/run.mjs`) | 225 / 225 |
| AI offline (`core/ai/tests/run.mjs`) | 70 / 70 |
| integration layer (`core/integration/run-integration-tests.mjs`, incl. disputes, e-signature, i18n) | 65 / 65 |
| Abdallah | 273 / 273 |
| delivery rules (Dana) | 7 / 7 |
| AI live (`core/ai/tests/run.mjs live`, real Ollama) | 93 / 104 — all 11 failures come from ComfyUI not running (`comfy:false`); the concept image is not generated, so the vision tests that reuse it get no photo |
| `tsc --noEmit -p tsconfig.app.json` | clean |
| `ng build` | success |

Not run: browser end-to-end tests, real Firebase sign-in, ComfyUI image generation.

## 4. Implemented in this checkpoint (unit-tested, NOT verified against live services or in a browser)

- Supplier quality score (REV-10): pure scoring, service, on-demand admin panel. Weights are provisional until approved; no data = "Insufficient data".
- AI cart proposal: `preview_cart_item` (read) and `add_to_cart` (confirmed write). Revalidates product, company approval, stock, dates, availability and price drift; reports success only if `CartService` kept the line.
- Notification bell in the public navbar (same compact `NotificationCenterComponent` as the dashboards).
- Admin master-order read by `checkoutId` (`MasterOrderService.getByCheckoutIdForAdmin`, admin only, 404 = not found, other errors thrown). No admin page uses it yet.
- Already existing (Nada, not re-done): delivery quote model with pending vs quoted fee, feePayer, deliveryRef, legType and service lines in `members/nada/cart/unified-checkout.ts` (CART-07/08 at checkout level).
- Arabic/English with RTL (`core/i18n`), navbar/footer translated; other pages still English. Currency: JOD is contractual; other currencies only appear when `environment.exchangeRates.url` points to an approved source (none is configured, so no rate is invented).
- AI audit (`ai-audit.service.ts`): tool use is recorded (role, tool, result, reason, duration; no prompts or arguments) and admin-readable via `listForAdmin()`. LIMIT: stored in this browser only, not tamper-proof or platform-wide. A shared approved resource is needed; `sink` is the seam. Admin screen: `/admin/ai-audit` (linked from the admin home).

- Post-event analytics (`core/integration/post-event-analytics.ts`): deterministic report for completed events (budget vs confirmed spend, requirement/task completion). Unknown amounts stay unknown, never 0. Not yet shown on a page (Event Details belongs to Marwa).
- QR unit history (`unit-history.ts`): movements of one unit derived from rentals that stored `unitCodes`; empty means "no recorded movement".
- FAQ publication (`faq-knowledge.ts`): only published public FAQ entries become assistant knowledge text. Storage of FAQ entries is still the open ADM-08 decision, so nothing is wired to a store yet.
- Integration suite now 34 / 34.

## 5. Not done yet (nothing in this list is claimed as complete)

Section 5 of the first checkpoint is superseded by sections 6 and 8. What is still open:

- Blocked by external dependency: an approved Delivery company covering Amman (delivery contracts, quotations, linked/return shipments, HOME-04 Delivery; REV-09 code exists but no shipment can qualify until such a provider delivers); ComfyUI (image generation, redesign); `environment.disputesUrl` (the disputes MockAPI project); an approved exchange-rate source; a trusted WebAuthn verifier for passkey login; a shared resource for the AI audit log.
- Pending business approval: supplier quality weights (so the score stays admin-only and is not shown on public profiles), delivery fee payer, FAQ storage (ADM-08), decisions 7/28/29.
- Partially implemented: Arabic translation covers 26 of 96 templates (navbar, footer, home, about, contact, login, register, admin home, seller dashboards, cart service lines). Messages written in TypeScript (validation, toasts) and stored notification texts stay English.

## 6. Done after the member's approval (2026-12-09)

The member approved: shared API writes, translating other members' pages, building the e-signature despite AIF-24, a new disputes resource, and gallery moderation fields on `companies`.

- **Delivery category created on the shared API**: `categories` id 15 (`Delivery`, slug `delivery`, kind `service`) via `scripts/migrate-delivery-setup.mjs --apply` after a dry run. A second dry run proposes nothing (idempotent). Still blocked: no approved Delivery provider company exists, so no contract or shipment can be created (never fabricated).
- **RFQ (QUO-07/08) on `SmartEvent`**: list 200, filtered list with no match 404 (the app maps it to an empty list), POST 201, PATCH 200 for both award and revision payloads. The reported HTTP 500 could NOT be reproduced. The two test records created for this (ids 7 and 8, `eventId: zz-test`) were deleted afterwards.
- **Gallery moderation**: optional `hiddenGallery` on companies (admin only, the owner's `gallery` is never changed). Hide/restore buttons in Admin > Companies; the public profile hides them. Tested (`gallery-moderation.spec.ts`).
- **Disputes**: rules, service, customer page `/account/disputes` (menu: My Disputes), admin page `/dashboard/admin/disputes`. One open dispute per transaction, closed is final, a decision needs a note, no money moves. Needs `environment.disputesUrl` set to a MockAPI collection the team creates; until then both pages say "not set up" and nothing is written. Tested (`disputes/dispute.rules.spec.ts`).
- **Rental agreement e-signature**: typed-name signature with consent and a SHA-256 digest of the exact text, saved as optional `agreement` on the rental (`RentalService.signAgreement`, never overwrites). Shown on the rental details page, which also detects if the terms changed after signing. It is a simple electronic signature only: no identity verification, not tamper-proof. Tested (`e-signature/rental-agreement.spec.ts`).
- **Translations**: About, Contact and Login pages now use the dictionary (47 more keys, Arabic for each). Home, Register and the other pages are still English.

Latest run: integration 46/46, AI 70/70, auth 225/225 (navigation test updated for the new My Disputes link), Abdallah 273/273, Dana delivery 7/7, `tsc` clean, `ng build` success. Not verified in a browser.

## 7. Earlier decisions (superseded by section 6 where approved)

- E-signature: `BUSINESS-RULES.md` (AIF-24) says electronic signatures are postponed. Building it would break a team rule. Status: Pending Business Approval.
- Disputes: no resource, contract or task exists in `API-CONTRACTS.md` / `TASKS.md`, and no approved MockAPI project for it. A new resource needs the team's approval. Status: Blocked by External Dependency (needs an approved resource).
- Gallery moderation: the gallery lives in the `companies` resource (Tareq). Adding moderation fields to it is a change to another member's contract. Status: Pending owner approval.

## 8. Done in the last pass (2026-12-09; unit-tested, not verified in a browser)

- CART-07: service/venue/catering lines saved in the cart (`services` on the cart record), "Add to cart" on the booking form, "Send booking requests" from the cart (revalidated, duplicates skipped, a line removed only after the booking was saved). Requests only, no payment (decision 10).
- Admin master orders page (`/admin/master-orders`) with deterministic reconciliation of children vs. master totals (`master-order-reconcile.ts`).
- AI-EVT-04: deterministic event budget ledger (paid / confirmed / quoted / estimated / remaining) on Event Details (`event-money.component.ts`); unknown amounts reported, never 0.
- AI tools: the six stubs (`create_event`, `update_event`, `update_cart`, `create_booking_request`, `create_rfq`, `compare_quotations`) now work through `AiWorkspaceService`; every write asks the customer, re-checks the signed-in customer and ownership, and is reported done only from the saved record. New read tool `get_event_suggestions` (AI-SHOP-03/04): reminders from the customer's own upcoming events, done or linked items never suggested again.
- REV-09: a company review is verified by a delivered shipment of that Delivery provider for the customer's own order or rental (`delivery-review.ts`, validated with Dana's shipment rules).
- Review aggregates: regression test for publish / hide / restore / delete (`review-aggregate.spec.ts`).
- QR unit history shown under the unit lookup in Inventory.
- Translations: home, register, admin home, seller dashboards.


## 9. Final pass (2026-12-09, continued) — supersedes sections 3 and 5 where they differ

**Translations (requirement #31).** One system: `DICTIONARY` (i18n.ts) + `PAGE_DICTIONARY` (page-dictionary.ts, template texts) + `MESSAGE_DICTIONARY` (message-dictionary.ts, texts written in TypeScript), all `{ en, ar }`.
- Templates: static English in 133 templates replaced by `{{ 'key' | t }}` (attributes bound with `[placeholder]`, `[attr.aria-label]` …). `scripts/i18n-check.mjs`: 0 missing keys, 0 static English strings left (string coverage 100%), baseline `scripts/i18n-baseline.json` is empty, so any new untranslated text fails the check. The developer-only design-system showcase is excluded.
- TypeScript messages: the `tr` pipe / `translateText()` translates a known English message (errors, toasts, validation, status codes such as `under_review`, `"Known message: detail"`), and leaves anything else unchanged (user content, names). Applied to ~225 message/label/status bindings, ~150 template expressions with literals and bound attributes, toasts and notification titles/messages (stored notification records are not rewritten). ~1,300 TypeScript messages have Arabic (incl. component inputs such as "+ Add to compare"). Model-facing prompts and tool descriptions stay English on purpose.
- 4 defects fixed: keys used in templates but missing from the dictionary (`reg.address`, `reg.afterVerify`, `home.equipment`, `home.buy`).
- Browser check: home page in Arabic has `dir="rtl" lang="ar"`, no raw keys; English `ltr`. Remaining English on the page is company/product data. Known limit: sentences built from several pieces around values are translated piece by piece, so Arabic word order can be imperfect there.
- Bundle: the dictionaries add ~245 KB to the initial bundle (1.29 MB vs 1.05 MB budget) (build warning "initial exceeded maximum budget", not an error).

**Currency.** All literal `| currency:'JOD'` displays (79) use the `money` pipe; JOD always stays visible, a conversion is shown only as `(≈ …)` next to it, and only with a configured, fresh rate table (none is configured).

**Disputes.** Bookings can now be disputed; suppliers get a read-only page (`/dashboard/company/disputes`, `/dashboard/service-provider/disputes`, `DisputeService.forMyCompany`). No `disputes` collection exists in any configured project (GET 404 in all five) → `docs/EXTERNAL-ACTIVATION.md` §1.

**AI audit.** Records now carry `requestId` and `model`; admin page reads the shared store only when `aiAuditUrl` is set and keeps the local copy visible if that read fails; the local view no longer claims "platform" scope. No audit collection exists → EXTERNAL-ACTIVATION §2.

**Live AI.** 97 / 108. The 11 failures are explicit dependency failures: the readiness test reports `comfy:false, checkpoint:false`, the dependent tests report "Prerequisite failed: test 01 did not produce the generated concept image". No `reading 'type'` TypeError occurs. ComfyUI cannot start: the checkout has no PyTorch and no SDXL checkpoint → EXTERNAL-ACTIVATION §5.

**Business decisions** (BUSINESS-RULES "Still open"): 7, 10, 18, 28, 29, delivery fee payer and quality weights are still open; the code follows the proposed defaults (no refund for early return, service bookings are requests without payment, fee payer per contract with "pending" when unset, quality score admin-only with "Insufficient data").

**Tests (latest run):** auth 225/225, AI offline 74/74, integration 81/81, booking availability 29/29, Abdallah 273/273, Dana delivery 7/7, AI live 97/108 (ComfyUI), i18n check OK, `tsc -p tsconfig.app.json` clean, `ng build` success.

## 10. DFD gap work (2026-12-09, uncommitted)

Measured against the team's four DFD PDFs: [DFD-COVERAGE.md](DFD-COVERAGE.md). Coverage moved from 139 ✅ to 189 ✅ of 222 cycles (24 🟡, 7 ⛔, 2 ❌).
- **Supplier RFQ:** quote-requests page for companies and providers, plus an admin RFQ overview. Quotes are appended as versions to Marwa's RFQ records (same resource); it is not atomic on MockAPI.
- **Delivery contracts are two-sided:** `proposed` → provider accepts or declines; either side ends with a reason. Admin delivery oversight page with exception resolution, and delivery reports for the provider and the admin.
- **Marwa's 4 `main` pages** were applied to the working tree with `git apply` (no merge commit). `event-details.component.html` was merged by hand, so it may conflict when `main` is merged later; keep the translated version.
- **Category steps per service category:** optional `milestones` on bookings (Dana's resource; new optional field).
- **Other gaps:**
  - customer order cancel while `placed` (new `OrderService.cancelByCustomer`, Yaqeen's file)
  - pre-checkout notes
  - event attention panel
  - provider financial report
  - admin request-correction (Sara's companies page)
  - support triage (Sara's inbox)
  - AI audit denied filter
  - AI knowledge page
- **Other members' files edited (owners must review):**
  - Yaqeen: order service, order details, cart module, checkout template
  - Dana: booking service and model, my-bookings, provider bookings, services and service-provider modules
  - Sara: sidebar, admin home, companies, contact inbox
  - Marwa: event-details template, events module
  - Starter owner: docs
  - All new logic is in `core/integration/`.
- **Tests:** auth 225/225, AI offline 74/74, integration 106/106, booking availability 29/29, Abdallah 273/273, Dana delivery 7/7, i18n check OK (3,300+ keys), `tsc` clean, `ng build` success. Bundle 1.34 MB vs a 1.05 MB budget (warning).
- **Not done here:**
  - The new pages were not walked through in a browser with signed-in accounts.
  - No live MockAPI record was created or changed by me.
- **Follow-up, same day (SP21, AD50):**
  - Service providers can now propose delivery contracts and request a delivery leg for a confirmed booking (`/dashboard/service-provider/delivery`).
  - Shipments may carry `bookingId` with `sourceType: 'booking'`. This is a new optional field on the shared `/deliveries` records, and Dana's `delivery-rules.ts` was extended to read it.
  - Admin risk overview at `/dashboard/admin/risks`. It is read-only; the assistant summary cannot call tools.
  - Tests: integration 113/113, Dana delivery 7/7, all other suites unchanged and passing, i18n OK, `tsc` clean, build OK (1.35 MB, budget warning).
  - Coverage: 193 ✅ / 22 🟡 / 7 ⛔ / 0 ❌.
- **Partial cycles, part 1 (stopped at the usage limit):**
  - Translation dictionaries are lazy chunks; the message dictionary loads only in Arabic. Initial bundle went from 1.35 MB to 758 kB with no budget change.
  - Delivery trips, fleet, replan and settlement (SP57, SP61, SP62, SP67, SP68, ED06).
  - Admin deposit and refund review (AD28, AD39).
  - Tests: integration 121/121, all other suites unchanged and passing; i18n OK; tsc clean; build OK.
  - Coverage: 201 ✅ / 14 🟡 / 7 ⛔.
  - Not done: ED04, O17, O32, O39, C14, C40, SP33, SP38.

## 11. Final 18-gap closure (2026-12-09, uncommitted) — supersedes section 9 where they differ

**Approvals.** Decisions 7, 10, 18, 28, 29, the delivery fee payer and the REV-10 weights were approved by **Tariq**; they are recorded as Tariq's approval only (not team or instructor approval). Owner approvals for the files below (Yaqeen, Abdallah, Dana, Nada, Marwa, Sara) were **relayed by Tariq**; each owner should still review the diff.

**Other members' files changed in this pass:**
- Yaqeen: `rental.service.ts`, `rental-estimate.ts`, `availability.service.ts`, rental order details, rental checkout, cart checkout page, `cart-checkout.service.ts`, `payment.component.ts`, `order-rental-alerts.ts`, `master-order.service.ts` (`allocations`, `addAllocation`), `order-rental-workflows.test.mjs` (loader list only)
- Abdallah: `product-rules.ts`, manage-products template, `stale-update.ts`, product-details template (customize link); `product.model.ts`, `availability-periods.ts`, `product-record.ts` (`bufferDays`)
- Dana: `booking.model.ts` (optional `paymentRequired`, `payment`, `concepts`), `booking.service.ts` (`payByCustomer`, `shareConcept`, `answerConcept`, execution waits for payment), My Bookings, provider manage-bookings
- Nada: contact page (published FAQ), `cart-catalog.service.ts` (buffer)
- Sara: sidebar (Access log), admin module (access route)
- Marwa: none edited (`event.helpers.ts` is only read by a test)
- Starter owner: both environment files (`exchangeRates.url`, `faqUrl`), language switcher (rate attribution)
- AI (Tariq): `ai-rag.service.ts` (published FAQ), `ai.service.ts` + `registry.ts` (supplier score in comparisons), `harness.spec.ts` (stand-ins), `features/ai/forms/vision.ts` (document analyser accepted empty "not stated" fields; found by the live suite)

**Shared data.** No MockAPI record was created or changed. `disputes`, `aiAudit` and `faq` answered 404 to read-only GETs. ComfyUI was installed locally (venv, PyTorch 2.14.1+cu126, RTX 3070 detected, `sd_xl_base_1.0.safetensors`) with the downloads Tariq approved.

**Tests:** integration 158/158, auth 225/225, AI offline 74/74, booking availability 29/29, Abdallah 273/273, Dana delivery 7/7, rentals workflow 5/5, i18n check OK (100%), `tsc` clean, `ng build` success: initial 775.50 kB raw / 202.95 kB transfer, no budget warning (budget unchanged). AI live 108/108 (real Ollama models and local ComfyUI SDXL), then the document analyser 5/5 in a row after its fix.

**Not done:** no browser walkthrough with signed-in accounts (port 4200 is in use by another session); passkey, `disputes`, `aiAudit` and `faq` need the external actions in EXTERNAL-ACTIVATION.

## 12. Final integration audit and R-01…R-06 closure (2026-12-09, uncommitted)

Full report: [FINAL-INTEGRATION-AUDIT.md](FINAL-INTEGRATION-AUDIT.md). In short:

- **10 confirmed defects fixed:**
  - customer-only transaction creation
  - AI holding statuses
  - missing rental-availability provider and the checkout blocked-period check
  - revenue with early-return refunds
  - master-order reconciliation with paid bookings and date changes
  - stale decision-7 text
  - silent admin-risk failures
  - stuck booking form
  - admin home error
  - stale comments
- **R-01:** AI rental pricing now calls checkout's `rentalCost`/`rentalDays` (nights; the weekly rate from 7 nights; one deposit per rental line).
- **R-02:** AI availability uses the shared `rentableUnits` rule (decision 28), which is also added to the direct rental pages, the AI cart proposal and the supplier calendar clash check.
- **R-03:** the Home provider strip shows the 8 real service categories (ids 1–7 and 15), linked to `/companies?category=<id>` and `/companies/delivery-partners`. `ADMIN_CONTENT` stays unconnected: static page-text storage is open decision 18, so AD18 is now 🟡.
- **R-04:**
  - the admin sidebar now links Inventory review
  - Event Details section links use the Router
- **R-05:**
  - one list-read rule (`core/data/api-read.ts`): only a filtered 404 counts as an empty list
  - an unfiltered 404, a non-array body, a network, 401/403/429 or a server failure is now an error
  - all 17 resources answered 200 with an array (GET only)
- **R-06:**
  - a direct rental payment records one master order per checkoutId (idempotent)
  - the payment also checks blocked periods
  - the admin page shows legacy standalone checkouts as such
- **Shared data:** no shared record was created or changed. The only API calls were read-only GETs.
- **DFD:** 216 ✅ / 2 🟡 (C19, AD18) / 4 ⛔ (C02, AD27, AD46, AD51) / 0 ❌. 70 rows name an automated test.
