# DFD coverage: design cycles vs. the code

Date: 2026-12-09. Branch `feature/tariq-phases-01-10`, working tree (uncommitted changes included).

Sources (the team's design PDFs, not in the repository):

- `Customer_50_Data_Flow_Diagrams.pdf`: customer cycles 01–50 (47–50 are proposed enhancements, not official requirements)
- `Equipment_Company_Revised_DFD.pdf`: revised delivery cycles ED01–ED08 + owner cycles O01–O44
- `Service_Providers_8_Categories_DFD.pdf`: SP01–SP69
- `EventAI_Admin_Data_Flow_Atlas.pdf`: AD01–AD51

## How to read this

| Mark | Meaning |
|---|---|
| ✅ | Built: a page or service implements the cycle's main flow. Unit tests exist where named. |
| 🟡 | Partial: the main flow exists, and the gap is named in the row. |
| ⛔ | Built as far as possible locally, but blocked by an external service. See [EXTERNAL-ACTIVATION.md](EXTERNAL-ACTIVATION.md). |
| ❌ | Not built. |
| 🔀 | (no longer used: Marwa's `main` pages are now in the working tree) |

**Limits of this audit.** The classification comes from reading the code and running the unit-test suites (all pass, see [INTEGRATION-CHECKPOINT.md §9](INTEGRATION-CHECKPOINT.md)). The flows were **not** walked through in a browser for this table. The PDFs' own rules are used as the yardstick. These rules always apply and are not repeated in every row:

- MockAPI cannot enforce authorization, atomic stock or reservations, or idempotency. Every guard is client-side.
- Payments are mock only.
- The PDFs describe these cycle counts and API names as *proposals*.

## Summary

Updated 2026-12-09 after the final integration audit ([FINAL-INTEGRATION-AUDIT.md](FINAL-INTEGRATION-AUDIT.md)): AD18 moved from ✅ to 🟡 (its page text store does not exist), so 217 → 216 ✅. Partial: **C19**, **AD18**. Blocked by external services: **C02**, **AD27**, **AD46**, **AD51**.

| Document | Cycles | ✅ | 🟡 | ⛔ | ❌ |
|---|---|---|---|---|---|
| Customer | 50 | 48 | 1 | 1 | 0 |
| Equipment company (ED + O) | 52 | 52 | 0 | 0 | 0 |
| Service providers | 69 | 69 | 0 | 0 | 0 |
| Admin | 51 | 47 | 1 | 3 | 0 |
| **Total** | **222** | **216** | **2** | **4** | **0** |

Updated again on 2026-12-09 after the final 18-gap closure (decisions approved by Tariq, see BUSINESS-RULES "Decided"). Earlier the same day: 204 ✅ / 11 🟡 / 7 ⛔. Before the gap work: 139 ✅ / 39 🟡 / 7 ⛔ / 34 ❌ / 3 🔀.

**Verification coverage (separate from implementation).** 70 of the 222 rows name a specific automated test (64 before the final integration audit; +06, 07, O43, AD22, AD37, AD38), and 4 cycles (C22, C23, O08/SP07 through the enhancer) were verified live against the real local models and ComfyUI. Every suite passes (INTEGRATION-CHECKPOINT §9). **No cycle was walked through in a browser in this pass** (the dev-server port was in use by another session), so "built" is not "verified end to end".

### Gap work (2026-12-09, uncommitted)

| Gap | What was built | Cycles |
|---|---|---|
| Supplier side of RFQ | `supplier-rfq.ts` (rules, 7 tests), `SupplierRfqService`, supplier page `quote-requests` (company + service provider), admin page `/dashboard/admin/rfqs`. Same MockAPI resource as Marwa's `QuoteRequestService`; only appends quote versions. | O35–O38, SP12–SP13, AD26, C37 |
| Two-sided delivery contracts | `contractTransition` (proposed → active / declined / withdrawn, active → ended with reason), provider page `delivery-contracts`, supplier page shows withdraw/end with reason (6 tests). Older `active` records still read. | ED02, ED08, SP58–SP59 |
| Admin delivery oversight + reports | `/dashboard/admin/delivery`: contracts, shipments, open exceptions (resolve with note), stale/unused contracts, delivery report (`delivery-report.ts`, tests). Provider delivery report on the contracts page. | AD30–AD36, AD41, SP69 |
| Marwa's `main` pages | Feasibility, risk, sustainability and post-event pages applied from `origin/main` into the working tree (no merge commit), texts translated. | C30, C33, C34, C45 |
| Category steps | `category-milestones.ts` (steps per category, in order, by provider or customer; tests), panel on provider bookings and My Bookings, optional `milestones` field on bookings. | SP23–SP56 (most) |
| Service delivery + risk overview | Service providers hire a Delivery provider and request a leg for a confirmed booking (`bookingId` on the shipment, Dana's rules read it). Admin risk page `/dashboard/admin/risks`. | SP20, SP21, SP56, AD50 |
| Smaller gaps | Customer cancels a `placed` order (C41); pre-checkout notes (C48); event "needs your attention" panel (C49); provider financial report (SP18); admin "request correction" (AD07); support triage (AD45); AI audit denied filter (AD48); AI knowledge page (AD51, preview only). | C41, C48, C49, SP18, AD07, AD45, AD48, AD51 |
| Equipment calendar, refunds, deposits, package customization (2026-12-09, later) | `equipment-calendar` (ED04/O17, 5 tests), `refund-policy` (O39/C40, 5 tests), `package-customize` (C14, 3 tests), `access-log` (AD10, 2 tests, not connected). Pages `/dashboard/company/calendar`, `/dashboard/company/refunds`, `/account/deposits`, `/products/:id/customize`. | ED04, O17, O39, C40, C14, AD10 |
| Final 18-gap closure (2026-12-09, decisions approved by Tariq) | `rental-lifecycle` (D7, O32), shared buffered availability (D28), `service-payment` (SP14, D10), `provider-feasibility` (SP33), `concept-exchange` (SP38), versioned `faq-knowledge` + `FaqService` (AD51, D18), approved `supplier-quality` + `app-supplier-score` (O44), customer-pays delivery default (`delivery-cycle`), open.er-api.com rates (C46), sign-in access log in `AuthService` + `/dashboard/admin/access` (AD10), package customize link (C14), ComfyUI installed and live-verified (C22, C23, O08, SP07). | C14, C22, C23, C46, ED04, O08, O32, O44, SP07, SP14, SP33, SP38, AD10, AD51 |

### What is still open

1. **Needs an external action (⛔ 4):**
   - C02 passkey: Identity Platform upgrade and a passkey-capable OIDC provider in the Firebase console (EXTERNAL-ACTIVATION §4)
   - AD27 `disputes` collection (§1), AD46 `aiAudit` collection (§2), AD51 `faq` collection (§7): created in the MockAPI dashboard by the team
2. **Architectural limit (🟡 1):** C19 event membership is checked in the browser only; server-side enforcement needs a backend that the approved architecture does not include.
3. **Resolved in the final closure:** C14, C22, C23, C46, ED04, O08, O32, O44, SP07, SP14, SP33, SP38, AD10 (see rows). The REV-10 dispute metric reads the `disputes` collection, so scores stay "Insufficient data" until it exists.

**Not verified in a browser.** These pages need signed-in test accounts, so they were checked only with unit tests, `tsc`, the build and the translation check. A signed-out visit to an admin page redirects to login as expected.

---

## Customer (01–50)

| # | Cycle | Status | Where / gap |
|---|---|---|---|
| 01 | Registration | ✅ | `public/auth/register`, `pending`. No public admin registration. |
| 02 | Login & biometric | ⛔ | Email/password login ✅ (`login`); sign-ins recorded in the access log (AD10). Passkey through Firebase needs Identity Platform and a passkey-capable OIDC provider (EXTERNAL-ACTIVATION §4; a console action, possibly paid). The old face-api login stays disabled. No biometric data is stored and no session is fabricated. |
| 03 | Profile management | ✅ | `account/my-profile`. Re-authentication runs before sensitive changes (`auth.service`). |
| 04 | Account recovery | ✅ | `reset-password` (`sendPasswordResetEmail`). The page does not reveal whether an email exists. Biometric re-enrolment depends on C02. |
| 05 | Product browsing & search | ✅ | `products-listing`, `advanced-search`, plus optional semantic search (AI). |
| 06 | Product comparison | ✅ | `compare-products`. TypeScript computes the totals and the AI only explains them. R-01/R-02: the AI rental price and availability are checkout's `rentalCost` and the shared `rentableUnits` rule (test `ai-checkout-consistency`: AI = checkout = `AvailabilityService` for identical records). |
| 07 | Purchase | ✅ | `cart` → `checkout` → `payment` → `order-confirmation`. Only the signed-in customer can create orders, rentals and bookings (test `customer-transactions`). Atomic stock change needs a real API. |
| 08 | Rental | ✅ | `rent-panel`, `rental-checkout`, overlap check (`booking-availability-rules`, 29 tests). R-06: the direct rental payment checks blocked periods and records one master order per checkoutId (test `direct-rental-master-order`). |
| 09 | Wishlist | ✅ | `wishlist`. Does not reserve stock. |
| 10 | Shopping cart | ✅ | `cart`, `service-cart` (tests). Not a reservation. |
| 11 | Venue booking | ✅ | `venue-booking` → provider confirms in `service-provider-manage-bookings`. |
| 12 | Service booking | ✅ | `service-booking`, `booking-request-form`. |
| 13 | Food & catering | ✅ | `catering-booking`. Minimum guests are enforced in `booking-availability-rules`. |
| 14 | Package booking | ✅ | Package page links to `/products/:id/customize` (`package-customize`, tests C14-1..3). Decision 29 (Tariq): a cart may mix purchases, rentals and services from several suppliers under one checkoutId and master order; changed prices, stock or address stop payment until checkout is reviewed; service bookings paid later are added to the same master order (SP14). A stored package that itself combines equipment and services is not built. |
| 15 | Create event | ✅ | `events/create`. |
| 16 | Event requirements | ✅ | `event-requirements`. |
| 17 | Budget management | ✅ | `event-budget-planner`, `event-budget-ledger` (tests). Estimates and committed costs are kept separate. |
| 18 | Schedule management | ✅ | Schedule in `event-details` + `event-schedule-generator`. |
| 19 | Event collaboration | 🟡 | `inviteCollaborator`, owner/editor/viewer roles (`getEventRole`, test C19-1: non-members and unknown roles get no access). Membership is enforced in the browser only: MockAPI cannot enforce it server-side, and a server is outside the approved architecture. |
| 20 | Multi-event management | ✅ | `my-events`. AI memory is scoped by user and event. |
| 21 | AI shopping assistant | ✅ | `/ai/chat`. Tools need confirmation before any write. |
| 22 | AI event designer | ✅ | Text concept and a real SDXL image through local ComfyUI (live test `01 event designer with a real ComfyUI image`, 2026-12-09). |
| 23 | AI room scanner | ✅ | Photo/video analysis via Qwen-VL and the redesign image through ComfyUI `venue-redesign` (live test `02 room scanner with redesign`, 2026-12-09). |
| 24 | AI equipment recommendation | ✅ | `equipment-recommendation`. Only real products are recommended. |
| 25 | AI offer comparison | ✅ | `offer-comparison`. |
| 26 | AI budget planner | ✅ | `budget-planner`. Calculations are done in TypeScript. |
| 27 | AI rental advisor | ✅ | `rental-advisor`. Deposit is shown separately. |
| 28 | AI availability | ✅ | `availability-assistant`. |
| 29 | AI visual product search | ✅ | `visual-product-search` (vision description → text search). |
| 30 | AI event feasibility | ✅ | AI feature `feasibility-analyzer` + Marwa's event feasibility page (from `main`, in the working tree, not committed). |
| 31 | AI layout optimization | ✅ | `venue-layout-optimizer`, `event-venue-layout`. |
| 32 | AI contract & quote analysis | ✅ | `contract-analyzer`. |
| 33 | AI risk planning | ✅ | AI feature `risk-planner` + Marwa's event risk page (from `main`, in the working tree). |
| 34 | AI sustainability | ✅ | AI feature `sustainability-advisor` + Marwa's event sustainability page (from `main`, in the working tree). |
| 35 | AI schedule generator | ✅ | `schedule-generator` + `event-schedule-generator`. Approval is required before saving. |
| 36 | AI customer support | ✅ | `/ai/support`, `contact`. |
| 37 | RFQ & supplier bidding | ✅ | Customer: `event-quotes`. Suppliers: `/dashboard/company|service-provider/quote-requests` (`supplier-rfq`, 7 tests): send a quote, revise it as a new version when asked. Customer is notified. Not atomic (MockAPI). |
| 38 | Checkout & mock payment | ✅ | `payment`, master order (`master-order-reconcile`, tests). The duplicate guard is client-side only. |
| 39 | Order tracking | ✅ | `order-details`, `rental-order-details` (status history). |
| 40 | Rental return & deposit | ✅ | `rental-return-settlement`, inspection in `company-manage-rentals`. Customer page `/account/deposits` (`refund-policy`, tests C40-1..2): held / refunded / partly refunded / kept, late fee, damage and balance from the recorded inspection, with a link to open a dispute. Saving disputes needs the `disputes` collection (AD27, §1). |
| 41 | Cancellation & refund | ✅ | Customer cancels a sale order while it is still `placed` (`OrderService.cancelByCustomer`, order details page; mock payment marked refunded). After the supplier confirms, only the supplier cancels. Rentals and bookings already cancellable. |
| 42 | Digital contract | ✅ | Rental agreement e-signature (`e-signature/`, tests). A simple signature only, not legally verified. |
| 43 | Notifications | ✅ | `notification-center`, polling every 30 s (labelled as polling). Push needs an external service. |
| 44 | Reviews & ratings | ✅ | `review-panel`, `my-reviews`. Only eligible, completed transactions can be reviewed. |
| 45 | Post-event reports | ✅ | `post-event-analytics` in `event-money` + Marwa's post-event analytics panel (from `main`). |
| 46 | Language & currency | ✅ | Arabic/English with RTL (i18n check 100%). Display conversion from open.er-api.com (approved by Tariq; `parseOpenErApi`, test C46), 6-hour cache, 48-hour staleness limit, attribution; JOD stays the charged amount. |
| 47 | Smart event replanning *(enhancement)* | ✅ | `my-events` replan review. Confirmed bookings are not changed silently. |
| 48 | AI pre-checkout review *(enhancement)* | ✅ | `app-pre-checkout-review` on checkout (`pre-checkout-review`, 3 tests): advisory notes computed in TypeScript; optional assistant explanation that cannot use tools. Never blocks payment. |
| 49 | Proactive AI assistance *(enhancement)* | ✅ | `app-event-attention` on the event page (`event-attention`, 3 tests): runs when the page opens, no background job or push. |
| 50 | Duplicate previous event *(enhancement)* | ✅ | `create-event?copyFrom=`. Does not copy bookings or payments. |

## Equipment company

### Revised delivery cycles (ED01–ED08)

| # | Cycle | Status | Where / gap |
|---|---|---|---|
| ED01 | Delivery partner discovery | ✅ | `companies/delivery-partners`, `isEligibleDeliveryProvider` (approved, Delivery category only). |
| ED02 | Delivery contract negotiation | ✅ | The supplier proposes (`proposed`), the provider accepts or declines on `/dashboard/service-provider/delivery-contracts`, the supplier can withdraw; either party ends an active contract with a reason (`contractTransition`, tests). Only `active` contracts are used for shipments. |
| ED03 | Dispatch sale shipment | ✅ | `requestShipment`. Needs an active contract, one shipment per leg (tests). |
| ED04 | Dispatch rental outbound & return | ✅ | Delivery and return legs. Decision 28 (Tariq): one shared rule `heldAvailableQuantity` (tests ED04-1..3, D28-1..2) used by the customer availability check, rental approval, checkout, cart, AI proposals, date changes and the company calendar; per-product preparation buffer `availability.bufferDays` (0–30) before and after each rental. |
| ED05 | Handoff & delivery tracking | ✅ | `delivery-management` status steps. No GPS claim. |
| ED06 | Delivery fees & mock settlement | ✅ | Fee per leg and payer per contract; mock settlement statement and record (see SP68). Deposits are never included. Platform-wide default payer is still an open decision. |
| ED07 | Return handoff & inspection | ✅ | Return leg + owner inspection (`rental-return-settlement`, AI condition checker is advisory only). |
| ED08 | Delivery exception & contract closure | ✅ | Provider reports an exception (Dana); admin closes it with a resolution note (`/dashboard/admin/delivery`); contracts end with a reason by either party; the admin sees ended contracts and their reasons. |

### Owner cycles (O01–O44)

| # | Cycle | Status | Where / gap |
|---|---|---|---|
| O01 | Company registration | ✅ | `register` (company role), pending until approved. |
| O02 | Company approval | ✅ | Admin › Companies. |
| O03 | Company login | ✅ | `login` with role redirect. |
| O04 | Company profile | ✅ | `company-profile-edit`. |
| O05 | Account recovery | ✅ | `reset-password`. |
| O06 | Add product | ✅ | `members/abdallah/products/manage`. |
| O07 | AI seller assistant | ✅ | `seller-assistant` (vision). |
| O08 | AI product image enhancer | ✅ | `product-enhance` ComfyUI workflow (live test `10 image enhancer`, 2026-12-09). |
| O09 | AI condition checker | ✅ | `condition-checker` (advisory). |
| O10 | Product offer type | ✅ | Sale / rent / both on the product record. |
| O11 | AI dynamic pricing advisor | ✅ | `pricing-advisor`. Advice only. |
| O12 | Rental & delivery terms | ✅ | Product record terms (min/max days, deposit, delivery). |
| O13 | Edit product | ✅ | `manage-products`. |
| O14 | Delete & archive | ✅ | `product-archive`. |
| O15 | AI package builder | ✅ | `package-builder`, `package-details`. |
| O16 | Inventory management | ✅ | `members/abdallah/inventory`. |
| O17 | Availability calendar | ✅ | `/dashboard/company/calendar` (`equipment-calendar`, tests O17-1..2): month view per rental product with held/free units per day, trip and not-yet-returned days marked, blocked days and days outside the rental window from the product, rentals of the month, and pending requests that clash. Read only. |
| O18 | Smart availability validation | ✅ | `stock-rules`, `booking-availability-rules` (tests). |
| O19 | Stock adjustment | ✅ | `stock-adjustments`, admin `inventory-review`. |
| O20 | QR equipment tracking | ✅ | `qr-code`, `unit-codes`, `unit-history` (tests). |
| O21 | Receive purchase order | ✅ | `company-manage-orders`. |
| O22 | Accept / reject purchase | ✅ | `company-manage-orders`. |
| O23 | Order confirmation & payment | ✅ | Mock payment + master order. |
| O24 | Order preparation & delivery | ✅ | Order status steps + delivery shipment (ED03). |
| O25 | Complete sale | ✅ | `company-manage-orders`. |
| O26 | Receive rental request | ✅ | `company-manage-rentals`. |
| O27 | Accept / reject rental | ✅ | `company-manage-rentals`. |
| O28 | Digital rental contract | ✅ | Rental agreement e-signature. |
| O29 | Rental deposit | ✅ | Deposit kept separate in totals and settlement. |
| O30 | Equipment handover | ✅ | Handover in `rental.service`, `transaction-deadlines`. |
| O31 | Active rental | ✅ | `company-manage-rentals`, overdue status. |
| O32 | Modification & early return | ✅ | Decision 7 (Tariq): the early-return policy is shown before checkout and saved on the rental (`termsSnapshot`); deterministic refund `earlyReturnRefund` on return (default no refund). Customer date changes with availability revalidation, price difference confirmed by the customer, extra charge or refund, history in `modifications` and notifications (`rental-lifecycle`, tests D7-1..3, O32-1..2). |
| O33 | Return & inspection | ✅ | `company-manage-rentals`, `rental-return-settlement`. |
| O34 | Completion & deposit settlement | ✅ | `rental-return-settlement`. |
| O35 | Receive RFQ | ✅ | `/dashboard/company/quote-requests` lists RFQs sent to the company. |
| O36 | Prepare smart quotation | ✅ | Quote form: quantity and price per requested item, terms, validity; totals computed in TypeScript (`buildSupplierQuote`). |
| O37 | Quotation negotiation | ✅ | Customer asks for a revision (Marwa); supplier sends a new version; earlier versions stay unchanged. |
| O38 | Quotation award | ✅ | Customer accepts (Marwa); the supplier sees "awarded to you" or "awarded to another supplier". |
| O39 | Cancellation & refund | ✅ | The company can cancel orders and rentals. `/dashboard/company/refunds` (`refund-policy`, tests O39-1..3): the cancellation/refund rules the services apply (72-hour window pinned to `canCancelRental`), deposit and late-fee terms per product, and every mock refund on the company's orders and rentals. The customer sees the same policy on `/account/deposits`. Early-return refund stays open (decision 7). |
| O40 | Notifications | ✅ | Notification center. |
| O41 | Reviews & ratings | ✅ | Reviews shown on products and the company profile. |
| O42 | Company dashboard | ✅ | `company-home`. |
| O43 | Financial reports | ✅ | `company-financial-reports`. Revenue excludes the deposit and subtracts non-deposit refunds (`paid-revenue`, 7 tests). |
| O44 | Supplier performance & quality score | ✅ | REV-10 approved weights 40/25/20/10/5, at least 5 completed transactions and evidence for every metric or "Insufficient data", four grades (`supplier-quality`, tests REV10-1..7). Shown in admin company management, company and provider profiles (`app-supplier-score`) and the AI product comparison. The dispute metric needs the `disputes` collection; until then the score is "Insufficient data". |

## Service providers (SP01–SP69)

### Shared cycles

| # | Cycle | Status | Where / gap |
|---|---|---|---|
| SP01 | Register independent provider | ✅ | `register` with one category. |
| SP02 | Admin approval | ✅ | Admin › Companies. |
| SP03 | Login & category routing | ✅ | `/dashboard/service-provider`. Delivery providers get `deliveries`. |
| SP04 | Profile & gallery | ✅ | `service-provider/profile`. The admin can hide gallery items. |
| SP05 | Create service | ✅ | `service-provider-manage-services`. |
| SP06 | Edit or archive service | ✅ | `service-provider-manage-services`. |
| SP07 | Service image enhancement | ✅ | Same `product-enhance` workflow, available to service providers (live test `10 image enhancer`). |
| SP08 | Packages & pricing | ✅ | Pricing models on the service record. |
| SP09 | Availability calendar | ✅ | `service-provider-availability-calendar`. |
| SP10 | Receive booking | ✅ | `service-provider-manage-bookings`. |
| SP11 | Accept or reject booking | ✅ | `service-provider-manage-bookings`. |
| SP12 | RFQ & quotation | ✅ | `/dashboard/service-provider/quote-requests` (same as O35–O36). |
| SP13 | Negotiation & award | ✅ | Revision as a new version; award shown to the supplier (same as O37–O38). |
| SP14 | Contract & mock payment | ✅ | Decision 10 (Tariq): provider acceptance holds the slot; the customer accepts the booking terms and the exact total (service + customer delivery charge; a pending fee blocks payment), pays with the mock payment; the payment is linked to the checkoutId and added to the master order as an allocation; execution of new bookings waits for payment (`service-payment`, tests SP14-1..5). |
| SP15 | Execution & completion | ✅ | `booking-execution-rules` (customer confirms or disputes). |
| SP16 | Modification & cancellation | ✅ | `booking-reschedule-rules`, `my-bookings`. |
| SP17 | Reviews & quality | ✅ | Reviews + `supplier-quality`. |
| SP18 | Dashboard & financial reports | ✅ | `/dashboard/service-provider/reports` (`provider-finance`, test): booked values per month; labelled as booked, not received. |
| SP19 | Notifications & support | ✅ | Notification center, contact. |
| SP20 | Delivery partner contract | ✅ | Equipment companies and service providers can propose contracts; the provider accepts or declines (see ED02). A Delivery provider cannot contract another one. |
| SP21 | Dispatch service delivery | ✅ | `/dashboard/service-provider/delivery`: a service provider (not itself a Delivery provider) proposes a contract and requests one delivery leg for a **confirmed** booking (`sourceType: booking`, `bookingId`; tests SP21-1..3). Only logistics fields go to the carrier. The booking city must be a governorate name, otherwise the row asks for a correction instead of guessing. Not atomic (MockAPI). |

### Category 1: Venue & space booking

| # | Cycle | Status | Where / gap |
|---|---|---|---|
| SP22 | Venue listing | ✅ | Venue fields (capacity) on the service record, `venues` pages. |
| SP23 | Venue layout | ✅ | Customer layout tool + "layout agreed" step. Milestone step on the confirmed booking (`category-milestones`, tests): the provider records it with a note; a progress record, no money moves. |
| SP24 | Venue slot booking | ✅ | `venue-booking`, overlap check. |
| SP25 | Venue readiness | ✅ | "Venue ready" step. Milestone step on the confirmed booking (`category-milestones`, tests): the provider records it with a note; a progress record, no money moves. |
| SP26 | Venue completion | ✅ | Generic execution/completion (SP15). |

### Category 2: Food & catering

| # | Cycle | Status | Where / gap |
|---|---|---|---|
| SP27 | Menu management | ✅ | `cateringMenus` in the service editor. |
| SP28 | Catering package | ✅ | Catering service + menus, `catering` pages. |
| SP29 | Production capacity | ✅ | Min/max guests + "production capacity reserved" step. Milestone step on the confirmed booking (`category-milestones`, tests): the provider records it with a note; a progress record, no money moves. |
| SP30 | Food dispatch | ✅ | "Food dispatched" step. Milestone step on the confirmed booking (`category-milestones`, tests): the provider records it with a note; a progress record, no money moves. |
| SP31 | Catering completion | ✅ | Generic completion. |

### Category 3: Event planning & organization

| # | Cycle | Status | Where / gap |
|---|---|---|---|
| SP32 | Planning package | ✅ | Generic service listing + pricing. |
| SP33 | Event feasibility | ✅ | Provider bookings page: "Check feasibility" for a pending request, from the needed fields only (date, times, guests, city, event type) against the provider's own lead time, blocked dates, coverage, guest limits, hours and calendar; unknowns are shown as unknown (`provider-feasibility`, tests SP33-1..3). |
| SP34 | Event schedule | ✅ | "Schedule shared with the customer" step. Milestone step on the confirmed booking (`category-milestones`, tests): the provider records it with a note; a progress record, no money moves. |
| SP35 | Vendor coordination | ✅ | "Vendors coordinated" step (note required). Milestone step on the confirmed booking (`category-milestones`, tests): the provider records it with a note; a progress record, no money moves. |
| SP36 | Event closeout | ✅ | Generic completion. |

### Category 4: Decoration

| # | Cycle | Status | Where / gap |
|---|---|---|---|
| SP37 | Decoration catalog | ✅ | Service listing + portfolio. |
| SP38 | Design concept | ✅ | Concept exchange on accepted bookings: provider shares versions (text and an optional https image address), the customer approves or asks for a revision with a note, every version kept (`concept-exchange`, tests SP38-1..2). Concept images can be generated with the AI event designer (ComfyUI, live-verified). |
| SP39 | Material & team capacity | ✅ | "Materials and team reserved" step. Milestone step on the confirmed booking (`category-milestones`, tests): the provider records it with a note; a progress record, no money moves. |
| SP40 | Setup & dismantle | ✅ | "Setup done" and "Dismantled" steps. Milestone step on the confirmed booking (`category-milestones`, tests): the provider records it with a note; a progress record, no money moves. |
| SP41 | Design acceptance | ✅ | "Design concept accepted" step, recorded by the **customer** on My Bookings. Milestone step on the confirmed booking (`category-milestones`, tests): the provider records it with a note; a progress record, no money moves. |

### Category 5: Photography

| # | Cycle | Status | Where / gap |
|---|---|---|---|
| SP42 | Portfolio & packages | ✅ | Portfolio in the service editor. |
| SP43 | Crew availability | ✅ | Calendar + "crew assigned" step. Milestone step on the confirmed booking (`category-milestones`, tests): the provider records it with a note; a progress record, no money moves. |
| SP44 | Coverage plan | ✅ | "Coverage plan agreed" step (note required). Milestone step on the confirmed booking (`category-milestones`, tests): the provider records it with a note; a progress record, no money moves. |
| SP45 | Media delivery | ✅ | "Media delivered" step, link in the note. Milestone step on the confirmed booking (`category-milestones`, tests): the provider records it with a note; a progress record, no money moves. |
| SP46 | Photography completion | ✅ | Generic completion. |

### Category 6: Technical setup

| # | Cycle | Status | Where / gap |
|---|---|---|---|
| SP47 | Technical listing | ✅ | Generic service listing. |
| SP48 | Technical requirements | ✅ | "Technical requirements confirmed" step (note required). Milestone step on the confirmed booking (`category-milestones`, tests): the provider records it with a note; a progress record, no money moves. |
| SP49 | Technical resource hold | ✅ | "Equipment and crew held" step. Milestone step on the confirmed booking (`category-milestones`, tests): the provider records it with a note; a progress record, no money moves. |
| SP50 | Installation & operation | ✅ | "Installed and tested" step. Milestone step on the confirmed booking (`category-milestones`, tests): the provider records it with a note; a progress record, no money moves. |
| SP51 | Dismantle & close | ✅ | "Dismantled" step + generic completion. Milestone step on the confirmed booking (`category-milestones`, tests): the provider records it with a note; a progress record, no money moves. |

### Category 7: Transport & setup

| # | Cycle | Status | Where / gap |
|---|---|---|---|
| SP52 | Setup service listing | ✅ | Generic service listing. |
| SP53 | Setup feasibility | ✅ | "Site feasibility checked" step (note required). Milestone step on the confirmed booking (`category-milestones`, tests): the provider records it with a note; a progress record, no money moves. |
| SP54 | Crew & setup schedule | ✅ | Calendar + "crew and setup schedule set" step. Milestone step on the confirmed booking (`category-milestones`, tests): the provider records it with a note; a progress record, no money moves. |
| SP55 | Assembly & dismantling | ✅ | "Assembled" and "Dismantled" steps. Milestone step on the confirmed booking (`category-milestones`, tests): the provider records it with a note; a progress record, no money moves. |
| SP56 | Handoff to delivery partner | ✅ | "Handed to the delivery partner" step + a real delivery leg for the booking (see SP21). |

### Category 8: Contracted delivery

| # | Cycle | Status | Where / gap |
|---|---|---|---|
| SP57 | Delivery profile & fleet | ✅ | `/dashboard/service-provider/delivery-trips` (`delivery-trips`, tests FLEET/MATCH/TRIP/REPLAN/SETTLE): fleet list with type, plate, model, payload and volume; specs required, never inferred; plates unique. |
| SP58 | Receive contract proposal | ✅ | Proposals arrive on `/dashboard/service-provider/delivery-contracts` with a notification; accept or decline. |
| SP59 | Activate or terminate contract | ✅ | Accept activates; either party ends an active contract with a reason. |
| SP60 | Receive linked shipment | ✅ | `delivery-management`, `listForProvider` (Dana, 7 tests). |
| SP61 | Match vehicle & quote | ✅ | `/dashboard/service-provider/delivery-trips` (`delivery-trips`, tests FLEET/MATCH/TRIP/REPLAN/SETTLE): vehicles matched by the cargo size the supplier gives and by free days; unknown cargo is flagged, never guessed; fee = contract fee per leg. |
| SP62 | Accept & reserve trip | ✅ | `/dashboard/service-provider/delivery-trips` (`delivery-trips`, tests FLEET/MATCH/TRIP/REPLAN/SETTLE): accept reserves a vehicle and pickup time (conflict: only free vehicles offered); decline with a reason via Dana's progress rule; driver assigned afterwards. |
| SP63 | Pickup verification | ✅ | Pickup status step. |
| SP64 | Transit & tracking | ✅ | Status steps. No GPS (as the PDF requires without a feed). |
| SP65 | Delivery confirmation | ✅ | Delivered status step. |
| SP66 | Rental return collection | ✅ | Return leg. |
| SP67 | Delivery exception & replan | ✅ | `/dashboard/service-provider/delivery-trips` (`delivery-trips`, tests FLEET/MATCH/TRIP/REPLAN/SETTLE): replan after an exception; a change of day waits for the customer (`/delivery-changes/:id`); rejection or "no alternative" is escalated to the admins. |
| SP68 | Delivery payment & settlement | ✅ | `/dashboard/service-provider/delivery-trips` (`delivery-trips`, tests FLEET/MATCH/TRIP/REPLAN/SETTLE): settlement statement; each leg once, unquoted/changed/payer-less legs held; admin records a mock settlement on `/dashboard/admin/delivery`. No money moves. Platform-wide default payer is still open. |
| SP69 | Delivery reports | ✅ | Delivery report on the provider's contracts page (`delivery-report`, tests): legs, statuses, exceptions, quoted fees; unquoted legs are not counted as 0. |

## Admin (AD01–AD51)

| # | Cycle | Status | Where / gap |
|---|---|---|---|
| AD01 | Admin login | ✅ | `login`, admin role guard. |
| AD02 | Admin dashboard | ✅ | `admin-home`. |
| AD03 | Customer account review | ✅ | `admin-manage-users`. |
| AD04 | Equipment company application | ✅ | `admin-manage-companies`. |
| AD05 | Service provider application | ✅ | `admin-manage-companies`, `admin-provider-categories`. |
| AD06 | Approve account | ✅ | `admin-manage-companies`. |
| AD07 | Reject or request correction | ✅ | Reject ✅ + "Request correction" for pending applications: the status stays pending and the applicant gets the reason by notification. |
| AD08 | Suspend account | ✅ | Companies can be suspended. |
| AD09 | Reinstate account | ✅ | Approving a suspended company reinstates it. |
| AD10 | Access & audit review | ✅ | Sign-ins (password, provider, unlock; success or refused for suspended/rejected accounts) are recorded on the `users` record (last 20, no IP or biometric data) by `AuthService`; admin page `/dashboard/admin/access` (`access-log`, tests AD10-1..2). It is a MockAPI record, not a tamper-proof security log. |
| AD11 | Equipment listing review | ✅ | `admin-manage-products`. |
| AD12 | Equipment listing restriction | ✅ | Product suspend in `admin-manage-products`. |
| AD13 | Service listing review | ✅ | `admin-manage-services-venues`. |
| AD14 | Venue listing review | ✅ | `admin-manage-services-venues`. |
| AD15 | Gallery & media moderation | ✅ | `hiddenGallery` (tests). |
| AD16 | Equipment category management | ✅ | `admin-manage-categories`. |
| AD17 | Service category management | ✅ | `admin-provider-categories`. |
| AD18 | Platform content management | 🟡 | ADM-08. FAQ half: managed at `/dashboard/admin/ai-knowledge` (AD51, blocked by the `faq` collection). Static page text: `admin-content` has no store because its storage is still an open decision (BUSINESS-RULES decision 18); the page says so and links to the FAQ page. Not built as a new store (that would be a new feature). Was ✅ before the 2026-12-09 audit, which was misleading. |
| AD19 | Reviews & ratings moderation | ✅ | `admin-review-moderation`, review aggregate (tests). |
| AD20 | Sale order monitoring | ✅ | `admin-manage-orders-rentals`. |
| AD21 | Rental monitoring | ✅ | `admin-manage-orders-rentals`, `admin-operations`. |
| AD22 | Inventory discrepancy review | ✅ | `admin-inventory-review`, linked in the admin sidebar (test `navigation`). |
| AD23 | Venue booking monitoring | ✅ | `admin-manage-bookings`. |
| AD24 | Service booking monitoring | ✅ | `admin-manage-bookings`. |
| AD25 | Master order reconciliation | ✅ | `admin-master-orders`, `master-order-reconcile` (tests). |
| AD26 | RFQ & quotation oversight | ✅ | `/dashboard/admin/rfqs` (read-only): invited, responded, versions, open revisions, accepted total. |
| AD27 | Cancellation & dispute review | ⛔ | `admin-disputes` built. Needs the `disputes` collection (§1); checked 404 on 2026-12-09. |
| AD28 | Rental return & deposit review | ✅ | `/dashboard/admin/money-review` (`money-oversight`, test AD28-1): deposits held/deducted/refunded; deductions without inspection, damage without a damaged condition and deposits held after return are flagged. Read only. |
| AD29 | Delivery provider eligibility | ✅ | Approval + Delivery category (`admin-provider-categories`). |
| AD30 | Contract monitoring | ✅ | `/dashboard/admin/delivery`: every contract with status, fee, payer, end reason; stale proposals and unused active contracts flagged. |
| AD31 | Shipment assignment monitoring | ✅ | Shipments table with source, leg, supplier, provider, status. |
| AD32 | Pickup & handoff monitoring | ✅ | Shipment status (assigned, picked up) per leg in the oversight table. |
| AD33 | Transit & delivery tracking | ✅ | Status steps per shipment; no GPS (no feed). |
| AD34 | Rental return logistics | ✅ | Return legs listed and counted in the delivery report. |
| AD35 | Delivery exception resolution | ✅ | Open exceptions listed oldest first; admin closes one with a resolution note, the original report is kept. |
| AD36 | Delivery contract closure review | ✅ | Ended contracts with who ended them and why. |
| AD37 | Mock payment monitoring | ✅ | `admin-master-orders`, `admin-transactions.service`. Paid bookings count with the amount paid; legacy standalone checkouts are shown as such (tests `master-order-reconcile`, `direct-rental-master-order`). |
| AD38 | Allocation reconciliation | ✅ | `master-order-reconcile` (tests): booking allocations are added to the master totals once; rental date changes after checkout are taken into account. |
| AD39 | Refund oversight | ✅ | `/dashboard/admin/money-review` (test AD39-1): all mock refunds; excess, duplicate, refunds on live transactions, cancelled-without-refund and non-mock payments are flagged. Read only; dispute refunds need the disputes collection. |
| AD40 | Platform sales & rental reports | ✅ | `admin-reports-analytics`. |
| AD41 | Service & delivery reports | ✅ | Service bookings in reports + platform delivery report on `/dashboard/admin/delivery`. |
| AD42 | User & company analytics | ✅ | `admin-reports-analytics`. |
| AD43 | Operational quality report | ✅ | `supplier-quality` in Admin › Companies. |
| AD44 | Report export | ✅ | File export in `admin-reports-analytics`. |
| AD45 | Support case triage | ✅ | `admin-contact-inbox`: suggested topic and urgency from keywords in English and Arabic (`support-triage`, tests), topic filter, urgent first. Suggestion only. |
| AD46 | AI request audit | ⛔ | `admin-ai-audit` + `ai-audit.service` (safe fields only, tests). Shared storage needs the `aiAudit` collection (§2); checked 404 on 2026-12-09. The browser copy is not a secure central audit. |
| AD47 | AI output quality review | ✅ | `admin-ai-review`. |
| AD48 | AI access violation review | ✅ | AI audit page filters denied calls (access violations) and failed calls, with counts. |
| AD49 | AI availability & fallback | ✅ | `admin-ai-status`. |
| AD50 | AI risk & contingency overview | ✅ | `/dashboard/admin/risks` (`platform-risk`, tests RISK-1..4): late deliveries, overdue returns, unconfirmed requests close to their date, open delivery exceptions, shipments waiting for a driver, failed mock payments; missing dates listed as "needs verification". Each has a proposed manual action. Optional assistant summary with no tools. Nothing is cancelled, paid or changed. |
| AD51 | AI knowledge & policy review | ⛔ | Decision 18 (Tariq): bilingual FAQ with draft/publish/archive, versions and history (`faq-knowledge`, `FaqService`, tests D18-1..3); public page and assistant read published entries only and reload after changes. Saving needs the `faq` collection (§7; checked 404). |

---

## Suggested next work

1. Walk through the new pages with test accounts for each role: supplier RFQ, delivery contracts, service delivery, admin delivery, admin risks, category steps, order cancel.
2. Team decisions:
   - who pays the delivery fee
   - decisions 7 and 10
   - FAQ storage (ADM-08)
3. External activation in [EXTERNAL-ACTIVATION.md](EXTERNAL-ACTIVATION.md).
