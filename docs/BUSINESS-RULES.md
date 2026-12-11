# Business Rules and Decisions

What the platform must do, what MockAPI cannot guarantee, and what the team has decided or still has to decide. Task details are in [TASKS.md](../TASKS.md).

## Business and account rules

"Source" says where each rule comes from. **Proposed** rules are suggestions that the team confirms in Phase 0.

| Agreement | Source |
|---|---|
| Mock payment only; validation on every input (dates, email, quantity and the rest) | Brief |
| Rental cost = quantity x price x days; the same stock must not be booked twice on overlapping dates (see the limits below) | Brief |
| Company and service provider registrations must be approved by the admin before the account is active | Brief |
| Four account roles, as in the brief: `customer`, `company`, `service_provider`, `admin`. Guest is an unauthenticated visitor, not an account role | Brief |
| A company and a service provider each have a business profile in `companies` and select their business types (equipment, venue, catering, services). The dashboard shows the pages of their role | Brief |
| Face ID and Fingerprint ID stay with Tareq, subject to technical feasibility (`BIO-01`). Raw fingerprints, facial images, biometric templates and sensitive enrolment data are **never** stored in MockAPI | Team decision |
| Checkout writes the mock payment first, then orders and rentals with a shared `checkoutId`, then clears the cart (the payment is embedded, see open decision 25) | Proposed |
| Pending rental requests count as reserved stock. Days = end date minus start date. Confirm in `RENT-03` | Proposed |
| Only approved companies appear in public lists and search | Proposed |

## Known limitations of MockAPI (educational validation only)

MockAPI is a simple data store. It has no server code, no transactions and no access control. Everything below is therefore **client-side, educational validation**, not real protection. Each owner records the limits of their feature in this section, and the README (`REL-02`) links here for the demo.

| Area | What MockAPI cannot guarantee | What we do instead | Tasks |
|---|---|---|---|
| Inventory updates | Atomic stock changes. Two requests can read the same stock and both write | Read right before writing, show a clear error, keep sale and rental stock separate | `INV-02`, `ORD-03` |
| Rental availability | Preventing two simultaneous requests for the same dates | Count pending requests as reserved, re-check at checkout and again when the company accepts | `RENT-03`, `RENT-10` |
| Venue, service and catering bookings | Preventing simultaneous conflicting bookings | Overlap check before saving and again at confirmation | `BOOK-02`, `BOOK-05` |
| Authorization | Server-side checks. Anyone who knows a MockAPI URL can read or change data | Route guards only hide pages for a better experience. Never store secrets, real personal data or card data | `AUTH-06`, `INT-01` |
| Biometrics | Safe storage of biometric data | No raw fingerprints, facial images, templates or sensitive enrolment data in MockAPI | `BIO-01` to `BIO-03` |
| Copied values (ratings, snapshots) | Staying in sync automatically | Recalculate from the source after each change | `REV-03` |

## Decisions and open questions

### Decided

