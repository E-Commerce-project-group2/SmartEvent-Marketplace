# API Contracts

The 14 MockAPI resources, the data conventions they share, the shared services and the documented stubs. Business logic is in [BUSINESS-RULES.md](BUSINESS-RULES.md).

## Data conventions

"Source" says where each rule comes from. **Proposed** rules are suggestions that the team confirms in Phase 0.

| Agreement | Source |
|---|---|
| One MockAPI project per member, so seven base URLs. All URLs live in one config file (`api.config.ts`). Nobody hard-codes a URL | Proposed |
| MockAPI creates `id` as text. A reference field ends in `Id` and stores that text (`companyId`, `productId`) | Proposed |
| Dates are `YYYY-MM-DD`; moments are ISO 8601 UTC; money is a number in JOD; status values are lowercase words defined once by the owner | Proposed |
| Passwords never go to MockAPI. A full card number or CVV is never stored, even for the mock payment | Proposed |
| Records that must stay stable keep a snapshot (product name, price, address) so editing a product never rewrites an old order | Proposed |
| Use a status field (`archived`, `hidden`, `suspended`) instead of deleting records that other records point to | Proposed |
| Photos are stored as URLs (an external image host or fixed demo images). Decided in `IMG-01` | Proposed |

## MockAPI resource ownership

Exactly 14 resources, two per member. An owner creates their resources and sample data in Phase 1. Nobody else changes a resource's fields without approval (rule 9).

| Resource | Owner | Holds | Phase 1 task |
|---|---|---|---|
| `users` | Tareq | Profile, role (`customer`, `company`, `service_provider`, `admin`), status, `firebaseUid`, addresses, preferences. No biometric data | `AUTH-02` |
| `companies` | Tareq | Business profile of a company or service provider, business types, approval status, gallery, portfolio, rating copy | `COMP-01` |
| `products` | Abdallah | Offer type, prices, rental terms, stock for sale and for rent, images, specifications | `PROD-01` |
| `categories` | Abdallah | Product and service categories | `CAT-01` |
| `orders` | Yaqeen | Purchases per company, item snapshots, status history, embedded mock payment | `ORD-01` |
| `rentals` | Yaqeen | One rented product per record, period, price breakdown, deposit, delivery, return, embedded mock payment | `RENT-01` |
| `services` | Dana | Services, venues and catering with packages, menus, availability | `SERV-01` |
| `bookings` | Dana | Venue, catering and service booking requests, status history | `BOOK-01` |
| `events` | Marwa | Event facts, requirements, budget, schedule, tasks, team | `EVT-01` |
| `comments` | Marwa | Comments, replies and reactions (likes) on products and services | `CMT-01` |
| `carts` | Nada | Cart lines (buy and rent), wishlist | `CART-01` |
| `reviews` | Nada | Ratings, written reviews and company replies | `REV-01` |
| `notifications` | Sara | Alerts per user or role | `NTF-01` |
| `contactMessages` | Sara | Messages sent from Nada's Contact Us page, read in Sara's admin inbox | `CNT-01` |

**Published owner contracts:** a resource owner publishes the exact fields of their resources in their own document. The first one is [MOCKAPI-USERS-COMPANIES.md](MOCKAPI-USERS-COMPANIES.md) (`users` and `companies`, Tareq). Where an owner's published contract differs from this overview, the owner's contract applies until the team decides otherwise.

**Approved (team decision):** these are the 14 resources. `comments` and `reviews` are separate resources, and `contactMessages` is an independent resource. There is **no standalone `payments` resource**. Quotations and the request for quotation (RFQ) are postponed to the future phase, pending the instructor's confirmation, so there is no `quotations` resource. No raw fingerprints, facial images, biometric templates or sensitive enrolment data are stored in any resource.

