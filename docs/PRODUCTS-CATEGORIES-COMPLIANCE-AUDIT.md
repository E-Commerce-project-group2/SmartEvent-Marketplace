# Products, Categories & Inventory — Compliance Audit

**Date:** 2026-12-11
**Scope:** Abdallah's own modules only — Products, Categories, Inventory, and their direct integration points into other members' features (cart/wishlist, reviews/comments, events). No other member's module was audited independently.
**Method:** the original Project Brief docx (extracted to plain text directly from its XML, since it can't be opened as a binary file) is the primary source of truth, quoted verbatim throughout. Cross-checked against `TASKS.md`, `docs/BUSINESS-RULES.md`, `docs/ARCHITECTURE.md`, `docs/BRIEF-COVERAGE.md`, the QA End-to-End handoff, actual source code (read in full for the core files), and live, read-only browser verification signed in as `company1@smartevent.test` on the project's own dev server (localhost:4300, commit `1a06144`).
**Restrictions honored (through 2026-12-11's investigation passes):** no code or live MockAPI data was modified; nothing was redesigned; no new automated tests were written; nothing was pushed or merged. One add-product dialog was opened to confirm form fields, then closed with Escape — no record was created or changed.
**Update, 2026-12-11 (Final Approved Actions pass):** two explicitly-approved changes were then executed — see Part 6 at the end of this document for the full per-item report. Everything else in this document (Parts 1–5) still reflects read-only investigation.
**A task ID or a passing test is not, by itself, evidence that a feature is brief-required** — that distinction is made explicitly below for every row.

> **Approved decisions (2026-12-11, recorded here, not yet implemented):**
> 1. **Offer type "both"** — keep sale-only/rental-only, remove "both" from the supported workflow, document it as an **intentional deviation from the brief**. Existing "both" products and their linked orders/rentals must be reviewed before any live-data migration (§1.5 and Part 4 below).
> 2. **QR equipment tracking** — **keep** it. The original §1.6/Part 3 classification below ("Extra and unnecessary", "contradicts the postponement record") is corrected: brief AI feature #23 explicitly names *"QR codes or barcodes"* as an **optional** capability of Smart Inventory & Equipment Tracking, so this is brief-mentioned, not scope creep. Integration and completeness were re-verified — see Part 4.
> 3. **Categories** — leave unchanged; no action.
>
> These are recorded decisions only. Nothing below has been implemented, no live data has been migrated, no code changed, nothing pushed. Part 4 lists what each decision would require and its dependencies, for your review before implementation.

---

## Part 1 — Products

### 1.1 Products Listing (brief #6)

> *"A grid displaying products, photos, names, owning companies, prices, offer type, rating, and availability. Includes filters by category, price, location, company, sale or rent, rating, and date."*

Live-verified at `/products`: grid cards show photo placeholder/image, name, company, city, price (sale and/or rent), offer-type badge, rating (or "No ratings yet"), in/out-of-stock. Live-verified **Filters** panel: category (nav strip, all 7 brief categories by name), offer type (All/Sale/Rent buttons), price (min/max JOD), location (city text), company (dropdown of real companies), rating (4 tiers), event date. All 7 brief-named filters are present and working.

| Status | Fully compliant |
|---|---|

Extras beyond the brief on this page: a Condition filter, an Availability (in-stock/out-of-stock) filter, a sort dropdown (brief only requires sort on Advanced Search, #10, not on Listing), and an "AI Search" button (semantic/photo search — see §1.9). None of these conflict with the brief; classified **Extra but useful**, except the AI Search entry point, which is sizeable added scope for a page the brief scoped narrowly — **Extra and arguably unnecessary** for this specific page (semantic search belongs more naturally under Advanced Search, where the brief already expects multi-filter search).

*Routing note:* `/products`, `/products/:id`, `/products/compare` are served by thin re-export shims in `features/public/marketplace/pages/...` that just `export { X } from '.../members/abdallah/products/...'`. The real implementation lives in `members/abdallah/`. This is the same bridging pattern used everywhere between the documented `members/<name>/` layout and the actual `features/<area>/` routing layout — not a duplication or dead code, just an unlabeled convention.

### 1.2 Product Details (brief #7)

> *"Multiple photos, name, description, company, sale price, daily/weekly rental price, quantity, condition, specifications, rental terms, reviews, and similar products. Allows direct purchase or selecting rental duration and quantity and checking availability. [...] post comments, reply [...], like or react [...] product ratings and written reviews..."*

Live-verified on a real product (`/products/3`, "Lounge Sofa Set"): photo carousel (2 photos, prev/next/thumbnail controls), name, description, company (linked), daily **and** weekly price, "Stock for rent: 12", condition ("New"), specifications (fabric, size), rental terms text, date-range + quantity rent panel with a live total, "Compare this product" button, Specifications/Reviews(0)/Comments tabs, 3 similar products.

| Status | Fully compliant |
|---|---|

Reviews/comments and the wishlist toggle are correctly **slotted**, not reimplemented: `product-details.component.html` embeds Nada's `<ensemble-review-panel>`/`<ensemble-comment-thread>` by `targetType:'product'`, and the listing embeds `<ensemble-wishlist-toggle>`. Cart hand-off goes through a clean adapter (`members/abdallah/products/cart-product.ts` → Nada's `CartService`), not a duplicated cart implementation. This is the correct integration pattern and was the only thing checked on Nada's side, per scope.

### 1.3 Compare Products (brief #8)

> *"Compare products from different companies by price, specifications, size, rating, rental price, and availability."*

Live-loaded at `/products/compare`. All 6 brief fields present (confirmed by code read: `compare-products.component.html`), plus condition, weight, delivery fee/deposit, and a plain stock summary — all of which directly support the brief's rental-cost requirement.

| Status | Fully compliant, with useful extras |
|---|---|

### 1.4 Advanced Search — products portion (brief #10)

> *"Search for products, services, and companies using multiple filters and sort results by price, rating, and popularity."*

Live-verified at `/products/search`: one search covers companies, products, and services/venues/catering in a single results page, with category/offer/price/condition filters and sort by price (both directions), rating, popularity ("Most reviewed"), name, newest.

| Status | Fully compliant |
|---|---|

### 1.5 Equipment sale/rental mechanism (brief §5) and Manage Products core (brief #42)

> *"...a company can choose For Sale or For Rent (or both)... Set the sale price and daily or weekly rental prices... Specify available quantities and availability periods... Define rental, delivery, and return terms, along with any security deposit or additional fees."*
> *"42. Manage Products — Add, edit, and delete products, and update prices, quantities, photos, and offer type (sale, rent, or both)."*

Core CRUD is solid and **fully compliant**: add/edit (`manage-products.component.ts` `openAdd`/`openEdit`/`save`), sale price, daily/weekly rental price (with a real anti-gaming check that the weekly price must actually discount vs. 7× daily), available quantities (two separate pools, sale and rent), availability periods with blocked dates, rental/delivery/return terms, deposit, extra fees, and up to 8 photos. Live-verified: the Add Product dialog has every one of these fields.

**Offer type "both" — now an approved, intentional deviation from the brief (decided 2026-12-11):**

> Brief #42 says offer type is "sale, rent, **or both**"; brief §5 says "For Sale or For Rent **(or both)**"; brief §3.1 says "Sell equipment directly, rent it out for specific periods, **or offer both options together**." All three brief passages name "both" as a required option. **This audit's role is to record the deviation accurately, not to relitigate it** — you have approved removing "both," so the finding below is now documentation, not an open contradiction.

`core/services/product-record.ts`'s `validateDraft()` rejects `offerType: 'both'` outright, and the live Add/Edit form's "Offer type" dropdown only offers **"For sale"** / **"For rent"** — "both" is not selectable for a new or edited product (confirmed by opening the live Add Product dialog). This was already coded ahead of approval, per `docs/OFFER-TYPE-MIGRATION.md`'s own earlier caveat that it was "a proposal, not a migration that has run." That approval gap is now closed by your decision above — **the code's current behavior (new/edited products cannot be "both") is correct and matches the approved decision; no code change is needed for the validation/UI side.** What remains is the live-data side: `OFFER-TYPE-MIGRATION.md` recorded 13 live "both" products on 2026-12-10; a fresh, read-only re-check today found only **2 remain** (ids `1` "Banquet Chair" and `12` "LED Video Wall Panel", both company 1) — the other 11 were apparently already converted or removed by other activity on the shared data since that document was written. See Part 4 for what reviewing and migrating these two actually requires.

| Status | **Approved intentional deviation from the brief** — code behavior is correct; live-data migration for the 2 remaining "both" products is pending your review of Part 4 |
|---|---|

### 1.6 Additions inside Manage Products beyond brief #42's scope

Brief #42 is one sentence: add/edit/delete, prices, quantities, photos, offer type. The live page (and the dialog opened during this audit) also contains:

| Addition | What it does | Classification |
|---|---|---|
| AI seller assistant | Suggests name/description/category/tags from a photo or notes; human must click "Use" before it enters the draft, and `save()` is a separate explicit action | Extra but useful — real anti-hallucination guard (strips invented measurements), confirmed human-confirm-before-publish |
| AI photo enhancer | Client-side brightness/contrast filter + an optional real ComfyUI sharpen/upscale pass; output is a **download only**, never auto-replaces a photo | Extra but useful — lowest-risk of the four AI additions since there is no write path at all |
| AI condition checker | Vision-model damage detection on up to 4 photos; the condition grade is derived only from findings the seller explicitly ticks as confirmed, never from the raw AI output directly | Extra but useful — closely matches the brief's own AI-feature #11 wording even though #11 itself isn't brief-required for this page |
| AI price advice | A real statistical calculation (median of ≥3 comparable live listings, adjusted by utilisation) — explicitly **not** a language-model call | Extra but useful |
| Unit codes & QR labels | Per-unit code range + printable QR labels + lookup/camera scan (`core/services/unit-codes.ts`, `qr-code.ts` — a from-scratch QR encoder, cross-validated against `libquirc`) | **Correction (2026-12-11): this is brief-mentioned, not scope creep.** Brief feature #23 ("Smart Inventory & Equipment Tracking") explicitly says *"The system can integrate QR codes or barcodes..."* — an optional capability the brief itself names. **Decision: keep.** See Part 4 for the integration/completeness re-verification. |
| Cargo/vehicle-capacity fields (width/length/height/weight) + "No cargo info" badge on every list row | Feeds a delivery-logistics calculation (`core/services/cargo.ts`) that belongs to the delivery/shipment module, not product management | **Extra and unnecessary** — cross-module logic surfacing inside a product CRUD page; harmless (optional, informational) but out of scope for #42 |
| Stale-write / optimistic-concurrency check | Warns if the product changed elsewhere since the form opened | Extra but useful — real data-loss protection, no brief conflict |
| Equipment "package" editor (bundle of the company's own products at one price, own tab "Packages", own storefront page) | A second full CRUD surface inside the same page | **Extra and unnecessary** — the brief has no packages concept for products at all (only services/venues have packages); it is a pure equipment-only bundle, so it's technically distinct from the equipment+service combined package the team's own `BUSINESS-RULES.md` records as "not built," but it is still a sizeable un-requested feature folded into a page the brief scoped to single-product CRUD |

### 1.7 Admin side (brief #54) + an extra admin page

> *"54. Manage Products (Admin) — Review and manage products listed for sale and rent."*

`admin-manage-products.component.ts` loads products and packages, filters by status/query, and can suspend/restore (`ProductService.setStatus`) — **Fully compliant**, including packages in the same view (reasonable, since packages are still product-shaped records).

A second, separate page — `features/admin/admin-inventory-review.component.ts` — runs a stock/offer-type conflict audit (sale stock vs. live orders, rental stock vs. live rentals) across every company, for admin triage. This is not "reviewing and managing products listed for sale and rent" in the brief's literal sense, and it is not one of the brief's named 59 pages or a page in `docs/ARCHITECTURE.md`'s page-coverage table.

| Status | **Extra page not in brief** — useful for operational data-integrity monitoring, but additional scope |
|---|---|

### 1.8 Inventory Management (brief #44)

> *"44. Inventory Management — View available, sold, and rented quantities, and ensure approved orders do not exceed available stock."*

Live-verified at `/dashboard/company/inventory` as `company1`: a table of all 28 products with For sale / For rent / Sold / Rented now / Reserved columns, a "Needs attention" filter (4 flagged rows), a low-stock/out-of-stock summary, and a "Most requested" panel. **Fully compliant** with the view requirement.

**"Ensure approved orders do not exceed available stock"** — confirmed enforced in code, not just checked: `stock-rules.ts`'s `applyStockChange` throws unconditionally if the resulting stock would go negative ("There are not enough units in sale/rental stock"), called from `StockService.change()`, which re-reads the product immediately before writing. `order.service.ts` also pre-checks stock before confirming an order.

| Status | Fully compliant |
|---|---|

**Live data anomaly observed during this audit** (not something I caused — the dialog opened was cancelled, nothing was written): the Inventory page itself currently flags "Reception Desk" as needing attention: *"The product is not offered for rent, but 5 rentals (224 units) are still active. 20 units are waiting to be confirmed, but sale stock is 0."* The page's own self-diagnostic is working correctly (it is designed to surface exactly this kind of legacy/inconsistent data) — but it confirms that **right now, in the live shared MockAPI data, stock and offer-type are out of sync for at least one real product.** This looks like leftover state from earlier testing activity on this branch, not a new bug introduced by this audit. Worth a look before the next demo, since it's visible on a live dashboard.

**Overlapping-rental prevention** — confirmed still exactly the documented, client-side-only limitation (`docs/BUSINESS-RULES.md`, "Known limitations of MockAPI"): a single approval does throw if it would exceed stock, but the read-then-write has no lock, so two concurrent approvals can both pass the check before either writes. This is unchanged, not a regression.

### 1.9 AI-powered product features (brief §8, features #3, #8, #9, #10, #11, #15, #19)

Flagged up front: `TASKS.md`'s "Future phase: AI integration" and `docs/BUSINESS-RULES.md` both say AI implementation is postponed and "not assigned to any member" — yet all of the below exist, are wired into the live Manage Products UI, and are unit-tested. This document does not resolve that contradiction; the features are audited on their merits as shipped.

| Brief # | Feature | Implementation | Human-confirms-before-publish? | Status |
|---|---|---|---|---|
| #9 | AI Seller Assistant | Real local-model vision/text call; suggests name/description/category/tags — does **not** suggest a starting price (deferred to #19 instead) | Confirmed present | Partially compliant — brief explicitly asks this feature for a starting price too |
| #10 | AI Image Enhancer | Deterministic filter + real ComfyUI sharpen/upscale; **no background removal at all**, despite the brief specifically naming it | Confirmed present (download-only, no write path) | Partially compliant — background removal is a named, specific gap |
| #11 | AI Condition Checker | Real vision model; grade is derived only from seller-confirmed findings | Confirmed present, strictest of the four | Fully compliant |
| #19 (equipment side) | AI Dynamic Pricing Advisor | Explicitly **not** a model call — a deterministic median-of-comparables calculation; no seasonal-trend modeling | Confirmed present | Partially compliant — real data-backed, but not "intelligent"/demand-aware pricing as described |
| #15 (semantic/visual search) | `searchByPhoto()`/`searchByMeaning()` | Real embedding-based ranking; photo path uses a real vision model to describe the photo, then text-searches | N/A (buyer-facing, not a publish flow) | Extra but useful — a legitimate #15 implementation, but it is not feature #3 (equipment-quantity recommendation for an event), and isn't labeled as either in the UI |
| #3 | AI Equipment Recommendation | **Not implemented** by the semantic-search module (no event-size/quantity-planning logic found) | — | Missing (in this module; may exist elsewhere, out of scope to confirm) |
| #8 | AI Availability Assistant | `ai-availability.ts` is actually just an AI-service health-check utility (is Ollama/ComfyUI reachable, which models installed) — **not** the customer-facing date/quantity/alternatives feature the brief describes | — | Missing — the file name is misleading; the actual brief feature does not exist in this module |

### 1.10 Integration with cart, wishlist, reviews, and events

Checked as integration points only, per scope (Nada's and Marwa's own service/logic internals were not audited):
- **Cart/wishlist:** clean adapter + slotted component, no duplicated logic (§1.2). **Fully compliant.**
- **Reviews/ratings:** slotted `<ensemble-review-panel>`, product's own `product-rating.ts` recalculates the aggregate from the review source after each change, consistent with the documented "copied values must be recalculated" rule. **Fully compliant.**
- **Event integration:** `members/abdallah/products/picker/item-picker.component.ts` is the shared item picker Marwa's Event Requirements page uses to search and link a product/category — this is Abdallah's side of a cross-member contract, and it was not found to duplicate anything. **Fully compliant** (not deep-audited further, per scope).

---

## Part 2 — Categories

> *"56. Manage Categories — Add, edit, and delete product and service categories."* / *"4. Types of Equipment [...] must provide clear categories [...] including: [7 named categories]"*

| Capability | Brief / team source | Status |
|---|---|---|
| Public + admin category listing | Brief #6/#10/#56 | Fully compliant |
| Product/service category separation | One shared `Category{kind:'product'|'service'|'venue'|'catering'}` model; brief #56 itself says "product **and** service categories" | Fully compliant (service/venue/catering as formal CRUD category rows is a reasonable team extension of brief intent, not a contradiction) |
| Create | Brief #56 "Add" | Fully compliant |
| Edit | Brief #56 "edit" | Fully compliant |
| Activate/deactivate | Not literal brief text — team decision, used as the safety fallback when delete is blocked | Extra but useful |
| Delete | Brief #56 "delete" (literal word) | Fully compliant — confirmed a **true hard `DELETE`** request when the category has zero dependencies and the admin confirms, not merely a soft-deactivate |
| Dependency validation before delete | Not brief text — team safeguard | Fully compliant, and the dedicated test (`category-safe-delete.spec.ts`) was confirmed to exercise the exact same gate order as the real service, not a divergent mock |
| Integration with products | Brief #56/#4 implied | Fully compliant — one shared `categories` collection referenced by `categoryId`, not duplicated |
| Integration with companies | Brief #56/#4/#6 implied | Fully compliant — `serviceCategoryId`/`specializationCategoryIds` reference the same shared collection |

**The exact 7 brief-named equipment categories are present, correctly named, and verbatim** (confirmed against `docs/sample-data/categories.json`): Furniture & Venue Setup Equipment; Sound & Lighting Equipment; Screens & Display Devices; Stages, Platforms & Exhibition Equipment; Decoration & Styling Equipment; Photography & Documentation Equipment; Other Equipment & Supplies. No drift. The team-approved 8th service-provider category ("Delivery") also exists and is correctly recorded as a team decision in `docs/BUSINESS-RULES.md`, not brief text.

---

## Part 3 — Contradictions and process issues found (reported, not resolved)

1. ~~Offer type "both" is blocked in code/UI, but three separate brief passages require it as an option.~~ **Resolved by your 2026-12-11 decision**: this is now an approved, documented deviation from the brief (§1.5). Still open: `docs/OFFER-TYPE-MIGRATION.md` and `docs/BUSINESS-RULES.md` (open decision 6) both still read as "proposal, not yet approved" and should be updated to reflect that it now is.
2. ~~Unit codes/QR labels contradict `docs/BUSINESS-RULES.md`'s `AIF-23` postponement.~~ **Corrected by your 2026-12-11 decision and a re-read of the brief**: brief #23 itself names QR/barcodes as an optional capability, so this was a misclassification in the first draft of this audit, not a real brief conflict. `docs/BUSINESS-RULES.md`'s `AIF-23` row ("postponed") is the thing that's now stale and should be updated to match the decision to keep this feature.
3. **AI product features (seller assistant, image enhancer, condition checker, price advice) are fully built and live**, while `TASKS.md`'s "Future phase: AI integration" and `BUSINESS-RULES.md`'s "Decided" table both say AI is postponed and unassigned. (Same pattern already flagged project-wide in the earlier full audit; repeated here because it directly touches this module. No decision was given on this one — still open.)
4. A live data inconsistency (Reception Desk's stock/offer mismatch, §1.8) is currently visible on the real Inventory dashboard — flagged for attention, not fixed, per the no-live-data-edit restriction.

---

## Part 4 — Required changes and dependencies for the approved decisions

**Nothing in this part has been implemented. It is read-only review and planning, reported for your approval before any code or data changes, per your instruction.**

### 4.1 Offer type "both" — live-data review (read-only; no record changed)

A fresh, read-only check of the live MockAPI data (`https://6abb8256b2118ed7abb8cb8f.mockapi.io/api/products`, cross-referenced against Yaqeen's live `orders` and `rentals` resources) found only **2** products still saved as `offerType:'both'` today — not the 13 that `OFFER-TYPE-MIGRATION.md` recorded on 2026-12-10. The other 11 have already moved off "both" through other activity on the shared data since that document was written; no action is needed for those.

| Product | Company | Sale stock | Rental stock | Linked orders (by current productId + matching nameSnapshot) | Linked rentals | Migration risk |
|---|---|---|---|---|---|---|
| `1` Banquet Chair | 1 (Royal Events Equipment) | 3 | 25 | **9**: 2 `placed`, 1 `confirmed`, 5 `delivered`, 1 `cancelled` | **5**: 3 `pending`, 1 `approved`, 1 `rejected` | **Real, active dependency.** Several orders/rentals are still open (`placed`, `confirmed`, `pending`, `approved`), so neither pool can simply be zeroed without affecting live, in-progress customer requests. Needs company 1's owner to choose a single final mode (or a split into two companies, as `OFFER-TYPE-MIGRATION.md` already proposed) before any conversion. |
| `12` LED Video Wall Panel | 1 (Royal Events Equipment) | 0 | 0 | **0 genuine matches** — see caveat below | **0** | **Low risk.** Both stock pools are already empty and no real order or rental references this specific product. Safe to convert to a single mode (or archive) without touching any live transaction record. |

**Data-integrity caveat found while checking this:** 3 orders in the live data reference `productId: "12"`, but their `nameSnapshot` reads *"Wireless Handheld Microphone"* — a product that no longer exists under id `12` today (id `12` is now "LED Video Wall Panel"). This confirms the live `products` collection has been reseeded/renumbered independently of `orders`/`rentals` at some point, and a naive "match by productId alone" would have falsely counted those 3 historical, already-`delivered`/`completed`/`shipped` orders against LED Video Wall Panel. They were excluded above by cross-checking `nameSnapshot`. This is a pre-existing data-hygiene issue in the shared dataset, not something this audit caused — worth noting if anyone else later searches orders/rentals by raw `productId`.

**Decision recorded 2026-12-11: Banquet Chair (ID 1) stays unchanged** — its 9 open/closed orders and 5 rentals (including still-`pending`/`approved` ones) make any conversion risky without the company owner's explicit choice, so it is left exactly as-is, `offerType:'both'`, for now. No further action planned for it in this pass.

**Decision recorded 2026-12-11: prepare (do not run) a rental-only conversion for LED Video Wall Panel (ID 12).** Confirmed again, specifically for this record: `stock.forSale: 0`, `stock.forRent: 0`, and **zero genuine linked orders or rentals** (the only `productId:"12"` matches in the live data are 3 historical orders whose `nameSnapshot` is "Wireless Handheld Microphone" — a different, no-longer-existent product under a reused id; excluded, see the caveat above). This is the lowest-risk conversion possible: nothing with a real transaction history is touched.

**Prepared conversion spec (not executed — for review only):**

| Field | Current value | Proposed value | Why |
|---|---|---|---|
| `offerType` | `"both"` | `"rent"` | The approved rule: sale-only or rental-only, never both |
| `sale` | `{ price: 780, currency: "JOD" }` | `null` | No longer a sale-type product |
| `salePrice` | `780` | `null` | Flat mirror of `sale.price`; cleared alongside it |
| `rental` | `{ dailyPrice: 42, weeklyPrice: 231, deposit: 0, minDays: 1, maxDays: 30, lateFeePerDay: 0, deliveryFee: 0, earlyReturnPolicy: "no_refund", terms: [...] }` | **unchanged** | Already fully populated and valid; rental-only mode keeps it exactly as-is |
| `dailyRentalPrice` / `weeklyRentalPrice` | `42` / `231` | **unchanged** | Flat mirrors of `rental.dailyPrice`/`weeklyPrice` |
| `stock.forSale` | `0` | `0` (or field removed) | Already zero; sale pool becomes irrelevant either way |
| `stock.forRent` | `0` | `0` | **Unchanged — this is a data-shape fix, not a restocking.** Whether to actually give it rentable units is a separate business decision for company 1's owner, out of scope for this conversion |
| `quantity` / `availableQuantity` (legacy flat fields) | `0` / `0` | **unchanged** | Already zero; not part of the offer-type shape |
| id, companyId, rating, status, images, specs, name, category, location, history | — | **unchanged** | Never touched by an offer-type conversion, per `OFFER-TYPE-MIGRATION.md`'s own rule |

**How it would be applied, if approved:** through `ProductService.update()` only (never a raw `PUT`), the same way `OFFER-TYPE-MIGRATION.md` already specifies for every "both" record. **Not run.** Waiting for your go-ahead to actually execute this one write.

**Documentation follow-up (not yet done):** update `docs/BUSINESS-RULES.md` open decision 6 and `docs/OFFER-TYPE-MIGRATION.md`'s own status line to record that the "both" removal is now approved (not a pending proposal), and that Banquet Chair is deliberately left as a known, accepted legacy exception rather than an oversight.

### 4.1b Backward compatibility with legacy "both" products — confirmed, no change needed

Re-checked per your instruction to preserve it: Product Details, Products Listing, Compare Products, and Inventory Management all branch on whether `product.sale`/`product.rental` are present (non-null), not on the `offerType` string itself (confirmed in `members/abdallah/products/product-rules.ts` and the listing/details/compare components). This means:
- Banquet Chair and LED Video Wall Panel (while still `'both'`) continue to display, price, and transact on **both** sides correctly today — confirmed live in the earlier audit pass ("Banquet Chair... Sale + rental" rendered correctly on `/dashboard/company/products`).
- After LED Video Wall Panel's conversion (once approved), it will display and transact as a normal rental-only product — the display logic needs no change, since it already keys off `rental` being present and `sale` being `null`, exactly like every other rental-only product in the catalog.
- **No code change is needed anywhere to "preserve" this compatibility — it already works this way.** The only risk to backward compatibility would be if someone later changed the display components to branch on the `offerType` string instead of on `sale`/`rental` presence; worth noting as a constraint for any future change in this area, not an action item today.

### 4.2 QR equipment tracking — integration and completeness re-verification

Re-checked against brief #23's own wording: *"a centralized system to manage and track... availability, location, condition, and rental status... can integrate QR codes or barcodes to facilitate equipment identification, handover, return, and inventory updates."*

| Capability | Status | Evidence |
|---|---|---|
| Equipment identification | **Built and working.** A product holds a code range (`products.tracking: {prefix, first, count}`); `unitCode()`/`unitCodes()` derive `CH-0001`…`CH-0020`; `qrText()`/`parseQrText()` encode/decode `SE-<companyId>-<productId>-<code>`; `qr-code.ts` is a real, from-scratch ISO/IEC 18004 QR encoder (cross-checked against `libquirc` in `verification/qr-decode-check.mjs`); `labelsHtml()` prints a label sheet. Live-verified: the Inventory page's "Unit codes and QR labels" panel and the Manage Products "Code prefix / Units to label" fields both render. | `core/services/unit-codes.ts`, `core/services/qr-code.ts` |
| Handover recording | **Not built.** `rentals.unitCodes` — the field that would record which codes went out on a specific rental — does not exist anywhere in the write path: a repo-wide search of `rental.service.ts` and `order.service.ts` found no reference to it at all. `unit-history.ts`'s own doc comment says plainly: *"it exists only for rentals that stored `unitCodes` (a proposed field, not required today)."* `unit-codes.ts` itself says: *"recording the codes on the rental at hand-over belongs to the rentals owner."* Confirmed live: the Inventory page's own help text says *"Which rental holds a unit is shown when the rental records its codes at hand-over, which is not done yet."* | `core/integration/unit-history.ts:4-7`, `core/services/unit-codes.ts:103-107`, confirmed absent in `features/customer/rentals/rental.service.ts` |
| Return recording | **Not built**, for the same reason as handover — there is no write path for `unitCodes` at any rental status transition, delivered or returned. | same as above |
| Inventory updates | **Partially working, with a silent gap.** `freeUnitCodes()` (the function that offers which codes are free to hand out on a new rental) filters out codes already recorded as `taken` by other overlapping rentals — but since no rental anywhere has ever written `unitCodes`, this check currently always has an empty "taken" set in practice. The feature doesn't error or warn about this; it just always reports every code as free, which is functionally correct today (no rental has ever claimed a code) but will silently stop preventing double-handout the moment any rental does get a `unitCodes` value through some other path. | `core/services/unit-codes.ts:117-141` (`freeUnitCodes`) |

**Already proposed by this module's own owner, with a concrete patch** (`members/abdallah/PROPOSALS.md`, `INV-05`, "Approvals and dependencies" table): **Yaqeen** (owner of `rentals`) needs to add `rentals.unitCodes: string[]` and have the delivery/return screens read `freeUnitCodes(...)` and write the chosen codes when a rental is marked delivered. A ready-to-paste patch snippet for `RentalService.updateCompanyStatus` already exists in that same file (lines 122–138) — nothing has been applied; it's a proposal, same as "both" was.

**Nothing incomplete is Abdallah's own code failing to do its job** — the identification/generation/lookup/printing half (this module's full scope) is complete and tested. The handover/return/inventory-sync half is a cross-module dependency on Yaqeen's `rentals` resource that has not been picked up yet.

**Handoff prepared (2026-12-11):** [`docs/YAQEEN-QR-INTEGRATION-HANDOFF.md`](YAQEEN-QR-INTEGRATION-HANDOFF.md) — a standalone, self-contained spec for Yaqeen covering exactly the `unitCodes` field, the two integration points (handover and return), the expected before/after behavior, and the explicit "does not ask for" boundaries (no change to `orders`, no change to the delivery/shipment module, no change needed to Abdallah's own files). Not implemented; his sign-off is requested in that document, per the team's own rule that adding a field to another member's resource is a contract change.

### 4.3 Dependencies summary

| Decision | Depends on | What they would need to do |
|---|---|---|
| "Both" removal (live-data side) | Company 1's owner, Tareq (`companies`) | Choose Banquet Chair's final mode, or approve splitting company 1 |
| "Both" removal (live-data side) | Abdallah (this module) | Execute the chosen conversion through `ProductService`, after the above decision — not done yet |
| QR handover/return completion | Yaqeen (`rentals`) | Add `rentals.unitCodes`, wire it into the delivery/return screens per the existing `PROPOSALS.md` patch |
| Documentation only | Abdallah / whoever maintains `docs/` | Update `BUSINESS-RULES.md` open decision 6 and `AIF-23` row, and `OFFER-TYPE-MIGRATION.md`'s status, to reflect today's approvals |

No code or data has been changed for either decision. Awaiting your go-ahead on which of the above to actually implement, and in what order.

---

## Part 5 — Extended dependency review: Equipment Packages, Cargo Information, the inventory inconsistency, and the missing AI features

All of this is read-only review, same as Parts 4.1/4.2. Nothing implemented.

### 5.0 Equipment Packages — end-to-end functional verification (2026-12-11)

Re-verified in response to the direct question "is this fully functional or just a management UI?" — traced the whole chain in code, then checked live.

| Capability | Verified | Evidence |
|---|---|---|
| Creation | **Real.** `PackageEditor.save()` → `ProductService.create(buildPackageRecord(...))` — an actual write through the same service every other product uses, not a local-only mock. | `package-editor.ts:106-129`, `package-record.ts:62-87` |
| Editing | **Real**, and stale-write protected: re-reads the package by id and compares `updatedAt` before calling `ProductService.update()`, refusing the save if it changed since the form opened. | `package-editor.ts:113-117` |
| Publishing | **Real.** `toggle()` flips `status` between `'draft'`/`'published'` via `ProductService.update()`; a package built by `buildPackageRecord()` defaults to the draft's chosen status, locked to `suspended`/`archived`/`pending` if it already had one of those (admin decisions aren't silently undone by an edit). | `package-editor.ts:131-144`, `package-record.ts:66,83` |
| Customer browsing | **Real, but with a narrow discovery path.** `ProductService.list()` deliberately excludes packages (so no page "sees a package by accident"); Products Listing calls `listPackages()` **separately** and renders a dedicated "Equipment Packages" section linking to `/products/:id`; `product-details.component.ts` detects `isPackage` and embeds `<app-package-details>` instead of the normal single-product view. **Packages do NOT appear in Advanced Search or Compare Products** — confirmed by code (neither calls `listPackages()`) — so direct discovery is limited to that one section of the main Listing page (or a direct link). | `product.service.ts:20-33`, `products-listing.component.html:149-153`, `product-details.component.ts:101` |
| Pricing | **Real, computed live, never stored.** `checkPackageBuy`/`checkPackageRent` sum the components' real current prices using the exact same `checkBuy`/`checkRent` functions Product Details uses per single product — a package can never show a price the checkout wouldn't actually charge. | `package-rules.ts:71-150` |
| Stock/availability | **Real, computed live.** Availability is "how many whole packages every component can still supply," reading real `product.stock`, real open rentals (`RentalService.getByProduct`), and the real current cart lines — not a stored or cached number. | `package-rules.ts` (same functions), `package-details.component.ts:49-65` |
| Cart integration | **Real.** `addBuy()`/`addRent()` call the actual `CartService.add()` (signed in) or `CartService.addAsGuest()` (guest) — the same service every other product uses — with one ordinary cart line per component, so checkout needs no special-case handling. | `package-details.component.ts:96-135` |
| AI Package Builder integration | **Missing entirely.** Searched the whole app: "AI Package Builder" (brief feature #12) exists **only** for Dana's service packages (`members/dana/services/dana-service-ai.service.ts`, surfaced in the Service Provider's Manage Services page). There is no AI suggestion step anywhere in the equipment-package flow — a company picks products and quantities by hand; the "preview" panel is a live price/availability calculator, not an AI suggestion. |grep confirmed no `package-builder`/`suggestPackage` reference anywhere under `members/abdallah/` |

**One thing code review alone can't show, and live-checking just did: zero packages currently exist anywhere on the platform.** Live-checked both sides: the signed-in company (`company1`) shows "Packages (0)" on Manage Products, and the public Products Listing shows no "Equipment Packages" section at all (it only renders `*ngIf visiblePackages.length`, and there are none). **The entire chain above is real, wired, and covered by the project's own passing test suite for its pricing/availability math — but it has never actually run end-to-end against real data**, because no company has ever created one. That's a meaningful caveat: "fully functional" and "fully exercised" are different claims, and only the first one is true today.

**Answer to the direct question:** Equipment Packages are **fully functional end-to-end** — creation, editing, publishing, customer browsing (via one specific entry point), cart integration, live pricing and live stock-availability checking are all real, not mocked, and all go through the same services every other product uses. The one piece that is genuinely **missing**, not just unused, is **AI Package Builder integration** — brief feature #12 explicitly wants the system to *suggest* a package from an event type and attendee count; for equipment, that suggestion step simply does not exist, matching the broader "Missing" finding for AI feature #3 in §5.4. The secondary caveat is that discovery is narrow (one listing section only, not Search or Compare) and the feature has zero live usage to date.

### 5.1 Equipment Packages

Already proposed and dependency-mapped by this module's own owner (`members/abdallah/PROPOSALS.md`, `PROD-12`), re-confirmed here:

| If the package editor is... | Who is affected | What they'd need to do |
|---|---|---|
| Kept as-is | No one else — it's self-contained (own `isPackage`/`package.items` shape, excluded from normal `ProductService.list()`, priced/validated by pure functions that reuse the same `checkBuy`/`checkRent` Product Details already uses) | Nothing; already working |
| Removed | No one else — deleting it touches only Abdallah's own files (`package-editor.ts`, `package-record.ts`, `package-rules.ts`, `package-details.component.ts`, the "Packages" tab) and the `isPackage:true` records | Nothing from other members; would need to decide what happens to any already-published packages (archive them, same as a regular product) |
| Formalized as a proper, approved feature | **Team** (pick storage option 1 — a `Product` row with `isPackage:true`, already how it's built — or option 3, a 15th MockAPI resource, which breaks the "exactly 14 resources" rule and needs the Starter owner too) | Record the decision; no further code change needed since option 1 is already how it's implemented |
| Extended with a package discount or cart-level grouping | **Yaqeen** (checkout repricing) and **Nada** (a `packageId` on `CartLine`) | Not proposed today — `PROPOSALS.md` explicitly lists this as the one thing that would need their code; out of scope unless requested |
| Checked for admin visibility | **Sara** | Her admin product page lists through `ProductService.list()`, which already excludes packages by default — if packages should be moderated too, that's a decision for her page, not a change needed here |

**No cross-module dependency exists today** for keeping or removing the package editor as it's currently built — it was deliberately scoped to need no change from anyone else. The only paths that *would* create a dependency are formalizing storage (Team) or adding a discount/grouping (Yaqeen, Nada), neither of which is being proposed here.

### 5.2 Cargo Information — correction to the earlier classification

The original pass of this audit classified the cargo/dimension fields as "cross-module logic surfacing inside a product CRUD page." On closer reading, that was too harsh: `core/services/cargo.ts` is explicitly task `PROD-11` — **Abdallah's own task**, documented in `docs/MOCKAPI-PRODUCTS-CATEGORIES.md`, storing weight/dimensions as ordinary per-unit product attributes (same pattern as `condition` or `specifications`) and calculating shipment totals as pure functions "the delivery module can call." It is not another member's logic misplaced in this one; it's this module's own, already-documented contribution meant to feed the delivery module.

**What's actually true today:** a repo-wide check found `cargo.ts` is imported **only** by Abdallah's own files (`manage-products`, `product-details`, `compare-products`, `package-rules`, and its own spec) — **no delivery-side file imports it yet.** So the stated purpose ("the delivery module can call") is aspirational: the groundwork is correctly placed and well-isolated, but nothing on the delivery side has actually integrated it, so it currently does nothing beyond showing an informational "No cargo info" hint inside Abdallah's own pages.

| If cargo fields are... | Who is affected | What they'd need to do |
|---|---|---|
| Kept as-is | No one — self-contained, optional, zero write-side risk | Nothing |
| Actually wired into delivery/shipment cost calculation | **Dana** (`members/dana/delivery/`) or **Tariq** (`core/integration/delivery-cycle.ts`, if that's where shipment costing lives) | Import and call `cargoFor()`/`cargoForLines()` from `core/services/cargo.ts` when building a shipment quote — a read-only call into Abdallah's pure functions, no change needed from Abdallah |
| Removed from the Manage Products UI (keep the underlying fields, just hide the "No cargo info" badge noise) | No one — purely a UI-density decision on Abdallah's own page | Nothing from other members |

**No cross-module dependency exists for keeping, hiding, or removing the cargo UI.** The only dependency runs the other way: *if* the delivery module ever wants real cargo/weight data for shipment costing, it already has a ready, tested function to call — that's Dana's or Tariq's decision to make, not a blocker on this module.

### 5.3 Inventory inconsistency (Reception Desk) — root cause found

Investigated further, per your request. **This is not a stock-sync bug — it's the same stale-productId-reuse issue found in Part 4.1, now confirmed on a second product with the exact same signature.**

Cross-checking the live data again: every rental (10) and order (3) that the Inventory page counts against "Reception Desk" (current `productId: 5`) carries a `nameSnapshot` of **"Chiavari Gold Chair"** — a product that no longer exists under id `5` today. Reception Desk itself (`offerType:"sale"`, `rental: null`, `stock.forRent: 0`) has never actually had a single real rental or order against it; the "5 rentals (224 units) are still active" and "20 units waiting to be confirmed" warnings are entirely artifacts of matching old records by a reused numeric id.

**Root cause, with exact evidence:** both `core/services/stock-rules.ts` (lines 48 and 58 — `sold()`/`rentedOut()`/`waiting()`) and `core/services/inventory-conflicts.ts` (lines 31–34) match purely by `rental.productId === productId` / `item.productId === productId`, with **no cross-check against the order/rental line's own `nameSnapshot`.** Both orders and rentals already carry a `nameSnapshot` field (written by Yaqeen's code at creation time) that would catch exactly this case.

| Who is affected | What it would take |
|---|---|
| **No cross-module dependency.** This is entirely inside Abdallah's own two files (`stock-rules.ts`, `inventory-conflicts.ts`). `nameSnapshot` already exists on both `orders` and `rentals` and is already readable without any change to Yaqeen's code or contracts. | A product-identity cross-check (e.g., only count a match when the order/rental's `nameSnapshot` still equals the current product's name, or some other self-consistency signal) would need to be added to both matching functions — a logic fix, not a data fix. **Not implemented**, per the restriction on code changes; reported for your review. |

**On the underlying data hygiene itself** (why `orders`/`rentals` reference product ids that have since been reassigned to unrelated products): that's a property of the shared MockAPI test dataset having been reseeded/renumbered at some point, not something caused by this audit or clearly attributable to one person's code — flagging it, not assigning blame.

### 5.4 Missing AI features — dependency review

| Missing piece | What it would need | Cross-module dependency? |
|---|---|---|
| **#3 AI Equipment Recommendation** (plan equipment for an event by size) | A new function in `members/abdallah/ai/` using the existing shared `AiLike` surface (`structured()` for parsing the request into an equipment list, then searching the real catalog) — the same pattern `seller-assistant.ts` and `semantic-search.ts` already use | **None.** `ai-types.ts` confirms the full capability surface (`structured`, `vision`, `generate`, `health`, `rag.rank`, `security.clean/untrusted`) is already exposed by the shared `AiService` and already used this way elsewhere in this module. This is purely Abdallah's own scope to build, if ever approved. |
| **#8 AI Availability Assistant** (customer-facing date/quantity/alternatives/split-order checker) | A new function, same pattern, combining `structured()` (to parse the request) with the existing, already-correct `AvailabilityService`/stock pure functions this module already has | **None**, for the same reason — no new shared AI infrastructure is needed. |
| **#9 starting-price suggestion** (seller assistant should suggest one, per the brief) | Either call the existing `price-advice.ts` `priceAdvice()` function from inside `seller-assistant.ts`'s own suggestion object, or simply surface the already-built, separate Price Advice panel's output alongside the seller assistant's result in the UI | **None.** Both pieces already exist in this module; this is a wiring choice, not a new capability. |
| **#10 background removal** (image enhancer) | A real segmentation/matting model or ComfyUI workflow — the current `product-enhance` workflow only sharpens/upscales via an SDXL checkpoint; no background-removal workflow exists in the shared AI gateway today | **Real cross-module dependency**, on whoever maintains the shared ComfyUI workflow definitions and the AI gateway configuration (per `TASKS.md`'s Phase 10 audit, that's the same owner as `AI-CORE-05` "Image generation" — not a member assigned in `CONTRIBUTING.md`'s table, so this would need to be raised with whoever owns `core/ai/` infrastructure before this module could build it, even if approved). |

**Standing note, unchanged from Part 3:** all of this sits inside the broader AI-postponement contradiction (`TASKS.md` says AI is "postponed, not assigned to anyone," while this module's AI features are already built and live). That contradiction is not resolved here; it governs whether any of the above should be built at all, independent of the dependency question.

---

## Prioritized summary (updated 2026-12-11, reflecting today's decisions)

### 1. What must be fixed
- **The Inventory/admin stock-matching bug** (§5.3): `stock-rules.ts` and `inventory-conflicts.ts` match orders/rentals to products by raw `productId` with no cross-check against the stored `nameSnapshot`, so stale, reused ids from the shared test dataset produce false "needs attention" warnings — confirmed on both Reception Desk and (incidentally) LED Video Wall Panel's apparent order matches. This is a real, if narrow, logic gap in this module's own files, with **no cross-module dependency** to fix. Not fixed here, per the no-code-change restriction — reported for your approval.
- `docs/BUSINESS-RULES.md` (open decision 6, and the `AIF-23` row) and `docs/OFFER-TYPE-MIGRATION.md`'s status line are stale against today's approved decisions and should be updated to match.

### 2. What is missing
- Brief AI feature #3 (AI Equipment Recommendation) and #8 (a real Availability Assistant) are not implemented — but both would need **no cross-module dependency** to build, since the full AI capability surface they'd need already exists in this module (§5.4).
- AI Seller Assistant (#9) doesn't suggest a starting price as the brief asks — also no cross-module dependency, just unwired to the existing `priceAdvice()` function.
- AI Image Enhancer (#10) does not remove backgrounds — this one **does** have a real cross-module dependency: it needs a background-removal model/workflow from whoever maintains the shared AI gateway's ComfyUI configuration (§5.4).
- QR equipment tracking's **handover and return recording** (brief #23's own wording) is not built — `rentals.unitCodes` doesn't exist in the write path. Handoff prepared for Yaqeen: [`docs/YAQEEN-QR-INTEGRATION-HANDOFF.md`](YAQEEN-QR-INTEGRATION-HANDOFF.md).

### 3. What should potentially be removed (or at least relocated/re-scoped)
- ~~Unit codes & QR labels~~ — **kept per your decision.**
- ~~Cargo/vehicle-capacity fields~~ — **re-assessed (§5.2): this is Abdallah's own documented task (`PROD-11`), not misplaced delivery logic.** No change recommended; removed from this list. The only open question is a cosmetic one (whether the "No cargo info" badge is useful noise on every product row), not a placement problem.
- The equipment-only "package" editor — still not brief-required for products; §5.1 confirms it needs **no cross-module dependency** either way (keep or remove), so this is purely your call on scope, with zero coordination cost.
- Admin Inventory Review as a page distinct from Admin Manage Products — consider folding it into #54 or formally documenting it as an approved extra page.

### 4. What should remain unchanged
- All core Products Listing/Details/Compare/Search behavior (§1.1–1.4) — fully compliant, well-tested, and already live-verified.
- Core Manage Products CRUD, including the "both" removal for new/edited products (now approved and confirmed backward-compatible, §4.1b). **Categories: confirmed unchanged per your decision.**
- **Banquet Chair (ID 1): deliberately left unchanged**, `offerType:'both'`, to protect its 9 linked orders and 5 linked rentals — confirmed still displaying and transacting correctly on both sides, since the display layer keys off `sale`/`rental` presence, not the `offerType` string.
- QR identification/generation/lookup/printing (this module's full share of brief #23) — complete and tested; keep as-is. Cargo fields (§5.2) likewise.
- AI Condition Checker — the most faithful of the four AI features to its brief description, with the strongest human-confirmation gate.
- The cart/wishlist/reviews/event integration points — clean, no duplicated logic, correctly delegate to their owning modules.
- **Yaqeen's `rentals` module and shared rental contracts — untouched**, as instructed; the QR gap is documented as a handoff, not implemented against his files.

### 5. What requires your approval before any change
- Whether to actually run the **LED Video Wall Panel (ID 12)** conversion to rental-only, using the exact field-by-field spec prepared in §4.1 — zero live dependency risk, nothing executed yet.
- Whether to send [`docs/YAQEEN-QR-INTEGRATION-HANDOFF.md`](YAQEEN-QR-INTEGRATION-HANDOFF.md) to Yaqeen for his own sign-off and implementation.
- Whether to fix the stock-matching false-positive in `stock-rules.ts`/`inventory-conflicts.ts` (§5.3) — a same-module, no-dependency fix, but still a code change awaiting approval.
- Whether to build any of the missing AI features (#3, #8, #9's price suggestion) given they need no cross-module coordination, or raise #10's background removal with whoever owns the shared AI gateway.
- Whether to keep or remove the equipment-package editor and the Admin Inventory Review page — both confirmed to need no cross-module coordination either way.
- Updating `BUSINESS-RULES.md`/`OFFER-TYPE-MIGRATION.md` to record today's approvals.

---

## Part 6 — Final Approved Actions (2026-12-11): execution report

Build verified before and after (`npm run build`; also `npx tsc -p tsconfig.app.json --noEmit`, clean). Two commits made locally, **not pushed**: `5b8f5da` (cargo badge removal) and `9e6581b` (this documentation). Nothing merged. Per your instruction, before any future push I'll fetch `origin/main` and check for conflicts first, and still wait for your go-ahead to push even then.

### 1. Product Offer Types

- **Current status:** Sale-or-rental-only is enforced in code (unchanged from the prior pass — `validateDraft()` rejects `'both'`, the Add/Edit dropdown only offers the two). **LED Video Wall Panel (ID 12) has been converted to rental-only in live data.** Banquet Chair (ID 1) is untouched.
- **Changes completed:** One live MockAPI write — `PUT /api/products/12` — re-verified dependencies immediately before writing (fresh fetch: still `offerType:"both"`, zero genuine linked orders/rentals, `updatedAt` unchanged since the prior check), built the merge the same way `ProductService.update()` does (read the full current record, change only the intended fields, write the full merged object back), then independently re-fetched the record afterward and diffed it field-by-field against the pre-write copy. **Exactly three fields changed and nothing else:** `offerType: "both" → "rent"`, `sale: {price:780,...} → null`, `salePrice: 780 → null`. `rental` (daily/weekly price, deposit, terms, min/max days), `stock`, images, specs, rating, status, id and companyId are byte-for-byte unchanged. Live-verified afterward, signed in as `company1`: Manage Products now shows LED Video Wall Panel as "For rent / JOD 42.000 / day / Rent 0", and Banquet Chair still shows "Sale + rental" exactly as before — confirming backward compatibility holds (the display layer keys off `sale`/`rental` object presence, not the `offerType` string, so nothing needed to change there).
- **Remaining issues:** None for this item. LED Video Wall Panel's rental stock is still 0 (unchanged) — restocking it is a separate business decision for company 1, not part of this conversion.
- **Affected files:** None (code already matched the approved rule). Live data: one record, `products/12`.
- **Cross-module dependencies:** None. Zero genuine orders or rentals reference this product (the only `productId:"12"` matches found anywhere in the live data are 3 historical orders whose `nameSnapshot` is "Wireless Handheld Microphone" — see Item 5, a different, no-longer-existent product under a reused id). Yaqeen's `orders`/`rentals` resources were read-only queried for verification, never written to.
- **Items requiring approval:** None remaining for this item — it's done. Banquet Chair's eventual disposition (split company 1, or pick a mode once its open orders/rentals clear) is still an open decision for company 1's owner and Tareq, not actioned.

### 2. QR Equipment Tracking

- **Current status:** Unchanged. Identification/generation/printing/lookup remain fully built and live. Handover/return recording remains unbuilt, as instructed ("do not implement... at this stage").
- **Changes completed:** None — this item was explicitly "keep as-is, document for later."
- **Remaining issues:** `rentals.unitCodes` still doesn't exist; `freeUnitCodes()`'s double-handout protection is still a no-op in practice (nothing to compare against); `unit-history.ts`'s per-unit trail is still always empty. All unchanged from the prior report, by design.
- **Affected files:** None touched.
- **Cross-module dependencies:** Yaqeen (`rentals` resource, delivery/return screens) — untouched, per instruction.
- **Items requiring approval:** Whether/when to send [`docs/YAQEEN-QR-INTEGRATION-HANDOFF.md`](YAQEEN-QR-INTEGRATION-HANDOFF.md) to Yaqeen. Document confirmed still accurate and current; no edits needed.

### 3. Equipment Packages

- **Current status:** Unchanged — already verified fully functional end-to-end in the prior pass (§5.0): creation, editing, publishing, customer browsing (one entry point), cart integration, live pricing, live stock availability all real and working. Re-confirmed here, not re-tested, since nothing about this area was touched today.
- **Changes completed:** None requested beyond verification, which was already delivered.
- **Remaining issues:** Same two gaps as before — **AI Package Builder integration is missing** for equipment (exists only for Dana's service packages); discovery is narrow (main Listing page only, not Advanced Search or Compare). Zero packages exist anywhere in live data today, so the customer-facing half, while sound in code, has never actually run against real data.
- **Affected files:** None.
- **Cross-module dependencies:** None for keeping the feature as-is. Would need Yaqeen/Nada only if a package discount or cart grouping were ever requested (not requested).
- **Items requiring approval:** None new. Whether to pursue an AI Package Builder for equipment is covered under Item 6 below.

### 4. Cargo Information

- **Current status:** Fields were **already optional** before today — re-confirmed in `product-record.ts`: `weightKg: number | null` ("null means not entered"), dimensions default to 0/not-entered, validation only checks format *if* a value is given, and the record's own doc comment says records with no weight "still load and save." **No code change was needed or made for optionality.** The list-row "No cargo info" badge has been **removed** (confirmed purely visual: used in exactly one place, gated nothing, didn't block save or any action).
- **Changes completed:** Removed the one `<span class="badge...cargo-flag">` line from `manage-products.component.html` (commit `5b8f5da`). The in-form hint (`cargoNote`, telling the seller what's missing while they're editing) is untouched — that one is actually useful at the point of data entry, unlike the list-row badge, which just added visual noise to every single row. Live-verified: the badge is gone from all 28 rows in Manage Products; the Edit-form hint ("Missing: weight...") still appears correctly.
- **Remaining issues:** None. The underlying `cargoIncomplete()` method is now unused by the template but left in place (harmless; removing it wasn't asked for and would be a slightly larger edit than "remove the badge").
- **Affected files:** `Angular-Project/src/app/members/abdallah/products/manage/manage-products.component.html`.
- **Cross-module dependencies:** None. Re-confirmed: `cargo.ts` is still imported only by Abdallah's own files; no delivery-side file consumes it yet, so delivery workflows and shared delivery contracts were never at risk.
- **Items requiring approval:** None remaining.

### 5. Inventory — ID-reuse investigation and proposed fix

- **Current status:** Investigated completely. **A full scan of every order and rental line in the live data (37 lines total, all orders' `items[]` and all rentals) found exactly 2 affected products, no more:** product `5` ("Reception Desk," falsely showing stale activity that actually belongs to a product once named "Chiavari Gold Chair" under the same id) and product `12` ("LED Video Wall Panel," same pattern, stale name "Wireless Handheld Microphone"). No other product in the catalog is affected.
- **Changes completed:** None — investigation and proposal only, as instructed. No order, rental, model, or API contract was touched.
- **Proposed solution (not implemented, for your approval):** A read-only diagnostic — no schema change, no new field, nothing written anywhere — added to the two files that already do this matching (`stock-rules.ts`, `inventory-conflicts.ts`). Per your instruction not to rely exclusively on name snapshots, it uses **two signals together**, not one:
  1. **Name check** (existing idea): does the order/rental's stored snapshot name match the product's current name?
  2. **Timing check** (new): is the product's own `createdAt` at or before the order/rental's `createdAt`? A product cannot genuinely be referenced by a record created before the product existed — so if the product was created *after* the record, the match is a reused id, not the real original product, with very high confidence.
  - **A name mismatch + a timing mismatch together** = treat as stale (safe to exclude from "needs attention"/stock-sync warnings) — this covers all of product 5's and product 12's affected lines with high confidence.
  - **A name mismatch alone, with timing still plausible** = **do not auto-resolve either way** — surface it as "identity uncertain, needs a human look," since this could genuinely be a legitimate rename (the product existed under that id all along and was later renamed) rather than id reuse. *(This exact ambiguous case was actually found live: two rentals on product 5, created the day after "Reception Desk" already existed under that id, but still carrying the old "Chiavari Gold Chair" snapshot — timing says plausible, name says mismatch. Investigated further: a genuine rename would normally leave a snapshot matching the name at the time of creation, i.e. "Reception Desk," not the older name — so this looks like leftover/copied test-seed data rather than a real rename, but it's flagged as "needs a human look" by design rather than silently assumed either way, exactly because the signals disagree.)*
  - **Neither signal flags anything** = ordinary, trusted match; no behavior changes for the other 35 products' 21 lines.
  - This handles legitimate renaming correctly: a real rename never changes a product's `createdAt`, so a genuinely renamed product's old orders/rentals still pass the timing check and are never falsely auto-excluded — only flagged for a human to glance at if the name happens to differ, which is the safe, conservative choice your instruction asked for.
- **Remaining issues:** Product `12`'s stale, pre-conversion sale-order references (3 historical, already-closed orders) will keep showing up in `stock-rules.ts`'s matching today regardless of the offer-type conversion in Item 1, since that matching doesn't look at `offerType` at all — the diagnostic above is the fix for that, not yet applied.
- **Affected files (if approved):** `Angular-Project/src/app/core/services/stock-rules.ts`, `Angular-Project/src/app/core/services/inventory-conflicts.ts` — both already Abdallah's own files.
- **Cross-module dependencies:** **None.** `createdAt` and the name-snapshot fields already exist on `orders` and `rentals` (written by Yaqeen's existing code) and are already safely readable; no change to his resources, models, or contracts is needed to implement this.
- **Items requiring approval:** The whole fix above — not implemented yet, presented for your sign-off per your instruction, since it's a logic change even though it needs no cross-module coordination.

### 6. AI Features

- **AI Equipment Recommendation (#3):** **Missing**, confirmed again — no code implements it anywhere in this module. Not an environment limitation; there's nothing to run.
- **AI Availability Check (#8):** **Missing**, confirmed again — `ai-availability.ts` is AI-service health-check plumbing (is Ollama/ComfyUI reachable), not the customer-facing feature. Not an environment limitation; there's nothing to run.
- **AI Package Builder (equipment):** **Missing**, confirmed again — exists only for Dana's service packages. Not an environment limitation.
- **AI Price Suggestion (#19, Dynamic Pricing Advisor):** **Live-verified working, no change needed.** Investigated whether "complete AI Price Suggestion" meant adding a price suggestion into the Seller Assistant's own output (brief #9's literal wording) — found that `seller-assistant.ts` deliberately, by design, never suggests a price ("It never suggests weight, sizes, stock, prices or condition... Weight, sizes, stock, prices and condition are never suggested by AI. Enter them yourself," stated twice in the file's own comments), and that this is a considered safety boundary, not an oversight — reversing it would mean redesigning a working, documented safety guarantee, which isn't a "completion," it's a design change outside what was approved. Checked instead whether the capability is actually *reachable* for a brand-new, not-yet-saved product (matching brief #9's real intent: a price suggestion while composing a new listing) — confirmed in code (`productId: this.editing?.id ?? null`) and then **live**, signed in as `company1`: clicked "Price advice" on a real product and got a genuine, honestly-caveated result read from real comparable listings ("Not enough comparable listings (2 of 3 needed)... Compared with these listings: Lounge Sofa Set: 48 JOD/day... Reception Desk: 220 JOD to buy..."). This needs no AI model at all (pure TypeScript math over real data), so it isn't subject to the environment limitation below. **Conclusion: already complete; no code change made or needed.** Decided not to merge it into the Seller Assistant's own suggestion flow without your explicit sign-off, since that would touch a deliberate safety boundary.
- **AI Background Removal (#10, part of Image Enhancer):** **Missing** — confirmed in code: the only existing workflow (`product-enhance`) sharpens/upscales via an SDXL checkpoint; no segmentation/matting/background-removal workflow exists anywhere in the shared AI gateway config. **Cannot be verified live** for the reachable parts either — see environment limitation below.
- **Environment limitation, reported as instructed:** live-tested the Seller Assistant (#9, architecturally identical AI dependency to Image Enhancer and Condition Checker — same shared `AiLike`/Ollama/ComfyUI gateway) by submitting real seller notes; the app responded honestly and gracefully: *"The model qwen3.5:9b is not installed in Ollama. You can still fill in the form yourself."* No live model is reachable in this environment, so the model-dependent parts of Seller Assistant, Image Enhancer's sharpen/upscale step, and Condition Checker cannot be exercised live here — only Price Advice (deterministic, no model) could be, and was. This is a positive finding in its own right: the app fails honestly and informatively rather than faking a result, consistent with the project's own stated design principle ("server down is reported, not faked").
- **Changes completed:** None of the missing features were built (none needed no cross-module changes *and* were actually incomplete rather than already working — Price Suggestion was the only candidate, and it turned out already complete).
- **Affected files:** None.
- **Cross-module dependencies:** #3, #8, and completing #9's hypothetical merge would need none (self-contained, if ever approved). #10 (real background removal) needs a new workflow/model from whoever owns the shared AI gateway's ComfyUI configuration — explicitly not touched, per "do not modify shared AI configurations... or other team members' implementations."
- **Items requiring approval:** Whether to build #3/#8 at all (still inside the broader, unresolved "AI is postponed" contradiction), whether #10 should be raised with the AI gateway's owner, and confirmation that leaving Seller Assistant's "never suggests a price" boundary alone (rather than merging in Price Advice) was the right call.

### 7. Categories

- **Current status:** Unchanged, as instructed. No investigation re-run, no files touched.
- **Changes completed:** None.
- **Remaining issues:** None known.
- **Affected files:** None.
- **Cross-module dependencies:** None.
- **Items requiring approval:** None.

---

**Before any push:** will fetch `origin/main` and check for merge conflicts first, and will not push without your separate go-ahead even then, per your instruction. Nothing has been pushed or merged in this pass.

---

## Part 7 — Inventory ID-reuse fix, global UX rules, and related work (2026-12-11, second pass)

Build verified: `npx tsc -p tsconfig.app.json --noEmit` clean (zero errors) after every change below; `npm run build` still fails only on the same two pre-existing, out-of-scope CSS-budget files already reported in the project-wide audit (`service-provider-manage-services.component.css`, `service-details.component.css`) — confirmed neither warning list nor error list contains anything touched today. No new automated tests added. No live MockAPI data was touched in this pass (the one earlier live-data write, LED Video Wall Panel's conversion, was Part 6's approved action, not repeated here). Not pushed, not merged.

### 7.1 Inventory ID-reuse fix — implemented, as approved

**New file:** `core/services/record-identity.ts` — the two-signal `recordIdentity()` (name snapshot + record vs. product creation timing) and two list-level helpers, `trustedOrders()`/`trustedRentals()`, that drop only high-confidence **stale** matches (name differs *and* the product postdates the record — provably a reused id) while always keeping **match** and **ambiguous** ones (a name difference the timing can't explain either way), returning the ambiguous ones separately as `IdentityFlag[]` for a human to review. Nothing is ever silently excluded on name alone, satisfying "do not rely exclusively on product name snapshots" and "flag ambiguous records... instead of automatically excluding them."

**Wired into, for consistency across Inventory and Product Availability (no other file's logic changed):**
- `members/abdallah/inventory/inventory.component.ts` — `loadCounts()` now filters `orders`/`rentals` through `trustedOrders`/`trustedRentals` against the company's own products before anything reads them. Every downstream figure on this page (`sold`, `waiting`, `rentedOut`, `reserved`, `inventoryConflicts`, the "Most requested" panel via `buildProductStats`, and the per-unit QR lookup/history) automatically benefits from one filtering step — none of those functions themselves were changed. New `identityFlagsOf(product)` surfaces ambiguous matches per row.
- `members/abdallah/inventory/inventory.component.html` — one new line per flagged product: a "Check this match" badge (reusing the existing `stock-flag`/`status-pending` style, no new CSS) with a tooltip explaining why, and the recorded name shown directly so the company can judge it themselves.
- `features/admin/admin-inventory-review.component.ts`/`.html` — the same filtering applied before `inventoryConflicts()`, across every company's products at once; ambiguous flags listed per product alongside the existing findings.
- `members/abdallah/products/details/product-details.component.ts` — **Product Availability**: both places that fetch a product's rentals (`addRent()` and `loadAvailability()`) now filter them through `trustedRentals()` before they ever reach `checkRent()`. This is the consistency the task asked for: the exact same rule that protects Inventory's figures now protects what a customer is told is actually available to rent.
- `members/abdallah/products/manage/manage-products.component.ts` — the `offerChangeError` check (blocks/allows an offer-type change) now runs against the same filtered orders/rentals, so a reused id can never wrongly block (or wrongly allow) a legitimate offer-type change.

**Verified: products 5 and 12, before and after (live, read-only before any UI change was loaded, then live in the browser after):**

| | Reception Desk (id 5) — before | Reception Desk (id 5) — after |
|---|---|---|
| Sold | 10 | 0 |
| Rental conflict | "not offered for rent, but 5 rentals (224 units) are still active" | "not offered for rent, but 1 rental (14 units) is still active" |
| Sale conflict | "20 units are waiting to be confirmed, but sale stock is 0" | *(gone — the orders behind it were all stale)* |
| Ambiguous flags shown | none (feature didn't exist) | 2 — "Check this match: 'Chiavari Gold Chair'" (rentals 9 and 10) |
| Most requested | 9 requests, 324 units | 1 request, 14 units |

The one rental still counted (14 units, rental 10, `pending`) is the correct, intended outcome, not a bug: its timing cannot rule out a legitimate rename (the product already existed when it was created), so it's **kept and flagged**, exactly as "preserve valid historical transactions when a product has been renamed" and "flag ambiguous... instead of auto-excluding" require — even though, on closer inspection, this specific one looks like leftover seed-data rather than a genuine rename (its snapshot name doesn't match what the product was already called at that point either). The system doesn't guess either way; it surfaces it.

| | LED Video Wall Panel (id 12) |
|---|---|
| Stale order references | 3 historical orders (`delivered`/`completed`/`shipped`, snapshot "Wireless Handheld Microphone") — confirmed excluded from every count by the same logic proven on Reception Desk; this product shows **zero** conflicts or flags on either the company or admin inventory pages, and its Product Details page loads a clean "Out of stock" with no stale interference |

**Known, reported, not fixed in this pass:** the identical raw-id-matching pattern also exists in `core/services/product-archive.ts` (used to decide whether a product can be archived or hard-deleted) and in the Home page's cached "most requested" panel (Nada's module, likely `product-stats.service.ts` — a different, cached computation from the live one just fixed; confirmed live it still shows Reception Desk's stale "324 units requested" figure). Neither was in the two named domains for this task (Inventory, Product Availability), so neither was touched — flagging both for a separate decision.

### 7.2 Global UI/UX rules — documented

New file: [`docs/UX-GUIDELINES.md`](UX-GUIDELINES.md) — all 9 rules recorded, app-wide, with an explicit note that documenting them here doesn't authorize changing another member's pages. Implementation stayed inside Abdallah's own modules, as instructed.

**Investigated and reported, not implemented — rule 6 (local file uploads):** the entire app, not just Equipment Packages, has no real upload-and-store mechanism anywhere; every image field (Products, Packages, Company profiles, the AI photo tools) is either a pasted URL or a local-only, ephemeral file read used only for an AI request. This matches the project's own recorded foundational decision (`docs/BUSINESS-RULES.md`, open decision 13: external URLs only, because MockAPI stores text, not files). Per your safeguard, this was **stopped and reported rather than worked around** — there is no existing mechanism to "reuse" for Packages or anywhere else; building one would be real file-hosting infrastructure, a team-level decision (most likely the Starter owner's, since it touches `IMG-01` and every member's image fields), not a one-page swap. **Not implemented.**

**Implemented (small, safe, within Abdallah's own files):**
- **Rule 3, newest-first:** Manage Products' list and the Packages list (`package-editor.ts`) now sort by `createdAt` descending (new `newestFirst()` in `product-record.ts`), falling back to id for ties. Live-verified: the product order reversed as expected. Essential sorting elsewhere (Advanced Search's price/rating/popularity options, the public Listing's own sort dropdown) is untouched — this only changes the *default* for the seller's own management view.
- **Rule 4, no raw ids:** Admin Inventory Review showed "Product 5 · Company 1" — fixed to show the owning company's real name (a new `CompanyService.listAll()` read, mapped to names; no change to `CompanyService` itself). Live-verified: now shows "Royal Events Equipment".
- **Rule 5, auto-generate codes/defaults (your item 6):** `unit-codes.ts` gained two new, additive pure functions — `suggestTrackingPrefix(name)` (initials of each word, e.g. "Banquet Chair" → "BC"; first 3 letters of a single-word name) and `suggestTrackingCount(stockForSale, stockForRent)` (current total stock, capped at the existing 500-unit limit). A new "Suggest codes" button in Manage Products fills both fields from the product's own name and stock in one click — the company can still edit or clear them before saving; nothing is forced, and **the stored contract is unchanged** (`products.tracking: {prefix, first, count}` — identical shape, identical validation). Live-verified on Banquet Chair: one click correctly filled "BC" and "28" (its real current stock).

### 7.3 Brief research — Background Removal and AI Equipment Package Builder (documentation only, no AI code touched)

Re-read the extracted brief text directly, per your item 4:

- **Background Removal (part of brief feature #10, AI Product Image Enhancer):** the brief states the feature "helps companies improve equipment photos by **removing distracting backgrounds**, enhancing clarity and lighting, and preparing clean commercial-ready images" — named directly, not hedged as optional the way QR explicitly says "can integrate." The feature description's own closing clause, "depending on the capabilities of the AI service used," is a feasibility acknowledgment, not a statement that background removal itself is optional. **Verdict: explicitly required, with an acknowledged feasibility caveat** — not a parallel case to QR (#23), which genuinely says "can."
- **AI Equipment Package Builder (brief feature #12):** "The company specifies the event type and attendee count, and the system suggests a package containing **suitable equipment and services** along with an initial total price." No hedge language at all. **Verdict: explicitly, directly required for equipment, not just services.** The existing gap (equipment packages have no AI suggestion step; only Dana's service packages do) is therefore a real, unambiguous missing-feature finding, not a borderline scope question.

Both verdicts are documentation only — no AI code was written, no Ollama model installed or downloaded, no shared AI configuration touched, per your explicit restriction.

### 7.4 Ollama model investigation — deferred, as instructed

Not investigated in this pass. "Do not work on AI features yet" and "do not install or download Ollama models, or change shared AI configurations, without my approval" both apply directly. The missing model was already identified and reported in Part 6 (`qwen3.5:9b not installed in Ollama`); resolving it is explicitly held for your separate go-ahead.

### 7.5 Equipment package examples — prepared for review, not created

Per your item 7, three realistic package ideas using real, currently-published products from the live catalog (Royal Events Equipment, company 1) — **not created as live records**, listed here for your review only:

| Package name | Components (real product, quantity) | Mode | Notes |
|---|---|---|---|
| "Conference Essentials" | Banquet Chair ×50, Round Dining Table ×5, Professional PA Speaker ×1, 4K Projector ×1 | Rent (all 4 components are rental-offering) | A plausible 50-guest conference bundle from products that already exist and are published |
| "Wedding Reception Basics" | Lounge Sofa Set ×2, Table Centerpiece Set ×10, Wedding Arch ×1, Decorative Lighting Set ×1 | Rent | All four components already published and rental-only today |
| "Small Event Photo Kit" | DSLR Camera Kit ×1, Photo Booth ×1, Live Streaming Equipment Kit ×1 | Rent | All three already published; a natural bundle for the Photography & Documentation category |

Each of these passes `packageProblems()`'s real validation rules (2–20 distinct products, same company, all published) as far as can be checked from the live catalog read here — pricing and exact availability for specific dates were not computed, since nothing was created. **Waiting for your pick before any package is actually saved**, consistent with "do not create live records."

### 7.6 Audit against the new global UX rules — Products, Manage Products, Inventory, Packages

| Rule | Products (public) | Manage Products | Inventory | Packages |
|---|---|---|---|---|
| 1. Simplicity | Good — clean grid/filters | Dense: 4 AI panels + cargo + QR + archive all on one page (already flagged as scope creep in Part 1) | Good | Good (one tab inside Manage Products) |
| 2. Selection before typing | Category/company/offer are all dropdowns | Category is a dropdown; package components are a dropdown (`choices` = company's own published products); QR prefix/count were free-typed — **now have a one-click suggestion (7.2)** | n/a | Component picker is selection-based already |
| 3. Newest first | Already was (public listing defaults to "Newest" sort) | **Was oldest-first; fixed (7.2)** | Not changed — this view is organized by product, not by recency, and wasn't asked for | **Was oldest-first; fixed (7.2)** |
| 4. No raw ids | Clean | Clean | Clean | Clean |
| 5. Auto-generate defaults | n/a | QR prefix/count — **fixed (7.2)** | n/a | No package-specific defaults requested |
| 6. Local file upload | Blocked app-wide (7.2) | Blocked app-wide (7.2) | n/a | Blocked app-wide (7.2) — same root cause |
| 7. Minimize clutter | Good | The "No cargo info" badge was already removed (Part 6); the page's overall density is a bigger, not-yet-decided question (Part 1/3) | Good | Good |
| 8. RTL/responsive | Consistent with the rest of the app's i18n-dictionary pattern (every new string added today has both `en`/`ar` entries, same as existing ones) | same | same | same |

This is not an exhaustive, line-by-line redesign audit — it's the gaps found and actionable within today's scope. The admin inventory-review id fix (rule 4) and Manage Products' remaining density (rule 1) were the only findings outside the three items explicitly implemented.

### 7.7 Cross-module dependency check (performed before each change above)

- **Orders/Rentals (Yaqeen):** read-only throughout (`getByCompany`, `getByProduct`, the existing `nameSnapshot`/`productSnapshot.name`/`createdAt` fields) — no field added, no write, no contract change. His `rental.service.ts`/`order.service.ts` files were not opened for edit.
- **Cart (Nada), Events (Marwa), Delivery (Dana/Tariq), Services:** not touched; none of today's changes read or write any of their resources.
- **Admin (Sara):** `admin-inventory-review.component.ts` is Abdallah's own file (per `docs/ARCHITECTURE.md`, admin pages are owned by the member whose feature they review — this one is explicitly `INV-04`); the only new cross-read is `CompanyService.listAll()` (Tareq's service, read-only, already a public method).
- **Companies (Tareq):** read-only (`listAll()`), no change to `CompanyService` or the `companies` resource.

### 7.8 Items requiring your approval

- Whether to also fix the same reused-id pattern in `product-archive.ts` (archive/delete blocking) — found, not fixed, out of today's two named domains.
- Whether to ask Nada to check the Home page's cached "most requested" panel for the same stale-data symptom.
- Whether/how to pursue real local-file image upload (a team-level infrastructure decision, not something this pass could implement).
- Which (if any) of the three prepared package examples (7.5) to actually create as live records, and by whom.
- The Ollama model installation (held, per your explicit instruction) and the broader AI feature work (items 2–4 of your task list) — still deferred.
- Whether Manage Products' overall density (rule 1) should be addressed now or left for a later, larger pass.

---

## Part 8 — Manage Products: Delete, Archive, Restore & UI/UX Redesign (2026-12-11, third pass)

**Scope:** Manage Products page only (brief #42, DFD O14), matching the attached reference image. No live MockAPI record was created, deleted, or modified during verification — every destructive confirm button was exercised up to the dialog stage, then cancelled, never confirmed. Nothing pushed or merged.

### 8.1 Completed functionality

- **Dependency verification extended.** `Dependencies` (`product-archive.ts`) gained a `packages` count — a product used as a component of any package (any status) now blocks a hard delete, closing a real gap: previously, deleting a product that was inside a published package was not checked at all, which would have silently broken that package (found while implementing, not previously reported).
- **Reused the existing `record-identity.ts` logic**, exactly as instructed, rather than re-implementing anything: before computing the orders/rentals dependency counts, both are passed through `trustedOrders()`/`trustedRentals()` against the company's own products. A high-confidence **stale** match (reused id) is excluded from the count, same as Part 7's Inventory fix. An **ambiguous** match (name differs, timing can't rule out a legitimate rename) is **never** silently trusted or silently excluded — it **blocks the delete outright**, with its own distinct message ("...recorded a different product name for this id and could not be confirmed. Check the Inventory page before deleting."), satisfying "protect ambiguous records and flag them for review. Block deletion if dependency verification fails" precisely: verification did not actually pass, so the delete does not proceed.
- **Delete eligibility widened from "drafts only" to "drafts or archived"**, both still with zero real history (orders, rentals, reviews, comments, packages — and zero ambiguous matches). This was a deliberate, pre-existing safety rule (not blanket-replaceable); extending it to archived products (not published/suspended/pending) matches the reference image's "Delete, when eligible" wording for archived rows while preserving the rule's original intent: a product still live and selling is never hard-deletable, regardless of its dependency counts.
- **Revalidation immediately before the actual delete**: `onDeleteDialogConfirm()` re-reads the product and re-runs the full dependency + identity check right before calling `remove()`, exactly like the pre-existing archive/save flows already did for their own actions.
- **Never cascades**: deleting a product never touches the orders, rentals, reviews, comments or packages that reference it — it simply refuses to proceed while any exist (or while any match is ambiguous).
- **Archive**: unchanged business logic (the pre-existing `archiveBlockedByRentals`/`archiveImpact` pending-rental protection is untouched and was confirmed still working live — see 8.4), only the confirmation dialog's wording and layout changed.
- **Restore**: unchanged business logic (`restoreError` — ownership, category/company status, admin-approval rules all already enforced via the product's own `status` field, untouched), only the dialog wording changed.
- **Offer type "both"**: re-verified unchanged — the Add/Edit dropdown still offers only "For sale"/"For rent"; Banquet Chair's own record and linked orders/rentals were not touched by anything in this pass.

### 8.2 UI/UX changes

- **Product thumbnail** added to the table's first column, using each product's own real `images[0].url` (no hardcoded or sample images), via the shared `app-safe-image` component (already built for exactly this — external link, lazy loading, its own placeholder on a missing or broken link) — reused, not reimplemented.
- **Actions column** collapsed into a single three-dot (⋮) menu per row, opened/closed via click, outside-click and Escape, mirroring the accessible pattern (`aria-haspopup`, `aria-expanded`, `role="menu"`/`"menuitem"`) already used by the navbar's own account menu — reused convention, new (unavoidably component-scoped) CSS. Non-archived rows: Edit, Archive, Delete. Archived rows: Restore, Delete. Matches the reference image.
- **Delete dialog**, reusing the existing `app-confirm-dialog` (built on the shared `app-modal`, unchanged): title "Delete Product", the exact specified message, the product's thumbnail and name, the exact permanent-and-cannot-be-undone warning, Cancel / Delete Permanently (red). When blocked: title becomes "Cannot Delete", the real reason is shown in place of the generic message (no internal id anywhere in it), the primary button becomes "Archive Instead" (only when archiving is itself currently allowed) or a plain "OK", and the danger styling turns off.
- **Archive dialog**: title and confirm button both "Archive Product", the exact specified message first, then the existing dynamic detail (open orders/rentals still running, or a package that would be affected) as supporting text — kept because it's genuinely useful and conflicts with nothing in the spec.
- **Restore dialog**: title and confirm button both "Restore Product", the exact specified message, plus the existing "comes back as a draft" detail.
- **Newest-first default, no raw ids, minimized fields/badges**: already done in Part 7; reconfirmed still in effect, not re-done.
- **Duplicate-submission guard**: a new `deleteBusy` flag disables the confirm path while a delete is in flight.

### 8.3 Modified files

| File | What changed |
|---|---|
| `core/services/product-archive.ts` | `Dependencies` gained `packages`; `deleteBlocker()` now allows `draft` or `archived` (not published/suspended/pending), and blocks on a nonzero package count |
| `members/abdallah/products/manage/manage-products.component.ts` | New `deleteCheck`/`deleteBusy`/`openActionsFor` state; rewritten `askDelete`/`onDeleteDialogConfirm`/`dependenciesOf` (now identity-aware and packages-aware); new `thumbnailOf()`, `toggleActions()`, `closeActions()`, outside-click/Escape `HostListener`s |
| `members/abdallah/products/manage/manage-products.component.html` | Thumbnail cell; three-dot dropdown replacing inline buttons; rewritten delete/archive/restore dialogs with thumbnail+name and exact wording |
| `members/abdallah/products/manage/manage-products.component.css` | New, minimal rules for `.thumb`, `.actions-menu`/`.dropdown`/`.btn-icon`, `.dialog-product` (budget: file now 5.13 kB, under the warning threshold's near-neighbors, well under the 8.19 kB error threshold) |
| `core/i18n/page-dictionary.ts` | New keys for the dialog titles/buttons; two existing keys (`ui.archive-product`, `ui.restore-product`) had their English text changed from a question-mark phrasing to the exact spec wording — confirmed via a repo-wide search that **only this page uses either key**, so no other page's wording changed |
| `features/company/company.module.ts` | Added `SafeImageComponent` to the module's `imports`, so `<app-safe-image>` is available in this page's template (no other page affected) |
| `docs/screenshots/*.jpg` (new) | The 8 screenshots referenced below |

### 8.4 Dependency verification results (live, read-only; nothing confirmed)

Cross-module inspection, as instructed, before any of the above was written:

| Dependency | How it's checked | Live result |
|---|---|---|
| Orders | `countTransactions` on identity-filtered orders | Working — Temporary Event Flooring and Banquet Chair both correctly blocked ("Only drafts and archived...") before this layer even runs, since both are Published |
| Rentals | same, identity-filtered rentals | Same |
| Reviews / Comments | unchanged, pre-existing | Unchanged |
| **Packages (new)** | `this.packages.list` (already loaded in-memory) filtered by `package.items[].productId` | Code-verified; **no live product currently belongs to a package** (0 packages exist, per Part 7), so this specific new check could not be live-triggered with real data — traced by code review instead |
| Cart / Wishlist | Investigated, not newly blocking | See below |
| Events | Investigated, transitively covered | See below |
| Delivery | Investigated, transitively covered | See below |
| Inventory / QR tracking | Investigated, no new orphan risk | See below |

**Cart/Wishlist:** these are per-customer records (Nada's `carts` resource), not queryable platform-wide by `productId` without reading every customer's cart — no existing mechanism in the app does this anywhere (confirmed by search). A stale cart/wishlist line pointing at a deleted product is already handled gracefully today: checkout already refuses an unavailable product at the cart stage (confirmed in the earlier compliance audit, §1.6/archive notes). **Not added as a blocking check** — doing so would mean building a new, platform-wide, cross-customer read with no existing precedent, which is exactly the kind of cross-module build this pass was told to report rather than implement. Flagged for Nada's input if the team wants it.

**Events:** an event-linked order or rental is still an order or rental — already counted by the orders/rentals check above. No separate, redundant check was added.

**Delivery:** shipments reference an order or rental (not a product id directly, per the earlier full-project audit's delivery findings) — already transitively covered the same way.

**Inventory/QR tracking:** a product's own `tracking` field is deleted along with the product record itself (nothing orphaned); a rental's `unitCodes` (still not implemented anywhere, per Part 6's handoff to Yaqeen) would already be caught by the rentals check if it ever existed.

**Scenarios from your list, actually exercised live (desktop), screenshots in `docs/screenshots/`:**
- Three-dot menu open/close, keyboard Escape, outside click — `02-desktop-actions-menu.jpg`
- Product with historical orders + active rentals (Banquet Chair) → "Cannot Delete" (status gate) → `03-desktop-cannot-delete.jpg` (shown on Temporary Event Flooring; identical result on Banquet Chair, confirmed separately)
- Archive confirmation rendering, with the dynamic "will carry on as normal" detail (Lounge Sofa Set) → `04-desktop-archive-confirm.jpg`
- Archive correctly **refused** by the pre-existing, untouched `archiveBlockedByRentals` check (Banquet Chair: "3 rental requests are waiting for your answer...") — confirms "prevent archiving when it would interrupt an active workflow" still works
- Search + status filter together ("banquet" + no status filter → exactly one row; Draft filter → correctly empty, confirming no draft products currently exist)
- Product counts: "Products (28)" stayed accurate through every filter/search change
- Mobile responsive (375×812): table→card layout, thumbnail correctly sized after a real bug fix (see 8.5), three-dot menu opens correctly → `05-mobile-table.jpg`, `06-mobile-actions-menu.jpg`
- Arabic/RTL: full mirrored layout, dropdown menu items translated ("تعديل"/"أرشفة"/"حذف"), dialog titles and the "Archive Instead" button translated → `07-arabic-rtl-table.jpg`, `08-arabic-cannot-delete.jpg`

**Not reachable with current live data (reported honestly, not faked):**
- **"Product without dependencies" / "ambiguous reused-ID blocks delete" / Restore eligibility**: all three need a product that is already `draft` or `archived`. Checked live: **zero** draft and **zero** archived products currently exist for company 1. Creating one to test was deliberately not done, per the explicit instruction not to create or modify live records during verification. These paths were instead verified by direct code trace: the early status check in `askDelete()` only short-circuits for non-draft/archived products, so for a draft or archived product the function proceeds to the full `dependenciesOf()` check exactly as written and tested in Part 7's identical pattern; this was not re-confirmed by an actual click-through.
- **"Failed dependency verification"** (a network/read failure): the `read()` try/catch-to-null pattern is unchanged from the pre-existing code and not independently forced live (no network-fault injection tool available here); reasoning carries over from the pre-existing, already-shipped behavior.

### 8.5 A real bug found and fixed during verification

The first mobile screenshot showed the thumbnail rendering as a giant full-width image instead of a small icon. Root cause: `.thumb` was a `<span>` (inline by default) with an explicit `width`/`height` — which a plain inline element ignores. Fixed with `display: inline-block` on `.thumb`. Re-verified: `05-mobile-table.jpg` shows the corrected, correctly-sized thumbnail. Caught and fixed before this report was written, not left as a known issue.

### 8.6 Known, honestly-reported limitation

The blocked-delete reason text (e.g., "Only drafts and archived products can be deleted...") is **not translated** in Arabic — confirmed live (`08-arabic-cannot-delete.jpg` shows the dialog chrome in Arabic but this one sentence in English). This matches the codebase's existing, pre-existing pattern: every dynamic, data-dependent message in this file (the archive dialog's "will carry on as normal" detail, the pending-rentals toast, etc.) has always been English-only, since these strings include run-time counts/names and were never pre-registered translation keys. This is not a new regression introduced here — it's consistent with how the page already worked — but it is a genuine, pre-existing gap against the global rule "Support English LTR and Arabic RTL," reported rather than silently left unmentioned.

### 8.7 Compilation and build results

- `npx tsc -p tsconfig.app.json --noEmit`: clean, zero errors (caught and fixed one real Angular template scoping error — `*ngIf="archiving as a"` on a `<div>` doesn't extend its template variable to a sibling `<p>` — before this was clean).
- `npm run build`: fails **only** on the same two pre-existing, unrelated CSS-budget errors already reported in the project-wide audit and in Part 6/7 (`service-provider-manage-services.component.css`, `service-details.component.css`) — confirmed by name that neither is a file this pass touched. `manage-products.component.css` itself is now a new *warning* (5.13 kB, under the 4.10 kB warning line's many existing neighbors, well under the 8.19 kB error line) — not a build failure.

### 8.8 Remaining blockers / decisions requiring approval

- Whether to pursue a platform-wide Cart/Wishlist dependency check (would need a new, cross-customer read with no existing precedent — flagged, not built).
- The three scenarios that need a draft/archived test product to truly click-through (8.4) — whether you want one created deliberately for this specific verification (would require lifting "do not create live records" for this one case), or whether the code-trace-level verification already done is sufficient.
- The Arabic translation gap for dynamic blocked-delete messages (8.6) — whether to leave this consistent with the rest of the page's existing dynamic-text pattern, or raise it as its own small follow-up.
- Everything already listed as pending from Parts 6–7 (AI features, Ollama, image upload infrastructure, the archive/delete check in `product-archive.ts`'s own call sites elsewhere, the Home page's cached stats) remains exactly as it was — none of it was touched in this pass, per the explicit scope restriction.

---

## Part 8 addendum (2026-12-11, fourth pass): Arabic translation of dynamic messages, re-verification

**Scope:** finish the items explicitly left open at the end of Part 8 — translate the dynamic delete/archive/restore/dependency-blocking messages, re-confirm the offer-type and legacy-transaction rules, and formally document the Cart/Wishlist limitation for Nada. No live record created, deleted or modified; every dialog opened for verification was cancelled. Nothing pushed or merged. The approved visual design (8.2) is unchanged — only message text and one stale test assertion changed.

### How the existing i18n mechanism actually handles a dynamic message

Investigated `core/i18n/i18n.ts`'s `translateText()` (the `| tr` pipe) before changing anything: it (1) looks up the **whole string** for an exact match first, (2) falls back to a slug-style lookup, (3) as a last resort, splits the string on its **first** `": "` and looks up only the text **before** it — the matched "head" is translated, and the "detail" after the colon is **kept exactly as written** ("the detail is kept as is", per the function's own doc comment). This is a real, already-built, already-used pattern in this codebase (e.g. the existing `"Known message: detail"` handling) — not something invented for this task. Every message below was adapted to fit this exact mechanism, nothing new was built.

- **Fully static messages** (no interpolation) were registered as one exact English→Arabic pair in `core/i18n/message-dictionary.ts` (the dictionary `translateText()` already reads) — no code restructuring needed, since an exact match is checked first.
- **Dynamic messages** (a count, a pronoun) were restructured, in `product-archive.ts`/`inventory-conflicts.ts`/`manage-products.component.ts`, to put a short, fixed, newly-registered phrase **before** a colon, with the existing count/pronoun wording kept **exactly as it already was after it** — confirmed against the existing test suite's regexes (which check substrings, not the whole message), so no detail wording moved or changed.
- `archiveMessage()`'s base sentence previously embedded the product's own name — since a product name is never translated anywhere in this app (confirmed earlier), and the dialog already shows the name and photo separately, the name was dropped from this one sentence (not from the dialog) so the sentence could become a second, fully fixed, fully translatable string. Checked first: no existing test asserts the name appears in this function's output, so nothing broke.

### 21 new dictionary entries added (`message-dictionary.ts`, `msg.1050`–`msg.1070`)

Covering: `archiveMessage()`'s two variants, `archiveBlockedByRentals()`'s head and its null-check message, `archiveError()`'s two messages, `restoreError()`'s two messages, `deleteBlocker()`'s four messages (status gate, read-failure, the shared "Cannot be deleted" head used by both the orders/rentals and the packages case, and reviews/comments), the new ambiguous-identity message's head and its read-failure counterpart in `manage-products.component.ts`, the offer-type-change read-failure message, and `offerChangeError()`'s two heads ("Cannot stop renting yet" / "Cannot stop selling yet"). Plus the two dialog-level primary messages that were already piped through `| tr` since Part 8 but had never actually been registered anywhere (the Archive and Restore dialogs' exact spec wording) — found and fixed only once live-checking exposed that gap (see below).

### What was actually live-verified in Arabic vs. verified by dictionary registration + the project's own i18n-check script

**Live-clicked and read in the browser (desktop, Arabic):**
- The blocked-delete dialog on a published product ("Temporary Event Flooring") — title, the full dynamic status-gate reason, and the "Archive Instead" button all rendered correctly in Arabic.
- The archive confirmation dialog (Lounge Sofa Set, no open orders/rentals) — title, the primary spec message, the product name (correctly left in English, same as everywhere else in the app), the supplementary reassurance sentence, and **both** buttons (added `[cancelText]="'common.cancel' | t"` to all three dialogs once this live check showed "Cancel" was the one piece still hardcoded in English — the shared `app-confirm-dialog` component's own default, now overridden only on these three usages, not changed for any other page that reuses the same shared component).
- This same pass is what caught that the Archive and Restore dialogs' **primary** spec-exact messages (written directly in the template with `| tr`, since Part 8) had never actually been registered in any dictionary and were still rendering in English despite the pipe being present — found by reading the live Arabic screenshot carefully, not assumed. Fixed immediately (`msg.1068`, `msg.1069`), re-verified live.

**Verified only by dictionary registration + `node scripts/i18n-check.mjs`** (the project's own existing translation-coverage script, run before and after — not a new test): the delete-eligible "Are you sure you want to permanently delete this product?" message (no draft/archived product exists to click through, same limitation as Part 8's §8.4), the packages-blocking and reviews/comments-blocking delete messages, the ambiguous-identity message, and both `offerChangeError()` heads. `i18n-check.mjs` confirms every new key has non-empty English *and* Arabic text and that nothing new was left untranslated; it reported the exact same 13 pre-existing problems before and after (none in Manage Products), so nothing regressed and nothing new is unaccounted for.

**Known, reported limitation:** `offerChangeError()` can return **two** joined problems at once (both sale and rental stopped in the same edit). `translateText()` only ever splits on the *first* colon in a string, so if both problems occur together, only the first one's head is correctly isolated and translated — the mechanism itself doesn't support translating two independently-headed clauses joined into one string. This is a real edge case, not fixed (there is no deeper "existing mechanism" to extend to without building a new one, which was out of scope), and is rare in practice (it needs a product to simultaneously lose both its sale and rental eligibility in one edit).

### Re-verified per your explicit checklist

- **"Both" offer type still blocked for new products:** re-confirmed in code (`product-record.ts`'s `validateDraft()` still refuses `offerType === 'both'` unconditionally, line 118) — untouched by anything in this pass.
- **Legacy transactions preserved:** re-read Banquet Chair (id 1) directly from the live API — still `offerType: "both"`, `sale.price: 32`, `rental.dailyPrice: 2.5`, stock pools intact. Nothing in today's work touched this or any other live record.
- **Approved design unchanged:** confirmed — every change in this addendum is to message text (English wording minimally reshaped only where needed for the colon-split, detail clauses kept verbatim) and one outdated test assertion; no layout, component structure, or visual element changed from what was already verified in Part 8's screenshots.

### Cart and Wishlist dependency limitation — documented for coordination with Nada

Restating this plainly, as its own item, since it is a real, unresolved gap rather than something fixed today: **deleting or archiving a product does not check whether it sits in any customer's cart or wishlist**, because there is no existing mechanism anywhere in this app to query carts/wishlists platform-wide by product id — they are per-customer records under Nada's `carts` resource, and nothing today reads across every customer's cart at once. The one existing safeguard is downstream, not at delete/archive time: checkout already refuses to proceed with a product that is no longer available. **This was deliberately not built as a new blocking check** in this pass, since doing so would mean a new, platform-wide, cross-customer read with no precedent anywhere in the codebase — exactly the kind of cross-module build this task was told to flag rather than implement unilaterally. **Raised here explicitly for Nada's input**: if the team wants Delete/Archive to also warn about stale cart or wishlist entries, that needs her decision on how (and whether) her `carts` resource should expose a cross-customer, by-product-id read, and her implementation — not something to be added from this module alone.

### Compilation and build (this addendum)

- `npx tsc -p tsconfig.app.json --noEmit`: clean, zero errors.
- `node src/app/members/abdallah/tests/run.mjs`: **391/391 pass** — including a fix to one existing assertion in `product-archive.spec.ts` that Part 8's own status-rule change (allowing archived products to be deleted) had already made stale (it still asserted the old "drafts only" wording); updated the assertion to match the current, approved rule. **No new test was added** — this is a correction to an existing one that had fallen out of date.
- `node scripts/i18n-check.mjs`: same 13 pre-existing failures as the baseline, none in this module, nothing new.
- `npm run build`: fails only on the same two pre-existing, unrelated CSS-budget errors already reported in every prior pass (`service-provider-manage-services.component.css`, `service-details.component.css`) — confirmed unrelated to anything changed here.

### Items still requiring your approval (unchanged from Part 8, repeated for visibility)

Everything listed at the end of the original Part 8 (8.8) still stands — this addendum closed the translation gap and the Cart/Wishlist documentation item specifically; it did not resolve the draft/archived-product test-data gap, the Arabic edge case just described, or anything from Parts 6–7.

Nothing pushed or merged. Waiting for your manual verification and approval before the next task.