| Decision | Where it is applied |
|---|---|
| Manage Users (52), Manage Companies and company approval UI (53), and Admin Manage Categories (56) belong to Sara. (About Us moved to Nada, see the next row.) Financial Reports (49) belongs to Yaqeen. Resource owners keep their models, services and API operations | CONTRIBUTING, ARCHITECTURE, API-CONTRACTS; `ACC-01`, `COMP-03`, `CAT-02`, `DASH-03` |
| Member-specific pages and components live in `members/<name>/`. Shared services, interfaces, components and configuration stay centralized. Root paths are provisional | ARCHITECTURE |
| Four account roles as in the brief (Customer, Company, Service provider, Admin). Guest is an unauthenticated visitor. Companies and service providers have a business profile and wait for admin approval. This replaces the earlier three-role decision | README, BUSINESS-RULES, API-CONTRACTS; `AUTH-02`, `AUTH-05`, `AUTH-06`, `COMP-01`, `DASH-01` |
| One primary branch per member (`feature/<name>`). Task IDs in commits and pull requests. Task branches only by coordination | CONTRIBUTING |
| Face ID and Fingerprint ID stay with Tareq, subject to feasibility. No raw fingerprints, facial images, templates or sensitive enrolment data in MockAPI | BUSINESS-RULES; `BIO-01` to `BIO-04` |
| MockAPI cannot guarantee atomic stock updates, server-side authorization or prevention of simultaneous conflicting bookings. We use educational client-side validation and document the limits | BUSINESS-RULES; `INV-02`, `RENT-03`, `BOOK-02`, `AUTH-06`, `REL-02` |
| AI implementation and the final visual identity are postponed. All 59 pages and exactly 14 resources are kept | Future phase; [page coverage](ARCHITECTURE.md#page-coverage); API-CONTRACTS |
| The 14 resources are the ones in [MockAPI resource ownership](API-CONTRACTS.md#mockapi-resource-ownership). `comments` and `reviews` are separate resources, and `contactMessages` is independent. There is no standalone `payments` resource. Resource owners and page assignments stay as approved | API-CONTRACTS; `CMT-01`, `REV-01`, `CNT-01` |
| Quotations and the request for quotation (RFQ) feature are postponed to the future phase, pending the instructor's confirmation. There is no `quotations` resource and suggested page 66 is not built. The former quotation tasks keep their IDs and owners in the Future phase | TASKS.md Future phase; API-CONTRACTS; [page coverage](ARCHITECTURE.md#page-coverage) |
| Source of truth: the official brief for mandatory requirements, TASKS.md and the documents linked from it for team assignments and resource ownership | README |
| **Page ownership is approved** for all 59 pages (CONTRIBUTING). The repository is named `SmartEvent-Marketplace` | README, CONTRIBUTING; [page coverage](ARCHITECTURE.md#page-coverage); `SET-01` |
| Nada owns all public informational pages (About Us, Contact Us with FAQ) and all Home Page sections. Sara keeps `ContactService`, the `contactMessages` resource, the admin contact inbox, admin content management, administration, dashboards and notifications | CONTRIBUTING, ARCHITECTURE, API-CONTRACTS; `HOME-02`, `CNT-02`, `CNT-01`, `CNT-03`, `ADM-08` |
| **Approved by Tariq on 2026-12-09** (recorded as Tariq's approval only; not a team or instructor approval). **Decision 7, early return:** the supplier's early-return policy (`no_refund` default, or `prorated`) is shown before checkout and saved on the rental (`pricing.terms`); the refund is deterministic: paid rental subtotal minus the price of the days used, delivery fees and deposit excluded; inspection, deposit refund, inventory release, notifications and admin money oversight work as for any return | `core/integration/rental-lifecycle.ts`, `rental.service.ts`; O32, ED04 |
| **Approved by Tariq on 2026-12-09. Decision 10, service payment:** Request → provider acceptance (slot held for the customer; no expiry was decided, so none is applied) → delivery quote when the provider sends materials → customer accepts the terms and the exact total → mock payment → confirmed booking → execution (blocked until paid for bookings created after the decision) → completion → review. The payment links to the checkoutId and is added to the master order as an allocation | `core/integration/service-payment.ts`, `booking.service.ts`, My Bookings; SP14 |
| **Approved by Tariq on 2026-12-09. Decision 18, FAQ:** administrator-managed Arabic/English FAQ in the team's MockAPI `faq` collection (`environment.faqUrl`), draft → published → archived, a version number, version history and timestamps. The public FAQ and the assistant's knowledge read published entries only and reload after every saved change. The administrator check is client-side (MockAPI has no server-side authorization). Until the collection exists the public page keeps its built-in questions | `core/integration/faq-knowledge.ts`, `faq.service.ts`; AD51 |
| **Approved by Tariq on 2026-12-09. Decision 28, availability:** one shared rule (`heldAvailableQuantity`) counts stock, reservations and pending holds, availability periods and blocked periods, and a configurable per-product preparation buffer (`availability.bufferDays`, 0–30) before and after each rental, covering outbound delivery, rental, return, inspection and preparation | `core/integration/equipment-calendar.ts`; every availability check; ED04 |
| **Approved by Tariq on 2026-12-09. Decision 29, mixed packages:** one checkout may combine purchases, rentals and services from several suppliers under one checkoutId and one master order with linked child records; a change of price, stock or address stops payment until the customer reviews checkout again. Equipment packages can be customized before booking. A stored package that itself combines equipment and services is not built | `cart-checkout.service.ts`, `package-customize.ts`; C14 |
| **Approved by Tariq on 2026-12-09. Delivery fee payer:** the customer pays by default; a contract may make it supplier-paid; a confirmed fee of 0 is free delivery; the carrier's cost is kept apart from the customer charge; outbound and return legs are quoted independently; a pending fee is unknown, never 0 | `core/integration/delivery-cycle.ts` |
| **Confirmed by Abdallah on 2026-12-10. Delivery failure/cancellation does not propagate automatically:** a failed or cancelled delivery leg never changes the status of its order, rental or booking, and ending a delivery contract never touches a shipment already in flight under it. The customer and supplier see the failed leg itself and can request a new one; this was the existing, unchanged behavior, now recorded as the approved rule rather than an undocumented gap | `core/integration/delivery-cycle.ts`, `core/integration/delivery-report.ts`, `members/dana/delivery/delivery-rules.ts` |
| **Approved by Tariq on 2026-12-09, changed by Tariq on 2026-12-11. REV-10 supplier quality score:** reviews 35 %, successful transactions 20 %, on-time completion 15 %, low supplier-attributable cancellation 10 %, equipment condition at hand-over 10 %, pricing transparency (no damage charge without a recorded worse condition) 10 %. At least 5 completed transactions and evidence for every metric, otherwise "Insufficient data" (no invented metrics, no redistributed weights). Only exception: equipment condition is left out for a supplier that never hands over rental equipment. Disputes are not part of the platform. Grades: Excellent 90–100, Good 75–<90, Fair 60–<75, Needs improvement <60. Shown in admin company management, company and provider profiles and the AI product comparison | `core/integration/supplier-quality.ts`; O44 |
| **Approved by Tariq on 2026-12-09. Exchange rates:** display conversions read `https://open.er-api.com/v6/latest/JOD` (ExchangeRate-API, attribution shown), cached 6 hours, unused when older than 48 hours. JOD stays the charged amount | `core/i18n/currency.ts`; C46 |
| Owner approvals for the files changed in the final DFD gap closure (Yaqeen, Abdallah, Dana, Nada, Marwa, Sara) were **relayed by Tariq** on 2026-12-09; they are recorded as relayed, not as written approvals from each owner | `docs/INTEGRATION-CHECKPOINT.md` |

### Still open

Page ownership is no longer open. The decisions below are technical and stay open for later review; until the team answers, tasks use the proposed default shown. **A proposed default is not an approved decision and is not implemented until the team approves it.** Items 19 to 32 come from the consistency review of the brief and TASKS.md.

| # | Question | Proposed default | Affects |
|---|---|---|---|
| 1 | Who is the Starter owner, and do they accept the Phase 0 list? | Name recorded here once confirmed | `SET-01` to `SET-12` |
| 2 | **Decided:** there is no standalone payments resource. **Open:** where exactly is the mock payment stored? | Embedded in `orders` and `rentals` | `ORD-01`, `RENT-01`, `PAY-01` |
| 3 | Where does the wishlist live? | A list inside the `carts` record | `CART-01`, `WISH-01` |
| 4 | Quotations and RFQ are postponed to the future phase. Does the instructor confirm this? | Postponed until confirmed: no `quotations` resource, no quotation tasks, no page 66 | Future phase |
| 5 | Which Face ID and Fingerprint ID approach is feasible, and what (if anything) may be stored? | Decided by the `BIO-01` study | `BIO-01` to `BIO-04`, `INT-02` |
| 6 | Which business types can a company or service provider select, and do they limit what it can add? | The four in the live `companies` resource (equipment, venue, catering, services); they describe the business and do not limit what it can add | `COMP-01`, `AUTH-05`, `DASH-01` |
| 7 | **Approved by Tariq (see Decided).** Early-return rule | Supplier policy accepted at checkout; default no refund | `RENT-02`, `RENT-11` |
| 8 | Do pending rental requests reserve stock? | Yes | `RENT-03` |
| 9 | Are sale and rental stock one pool or two? | Two pools | `PROD-01`, `INV-02` |
| 10 | **Approved by Tariq (see Decided).** Are service bookings paid with the mock payment? | Yes, after provider acceptance | `BOOK-03`, `VEN-03`, `CATR-03` |
| 11 | One checkout or two? The brief lists Rental Checkout (12) and Checkout (31) | One checkout component, two entry points | `ORD-03`, `RENT-06` |
| 12 | Must the admin approve each product or service before it goes public? | No; published at once, admin can suspend | `PROD-06`, `SERV-04`, `ADM-02` |
| 13 | Where are photos stored, given MockAPI stores text only? | External image URLs or fixed demo images | `IMG-01` |
| 14 | MockAPI plan limits (resources, records) and exact query syntax | Check before creating resources | Phase 1 |
| 15 | Branch layout: the plan assumes `main` plus `dev` and pull requests into `dev`. Who merges `dev` into `main`? | Decide in `SET-01` | CONTRIBUTING |
| 16 | Report formats: charts, tables, file export? | Tiles, one chart, a table | `DASH-02` to `DASH-04`, `ADM-07` |
| 17 | Which AI provider, and how is its key kept safe? | Decided when the AI phase starts | Future phase |
| 18 | **FAQ approved by Tariq (see Decided):** MockAPI `faq` collection. Static page text stays open | FAQ: `faq` collection (to be created by the team) | `CNT-02`, `ADM-08` |
| 19 | Where does company approval live, and which `users.status` values exist? Tareq's live contract keeps both a user status and a company status | As in the published contract [MOCKAPI-USERS-COMPANIES.md](MOCKAPI-USERS-COMPANIES.md): `users.status` is pending, active or suspended; `companies.status` is pending, approved, rejected or suspended; approving a company activates its owner | `AUTH-02`, `AUTH-03`, `AUTH-05`, `AUTH-06`, `COMP-01` to `COMP-03` |
| 20 | Names of reference fields: `customerId` or `userId` for the buyer, `ownerId`, `ownerUserId`, `recipientUserId` | Publish one field-name table. Start from the [relationships table](API-CONTRACTS.md#relationships-between-resources): `customerId` on orders, rentals and bookings, `userId` on carts and reviews | Every Phase 1 owner |
| 21 | Status values per resource (orders, rentals, bookings). The starter has one shared status type | One list per resource, owned by the resource owner. A rental has approved and rejected states because companies accept or reject requests (brief) | `ORD-01`, `ORD-02`, `RENT-01`, `BOOK-01`, `QUO-02` |
| 22 | Shared types: is `Money` a plain number in JOD or an object with a currency, and what does `BaseEntity` require? | `Money` is a number in JOD; `BaseEntity` is `{ id }` with `createdAt` optional | `SET-05` |
| 23 | How long does a pending rental request hold stock, and is the end date occupied? | **Revised by Tariq on 2026-12-09:** a pending request reserves its units for 2 days after it was sent (`PENDING_HOLD_DAYS`), and never past its start day. After that the units are free for other customers; the request is not changed or deleted, and the supplier can still accept it while enough units are free (approval re-checks), but not on or after its start day. Accepted, delivered and overdue rentals never expire. A request without a send time holds until its start day. (Before: held until accepted, rejected or cancelled, with no automatic release.) The end date is not occupied, so back-to-back rentals are allowed | `RENT-02`, `RENT-03`, `RENT-10`, `CART-04` |
| 24 | When does sale stock change, and is "sold" stored or calculated? | A stored counter changes when the company confirms the order; sold is calculated from orders | `INV-01`, `INV-02`, `ORD-03`, `ORD-07` |
| 25 | The payment is embedded in orders and rentals, but `ORD-03` says "write the payment first". Which page saves the records: Checkout (31) or Payment (32)? | Checkout shows the summary; Payment (32) runs the mock payment and saves the orders and rentals, each with an embedded payment block and the shared `checkoutId` | `ORD-03`, `PAY-01`, `PAY-02`, `RENT-06` |
| 26 | Route paths: the starter code and the notification link examples use different paths | One route table owned by the Starter owner; links between members' pages use it | `SET-06`, `NTF-05`, every cross-page link |
| 27 | Folder layout: `members/<name>/` (documented) or `features/<area>/` (starter code, with several modules that mix owners) | Decide one layout. Whichever is chosen, every file and every module has one owner | `SET-02`, `DOC-01` |
| 28 | **Approved by Tariq (see Decided).** Equipment availability periods and buffers | `availability` block on `products`, incl. `bufferDays` | `PROD-01`, `RENT-03`, `CAL-01` |
| 29 | **Approved by Tariq (see Decided)** for mixed checkouts. A stored combined equipment+service package entity is still not built | Mixed cart under one checkoutId | `SERV-01`, `HOME-01`, `COMP-05` |
| 30 | Which pages allow comments, replies and reactions? The brief requires them on Product Details; `REV-02` covers more pages than `REV-04` | Comments on products (and services); ratings and reviews on all listed pages | `REV-02`, `REV-04`, `REV-05`, `CMT-01` |
| 31 | AI is postponed, but the brief presents AI as part of the platform. Is this confirmed with the instructor, and is the starter's `/ai` route, menu link and dev proxy removed until the AI phase? | Confirm with the instructor; remove the live AI scaffold from the starter until the AI phase | Future phase, `SET-06`, `SET-07` |
| 32 | Starter code that differs from decided items: the email-based admin list, the External API and IndexedDB layer, the shared status and model files. Who aligns it, and when? | The owners of those files, after the team approves; nobody edits another member's files | `SET-02` to `SET-06`, `AUTH-02`, `AUTH-03` |

## Postponed AI features

**Status: postponed. Not assigned to anyone.** The AI features are documented here so they are not forgotten and so earlier phases leave room for them. Do not start them, and do not create tasks for them, until the team approves.

**What earlier phases already prepare:** one `ApiService` for catalog reads, pure `PricingService` and `AvailabilityService` functions, an "AI Hub" route placeholder (page 63), and an "AI section" placeholder on the home page (`HOME-01`).

**What the brief requires of AI when it is built:**
- An AI recommendation should end with a practical action: open a product, add to the cart or requirements list, or send a booking request.
- Suggestions must link to products and services that actually exist on the platform.
- AI-written product details, condition ratings and packages are suggestions that the company reviews and confirms before publishing.
- The choice of provider, where its key is kept and how photos are stored are open questions ([open decisions](BUSINESS-RULES.md#still-open)).

Some features in the brief's AI section are ordinary features and are already scheduled in the phases above. The table says which.

| ID | Feature | Kind | Reads or writes | Status |
|---|---|---|---|---|
| `AIF-01` | AI Event Designer | Language model (photo optional) | products, services, events | Postponed |
| `AIF-02` | AI Room Scanner | Vision | products, events | Postponed |
| `AIF-03` | AI Equipment Recommendation | Language model | products, rentals | Postponed |
| `AIF-04` | AI Smart Offer Comparison | Calculation plus text | products, companies, reviews | The plain comparison page is `PROD-05` |
| `AIF-05` | AI Budget Planner | Language model | events, products | Manual budget is `EVT-08` |
| `AIF-06` | AI Shopping Assistant | Language model | products, services, carts, events | Postponed |
| `AIF-07` | AI Rental Advisor | Calculation | products | Uses `PricingService` |
| `AIF-08` | AI Availability Assistant | Calculation | products, rentals | Uses `AvailabilityService` (`RENT-03`) |
| `AIF-09` | AI Seller Assistant | Vision | products, categories | Postponed |
| `AIF-10` | AI Product Image Enhancer | Vision | products | Postponed |
| `AIF-11` | AI Equipment Condition Checker | Vision | products | Postponed |
| `AIF-12` | AI Package Builder | Language model | products, services | Postponed |
| `AIF-13` | AI Event Schedule Generator | Language model | events | Manual schedule is `EVT-09` |
| `AIF-14` | AI Customer Support | Language model | orders, rentals, bookings | Postponed |
| `AIF-15` | AI Visual Product Search | Vision | products | Postponed |
| `AIF-16` | AI Event Feasibility Analyzer | Language model | events, products, services | Postponed |
| `AIF-17` | AI Venue Layout Optimizer | Language model | services, events | Postponed |
| `AIF-18` | AI Contract & Quote Analyzer | Language model | bookings | Postponed |
| `AIF-19` | AI Dynamic Pricing Advisor | Calculation | rentals, orders, products | Postponed |
| `AIF-20` | AI Risk & Contingency Planner | Language model | events, bookings | Postponed |
| `AIF-21` | AI Sustainability Advisor | Language model | products | Postponed |
| `AIF-22` | RFQ & Vendor Bidding System | Ordinary feature | events, companies | Postponed, pending the instructor's confirmation (former tasks `QUO-02` to `QUO-06`, `COMP-08`, page 66) |
| `AIF-23` | Smart Inventory & Equipment Tracking | Ordinary feature | products | Basic inventory is `INV-01`. QR codes and unit tracking are postponed |
| `AIF-24` | Digital Contracts & Rental Deposits | Ordinary feature | rentals | Deposits are in `RENT-11`. Electronic signatures are postponed |
| `AIF-25` | Event Management Dashboard | Ordinary feature | events | Scheduled in Phase 4: `EVT-06`, `EVT-08` |
| `AIF-26` | Event Collaboration & Team Management | Ordinary feature | events, users | Scheduled in Phase 4: `EVT-10`, `EVT-11` |
| `AIF-27` | Multi-Event Management | Ordinary feature | events | Scheduled in Phase 4: `EVT-12` |
| `AIF-28` | Real-Time Notifications & Alerts | Ordinary feature | notifications | Scheduled in Phases 1 to 5: `NTF-02`, `NTF-03`, `NTF-07` |
| `AIF-29` | Supplier Performance & Quality Score | Calculation | reviews, rentals, bookings | Ratings are `REV-03`. The combined score is postponed |
| `AIF-30` | Post-Event Analytics & Performance Reports | Calculation | events, orders, rentals, bookings | Basic summary is `EVT-13`. Further analytics are postponed |
| `AIF-31` | Multi-Language & Multi-Currency Support | Ordinary feature | users, categories | Postponed |

The **final visual identity** (logo, colors, typography, illustrations) is also postponed. Until then, build with the neutral shell and shared components.