**Proposed storage for the features that have no resource of their own** (suggestions until the team approves them, see [open decisions](BUSINESS-RULES.md#still-open); owners finalise the exact shapes in their Phase 1 tasks):

- **Payments** are embedded in `orders` and `rentals` (open decision 2).
- **Wishlist** is a list inside the `carts` record (open decision 3).
- **Addresses** live in `users`.
- **Inventory** is part of `products`. **Availability** is computed from `rentals` and `bookings`, never stored (open decisions 24 and 28).

## Relationships between resources

MockAPI has no joins. A record points to another by storing its `id` (always text) in a field. The field names below are **proposals** (open decision 20); each owner finalises them in their Phase 1 task, and a published owner contract such as [MOCKAPI-USERS-COMPANIES.md](MOCKAPI-USERS-COMPANIES.md) always wins over this table.

| Resource | Stores the id of |
|---|---|
| `users` | `companyId` → companies (company and service provider accounts only) |
| `companies` | `ownerUserId` → users |
| `products` | `companyId` → companies; `categoryId` → categories |
| `services` | `companyId` → companies; `categoryId` → categories |
| `carts` | `userId` → users; `items[].productId` → products; `items[].eventId` → events (optional); `wishlist[].refId` → products or services, chosen by `wishlist[].type` |
| `orders` | `customerId` → users; `companyId` → companies; `items[].productId` → products; `eventId` → events (optional) |
| `rentals` | `customerId` → users; `companyId` → companies; `productId` → products; `eventId` → events (optional) |
| `bookings` | `customerId` → users; `companyId` → companies; `serviceId` → services; `eventId` → events (optional) |
| `events` | `ownerId` → users; `venue.bookingId` → bookings (optional); `requirements[].linked.refId` → rentals, orders or bookings, chosen by `linked.type`; `team[].userId` and `tasks[].assigneeUserId` → users |
| `comments` | `userId` → users; `targetId` → products or services, chosen by `targetType`; `parentId` → comments (a reply points to its comment) |
| `reviews` | `userId` → users; `companyId` → companies; `targetId` → products, services or companies, chosen by `targetType`; `sourceRef.refId` → the rental, order or booking that proves the purchase, chosen by `sourceRef.type` |
| `notifications` | `recipientUserId` → users (empty when the alert is for all admins); `relatedRef.refId` → the record the alert is about, chosen by `relatedRef.type` |
| `contactMessages` | `userId` → users (empty for visitors); `handledByUserId` → users (the admin) |

One-way links: orders, rentals, bookings and cart lines carry `eventId`; an event does not list them. Orders and rentals created by one checkout share a `checkoutId`. Records that must stay stable (orders, rentals, bookings) keep a snapshot of names, prices and the delivery address.

## Proposed status values

These lists are **proposals** (open decision 21). The owner of each resource confirms them in the Phase 1 task. Company approval statuses are fixed by `COMP-02` (pending, approved, rejected, suspended). Account statuses are fixed by `AUTH-02`.

| Resource | Status values |
|---|---|
| `orders` | placed, confirmed, shipped, delivered, completed, cancelled |
| `rentals` | pending, approved, rejected, delivered, returned, completed, cancelled, overdue |
| `bookings` | pending, confirmed, rejected, completed, cancelled |
| `products` | draft, pending, published, suspended, archived |
| `services` | draft, published, suspended, archived |
| `events` | planning, confirmed, completed, cancelled |
| `reviews` | published, hidden |
| `comments` | published, hidden |

## Shared services and their owners

Each service is published **first**, even as a stub, in a small pull request. Everybody else only calls it. Until a service exists, code against its signature below and leave a `// TODO`. Do not write your own copy.

| Service | Owner | Task | What others use it for |
|---|---|---|---|
| `ApiService`, `api.config.ts` | Starter owner | `SET-03`, `SET-04` | Every request to MockAPI |
| Shared interfaces, validators, components | Starter owner | `SET-05`, `SET-08`, `SET-09` | Types, form validation, UI parts |
| `AuthService`, guards, `UserService` (including status updates) | Tareq | `AUTH-01`, `AUTH-02`, `AUTH-06` | Current user and role (customer, company, service provider, admin), route protection, Sara's Manage Users page |
| `CompanyService` (including approve, reject, suspend and the approved-company helper) | Tareq | `COMP-01`, `COMP-02` | Company data, hiding non-approved companies, Sara's Manage Companies page |
| `ProductService`, `CategoryService` (including create, update, deactivate), `StockService` | Abdallah | `PROD-01`, `CAT-01`, `INV-02` | Catalog data, stock changes, Sara's Manage Categories page |
| `SearchService` | Abdallah (companies by Tareq, services by Dana) | `PROD-02`, `SRCH-03`, `SRCH-02` | Advanced search and item pickers |
| `PricingService` | Yaqeen | `RENT-02` | Rental days, rental cost, order totals |
| `AvailabilityService` (equipment) | Yaqeen | `RENT-03` | Product page, cart, AI later |
| `OrderService`, `RentalService`, payment model | Yaqeen | `ORD-01`, `RENT-01`, `PAY-01` | Orders, rentals, mock payment records |
| `ServiceCatalogService`, `BookingService` | Dana | `SERV-01`, `BOOK-01` | Services, venues, catering, bookings |
| `BookingAvailabilityService` | Dana | `BOOK-02` | Booking forms, calendar |
| `EventService`, `CommentService` | Marwa | `EVT-01`, `CMT-01` | Events, requirements; comments, replies and reactions for Nada's comment threads |
| `CartService`, `WishlistService` | Nada | `CART-02`, `WISH-01` | Cart and wishlist from any page |
| `ReviewService` | Nada | `REV-01` | Ratings, written reviews, aggregation |
| `NotificationService` | Sara | `NTF-02` | Every alert in the app. Publish first |
| `ContactService`, `ReportService` and chart components | Sara | `CNT-01`, `DASH-04` | Nada's Contact Us form, Sara's admin inbox, dashboards, Yaqeen's Financial Reports, admin reports |

**Consume, never copy.** If a service you need does not exist yet, use the stub documented in [documented stubs](API-CONTRACTS.md#documented-stubs-cross-phase) and ask its owner. Do not write your own version.

Call examples (signatures to code against; owners may refine them in their first pull request):

```ts
await this.notify.notifyUser(userId, 'rental_request', 'New rental request', 'Lina asked for 10 chairs', '/dashboard/rentals/31');
await this.notify.notifyRole('admin', 'account_review', 'New company waiting', 'Amman Event Rentals', '/admin/companies');
const free = await this.availability.isAvailable(productId, startDate, endDate, quantity);
const cost = this.pricing.rentalCost({ quantity: 10, dailyPrice: 2, days: 3 });   // subtotal 60
```

## Documented stubs (cross-phase)

No task depends on a service or contract that appears in a later phase, with these exceptions. Each one is a **stub**: a documented placeholder that the earlier task uses until the later task replaces it. The data fields behind every stub already exist from Phase 1, so replacing a stub never changes a contract.

| Stub | Used by (phase) | Replaced by (phase) | What to do until then |
|---|---|---|---|
| Reviews block on detail pages | `PROD-04`, `SERV-03`, `VEN-02`, `CATR-02`, `COMP-05`, `HOME-01` (2) | `REV-02`, `REV-03` (5) | Leave an empty Reviews slot. Show the `rating` copy from sample data. `ReviewService` reads from `REV-01` (1) may be used |
| Wishlist toggle on cards and details | `PROD-03`, `PROD-04`, `SERV-03` (2) | `WISH-01` (3) | Leave a hidden slot. Do not build a second wishlist |
| Notification calls | `AUTH-05` (1), `RENT-10`, `ORD-03`, `BOOK-03`, `BOOK-05` (3) | `NTF-05` (3), then `ORD-09`, `BOOK-08`, `ACC-06`, `NTF-06`, `NTF-07` (4 to 5) | Call `NotificationService` (stub from `NTF-02`) with plain text and a link. Swap in the catalogue templates later |
| Event link (`eventId`) | `ORD-03`, `RENT-06`, `BOOK-03`, `VEN-03`, `CATR-03`, `CART-02` (1 to 3) | `EVT-05` (3), `ORD-08`, `BOOK-07`, `CART-06` (4) | The field exists in the models and stays empty. No event UI yet |
| Biometric buttons on Login | `AUTH-04` (1) | `BIO-02`, `BIO-03` (1) | Hide the buttons until a biometric task is merged. Email and password work without them |
| Rating write-back | Sample data in Phase 1 | `REV-03` (5) | Rating fields on products, services and companies hold sample values. Only `REV-03` writes them, through the owner's service |
| AI section and AI Hub (page 63) | `HOME-01` (2), `SET-06` (0) | Future AI phase | Static placeholder text and an empty route. No AI call anywhere |
