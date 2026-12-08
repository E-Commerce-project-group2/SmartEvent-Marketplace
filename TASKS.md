# Team Tasks: SmartEvent-Marketplace (Smart Event Planning & E-Commerce)

Seven people, one repository. This plan splits the whole project into phases ordered by technical dependencies, so that **every person owns separate files** and everybody can see what comes next. Each phase contains tasks for different members working in parallel.
Rules for HOW to work are in section 3 (and in `AI_INSTRUCTIONS.md` once `SET-11` is done). This file says WHAT to work on.

**Task IDs** (like `PROD-04`) go in every commit message and pull request title: `[PROD-04] Product details page`. Each member works on one primary branch, `feature/<name>` (section 8). A task ID never changes, even if the task moves to another owner.
**Size:** S, M, L or XL. It shows complexity, never a deadline. This plan has no dates and no time estimates.
**Status:** when a task is finished and verified, strike it through and add "(done)" in the Task column. Nothing is marked done yet.

---

## 1. Project overview

An online marketplace for the events sector. Companies that own equipment (tables, chairs, sound, lighting, screens, stages, decoration) sell or rent it. Service providers offer venues, catering, planning, decoration, photography, technical setup and transport. Customers browse, compare, buy, rent and book, and gather everything for one event in a single workspace. An admin approves company accounts and monitors the platform.

| Item | Decision |
|---|---|
| Repository | `SmartEvent-Marketplace` (one repository for the whole team) |
| Frontend | Angular |
| Data storage and CRUD | MockAPI, 14 resources, two per member |
| Authentication | Firebase Authentication, **only** for login and registration |
| Account roles | Three: **Customer**, **Company**, **Admin**. Guest is an unauthenticated visitor, not an account role |
| Companies | Equipment owners and service providers use the same Company account, with selectable business activities |
| Scope | The 59 pages in the project brief, section 7, plus a few suggested support pages (Appendix A). Exactly 14 MockAPI resources |
| Payments | Mock payment only. No real gateway |
| AI features | **Postponed.** See "Future phase: AI integration". Not assigned |
| Visual identity | **Postponed.** Use the neutral shell from `SET-07`; no brand colors, logo or fonts yet |

---

## 2. Approved team responsibilities

These assignments are approved. Do not change or redistribute them.

| Member | Responsibility | MockAPI resources |
|---|---|---|
| Tareq | Authentication, Accounts, Companies & Biometrics | `users`, `companies` |
| Abdallah | Products, Categories & Inventory | `products`, `categories` |
| Yaqeen | Orders, Rentals & Payments | `orders`, `rentals` |
| Dana | Services, Venues, Catering & Bookings | `services`, `bookings` |
| Marwa | Event Management & Quotations | `events`, `quotations` |
| Nada | Home Page and public informational pages (About Us, Contact Us, FAQ), Cart, Wishlist, Reviews, Comments & Reactions | `carts`, `reviews` |
| Sara | Administration, Dashboards, Notifications, `ContactService`, admin contact inbox & admin content management | `notifications`, `contactMessages` |

The **Starter owner** is the team member who prepares the starter project (Phase 0). The name is not recorded in this file and the Phase 0 tasks are not assigned to anyone else without approval.

### Approved page ownership

**Status: approved.** Every page of the brief has exactly one owner. Page numbers are those of the brief (section 7); the full list with task IDs is Appendix A.

| Member | Pages |
|---|---|
| Tareq | 4, 5, 36, 37, 38, 39, 50 |
| Abdallah | 6, 7, 8, 10, 42, 44 |
| Yaqeen | 11 to 15, 31 to 35, 43, 48, 49 |
| Dana | 16 to 25, 45 to 47 |
| Marwa | 26 to 29 |
| Nada | 1, 2, 3, 9, 30, 40 |
| Sara | 41, 51 to 59 |

The owners of the resources behind a page keep their models, services and API operations. For example Nada's Contact Us (3) consumes `ContactService` from Sara, Sara's Manage Users (52) and Manage Companies (53) consume `UserService` and `CompanyService` from Tareq, Sara's Manage Categories (56) consumes `CategoryService` from Abdallah, and Yaqeen's Financial Reports (49) consumes `ReportService` from Sara. Nobody duplicates a service. Nada owns every public informational page and all Home Page sections and content (Home, About Us, Contact Us with FAQ). Nada's Contact Us page calls Sara's `ContactService` and never copies it. Suggested extra pages (numbers 60 and above, Appendix A) belong to the owner of the related feature. Shared layout ownership is unchanged: the Starter owner keeps the public layout and Sara keeps the company and admin layouts.

---

## 3. Mandatory ownership rules

> ### Read this before you touch any file
> 1. **Every member owns their assigned folders and features** (section 5).
> 2. **No member may modify, delete, rename or restructure another member's files** without explicit approval from the owner.
> 3. **Shared files and API contracts must not be changed without coordination.** Ask the owner first, in the pull request or in chat.
> 4. **AI coding tools (Claude Code, Codex and any other) follow exactly the same rules.** An AI tool working for you may only edit what you own. Tell it so at the start of every session.
> 5. **Every member works on their own primary feature branch**, `feature/<name>` (section 8). Extra task-specific branches only with team coordination.
> 6. **Changes go in through Pull Requests.** No direct pushes to `dev` or `main`.
> 7. **Do not duplicate shared services or interfaces.** If one exists, call it. If it is missing, ask its owner (section 6).
> 8. **Never overwrite another member's work.** Pull before you start, never force-push a shared branch.
> 9. **Do not change another member's MockAPI resource structure without approval.** Adding, renaming or removing a field is a change to a contract that others read.

---

## 4. Technical agreements

"Source" says where each rule comes from. **Proposed** rules are suggestions that the team confirms in Phase 0; they are not final until then.

| Agreement | Source |
|---|---|
| Angular app, MockAPI for data, Firebase Authentication only for login and registration. No other Firebase product | Brief |
| Mock payment only; validation on every input (dates, email, quantity and the rest) | Brief |
| Rental cost = quantity x price x days; the same stock must not be booked twice on overlapping dates (see the limits below) | Brief |
| Company registrations must be approved by the admin before the account is active | Brief |
| Three authenticated account roles: `customer`, `company`, `admin`. Guest is an unauthenticated visitor, not an account role | Team decision |
| Equipment owners and service providers share one Company account. A company selects its business activities (for example equipment, venue, catering, services) and the dashboard shows the matching pages | Team decision |
| Face ID and Fingerprint ID stay with Tareq, subject to technical feasibility (`BIO-01`). Raw fingerprints, facial images, biometric templates and sensitive enrolment data are **never** stored in MockAPI | Team decision |
| Shared services, interfaces, components and configuration are centralized (`core/`, `shared/`). Member-specific pages and components live in `members/<name>/` | Team decision |
| One primary branch per member: `feature/<name>`. Task IDs go in commit messages and pull request titles | Team decision |
| AI implementation and the final visual identity are postponed | Team decision |
| Exactly 14 MockAPI resources (section 7) and the 59 pages of the brief | Team decision |
| One MockAPI project per member, so seven base URLs. All URLs live in one config file (`api.config.ts`). Nobody hard-codes a URL | Proposed |
| MockAPI creates `id` as text. A reference field ends in `Id` and stores that text (`companyId`, `productId`) | Proposed |
| Dates are `YYYY-MM-DD`; moments are ISO 8601 UTC; money is a number in JOD; status values are lowercase words defined once by the owner | Proposed |
| Passwords never go to MockAPI. A full card number or CVV is never stored, even for the mock payment | Proposed |
| Records that must stay stable keep a snapshot (product name, price, address) so editing a product never rewrites an old order | Proposed |
| Use a status field (`archived`, `hidden`, `suspended`) instead of deleting records that other records point to | Proposed |
| Checkout writes the mock payment first, then orders and rentals with a shared `checkoutId`, then clears the cart | Proposed |
| Pending rental requests count as reserved stock. Days = end date minus start date. Confirm in `RENT-03` | Proposed |
| Only approved companies appear in public lists and search | Proposed |
| Photos are stored as URLs (an external image host or fixed demo images). Decided in `IMG-01` | Proposed |

### Known limitations of MockAPI (educational validation only)

MockAPI is a simple data store. It has no server code, no transactions and no access control. Everything below is therefore **client-side, educational validation**, not real protection. Each owner records the limits of their feature in `docs/limitations.md`, and the README (`REL-02`) repeats them for the demo.

| Area | What MockAPI cannot guarantee | What we do instead | Tasks |
|---|---|---|---|
| Inventory updates | Atomic stock changes. Two requests can read the same stock and both write | Read right before writing, show a clear error, keep sale and rental stock separate | `INV-02`, `ORD-03` |
| Rental availability | Preventing two simultaneous requests for the same dates | Count pending requests as reserved, re-check at checkout and again when the company accepts | `RENT-03`, `RENT-10` |
| Venue, service and catering bookings | Preventing simultaneous conflicting bookings | Overlap check before saving and again at confirmation | `BOOK-02`, `BOOK-05` |
| Authorization | Server-side checks. Anyone who knows a MockAPI URL can read or change data | Route guards only hide pages for a better experience. Never store secrets, real personal data or card data | `AUTH-06`, `INT-01` |
| Biometrics | Safe storage of biometric data | No raw fingerprints, facial images, templates or sensitive enrolment data in MockAPI | `BIO-01` to `BIO-03` |
| Copied values (ratings, snapshots) | Staying in sync automatically | Recalculate from the source after each change | `REV-03` |

---

## 5. Folder and file ownership

One owner per file, always. **The exact root paths are provisional** until the starter project (Phase 0) is available; the Starter owner updates this table in `SET-02` and `DOC-01`.

Two rules shape the layout:

- **Centralized:** shared services, interfaces, components and configuration stay in `core/` and `shared/`, so nothing is duplicated. A resource's model and service files are in `core/`, and the resource owner is responsible for them.
- **Per member:** pages and components that belong to one member live in `members/<name>/`, in a subfolder per feature. Each member also keeps a routes file there, which the root routes load lazily.

| Owner | Pages and components (inside `src/app/members/<name>/`) | Models and services in `core/` that they own |
|---|---|---|
| **Tareq** (`members/tareq/`) | `auth/` (login, register, reset password, waiting for approval, access denied), `account/` (profile, addresses, settings, biometric settings), `companies/` (listing, profile), `company-profile/` (page 50), `biometrics/` | `core/auth/` (`AuthService`, guards), `models/user.model.ts`, `company.model.ts`, `services/user.service.ts`, `company.service.ts` |
| **Abdallah** (`members/abdallah/`) | `products/` (listing, details, compare, item picker), `search/`, `seller-products/` (page 42), `seller-inventory/` (page 44) | `models/product.model.ts`, `category.model.ts`, `services/product.service.ts`, `category.service.ts`, `stock.service.ts`, `search.service.ts` |
| **Yaqeen** (`members/yaqeen/`) | `orders/` (checkout, payment, confirmation, my orders, order details), `rentals/` (rental details, rental checkout, confirmation, my rentals, rental details, rent panel), `seller-orders/` (page 48), `seller-rentals/` (page 43), `financial-reports/` (page 49) | `models/order.model.ts`, `rental.model.ts`, `payment.model.ts`, `services/order.service.ts`, `rental.service.ts`, `payment.service.ts`, `pricing.service.ts`, `availability.service.ts` |
| **Dana** (`members/dana/`) | `services/`, `venues/`, `catering/`, `bookings/`, `seller-services/` (page 45), `seller-bookings/` (page 46), `seller-calendar/` (page 47) | `models/service.model.ts`, `booking.model.ts`, `services/service-catalog.service.ts`, `booking.service.ts`, `booking-availability.service.ts` |
| **Marwa** (`members/marwa/`) | `events/`, `quotations/`, `seller-quotations/` | `models/event.model.ts`, `quotation.model.ts`, `services/event.service.ts`, `quotation.service.ts` |
| **Nada** (`members/nada/`) | `home/` (page 1, all Home Page sections), `about/` (page 2), `contact/` (page 3, Contact Us and FAQ), `cart/` (page 30), `wishlist/` (page 9), `reviews/` (review, comment and reaction components, My Reviews page 40) | `models/cart.model.ts`, `review.model.ts`, `services/cart.service.ts`, `wishlist.service.ts`, `review.service.ts` |
| **Sara** (`members/sara/`) | `notifications/` (bell, center), `seller-dashboard/` (page 41), `dashboard-layouts/` (company and admin layouts), `admin/` (dashboard 51, users 52, companies 53, products 54, services 55, categories 56, orders 57, bookings 58, reports 59, contact messages inbox, content management) | `models/notification.model.ts`, `contact-message.model.ts`, `services/notification.service.ts`, `contact.service.ts`, `report.service.ts` |
| **Starter owner** | Root files (`app.config`, `app.routes`, `angular.json`, `package.json`, lint and CI config), `core/api/`, `core/config/`, `environments/`, `shared/` (components, validators, pipes, base interfaces), `layouts/public-layout/`, `docs/` | `ApiService`, `api.config.ts`, shared base interfaces |

Notes:

- A page that sits in someone else's menu (for example Sara's company dashboard pages, or the admin pages) is still owned by the member whose folder it is in. The menu owner only links to it.
- Shared files nobody edits without asking the Starter owner: root config, `core/api/`, `core/config/`, `shared/`.
- When a page needs another member's component (for example a rent panel inside Product Details), the page owner leaves a slot and the component owner supplies it in their own folder.
- A page owner **consumes** services. Sara's admin pages call `CompanyService`, `UserService` and `CategoryService`; Yaqeen's Financial Reports calls `ReportService`, `OrderService` and the booking statistics. Nobody copies a service or its logic into a page.

---

## 6. Shared services and their owners

Each service is published **first**, even as a stub, in a small pull request. Everybody else only calls it. Until a service exists, code against its signature below and leave a `// TODO`. Do not write your own copy.

| Service | Owner | Task | What others use it for |
|---|---|---|---|
| `ApiService`, `api.config.ts` | Starter owner | `SET-03`, `SET-04` | Every request to MockAPI |
| Shared interfaces, validators, components | Starter owner | `SET-05`, `SET-08`, `SET-09` | Types, form validation, UI parts |
| `AuthService`, guards, `UserService` (including status updates) | Tareq | `AUTH-01`, `AUTH-02`, `AUTH-06` | Current user and role (customer, company, admin), route protection, Sara's Manage Users page |
| `CompanyService` (including approve, reject, suspend and the approved-company helper) | Tareq | `COMP-01`, `COMP-02` | Company data, hiding non-approved companies, Sara's Manage Companies page |
| `ProductService`, `CategoryService` (including create, update, deactivate), `StockService` | Abdallah | `PROD-01`, `CAT-01`, `INV-02` | Catalog data, stock changes, Sara's Manage Categories page |
| `SearchService` | Abdallah (companies by Tareq, services by Dana) | `PROD-02`, `SRCH-03`, `SRCH-02` | Advanced search and item pickers |
| `PricingService` | Yaqeen | `RENT-02` | Rental days, rental cost, order totals |
| `AvailabilityService` (equipment) | Yaqeen | `RENT-03` | Product page, cart, AI later |
| `OrderService`, `RentalService`, payment model | Yaqeen | `ORD-01`, `RENT-01`, `PAY-01` | Orders, rentals, mock payment records |
| `ServiceCatalogService`, `BookingService` | Dana | `SERV-01`, `BOOK-01` | Services, venues, catering, bookings |
| `BookingAvailabilityService` | Dana | `BOOK-02` | Booking forms, calendar |
| `EventService`, `QuotationService` | Marwa | `EVT-01`, `QUO-01` | Events, requirements, RFQs |
| `CartService`, `WishlistService` | Nada | `CART-02`, `WISH-01` | Cart and wishlist from any page |
| `ReviewService` | Nada | `REV-01` | Ratings, comments, aggregation |
| `NotificationService` | Sara | `NTF-02` | Every alert in the app. Publish first |
| `ContactService`, `ReportService` and chart components | Sara | `CNT-01`, `DASH-04` | Nada's Contact Us form, Sara's admin inbox, dashboards, Yaqeen's Financial Reports, admin reports |

**Consume, never copy.** If a service you need does not exist yet, use the stub documented in section 10 and ask its owner. Do not write your own version.

Call examples (signatures to code against; owners may refine them in their first pull request):

```ts
await this.notify.notifyUser(userId, 'rental_request', 'New rental request', 'Lina asked for 10 chairs', '/dashboard/rentals/31');
await this.notify.notifyRole('admin', 'account_review', 'New company waiting', 'Amman Event Rentals', '/admin/companies');
const free = await this.availability.isAvailable(productId, startDate, endDate, quantity);
const cost = this.pricing.rentalCost({ quantity: 10, dailyPrice: 2, days: 3 });   // subtotal 60
```

---

## 7. MockAPI resource ownership

Exactly 14 resources, two per member. An owner creates their resources and sample data in Phase 1. Nobody else changes a resource's fields without approval (rule 9).

| Resource | Owner | Holds | Phase 1 task |
|---|---|---|---|
| `users` | Tareq | Profile, role (`customer`, `company`, `admin`), status, `firebaseUid`, addresses, preferences. No biometric data | `AUTH-02` |
| `companies` | Tareq | Business profile, selectable business activities, approval status, gallery, portfolio, rating copy | `COMP-01` |
| `products` | Abdallah | Offer type, prices, rental terms, stock for sale and for rent, images, specifications | `PROD-01` |
| `categories` | Abdallah | Product and service categories | `CAT-01` |
| `orders` | Yaqeen | Purchases per company, item snapshots, status history, embedded mock payment | `ORD-01` |
| `rentals` | Yaqeen | One rented product per record, period, price breakdown, deposit, delivery, return, embedded mock payment | `RENT-01` |
| `services` | Dana | Services, venues and catering with packages, menus, availability | `SERV-01` |
| `bookings` | Dana | Venue, catering and service booking requests, status history | `BOOK-01` |
| `events` | Marwa | Event facts, requirements, budget, schedule, tasks, team | `EVT-01` |
| `quotations` | Marwa | Request for quotation, invited companies, offers, status | `QUO-01` |
| `carts` | Nada | Cart lines (buy and rent), wishlist | `CART-01` |
| `reviews` | Nada | Ratings, written reviews, comments, replies, reactions | `REV-01` |
| `notifications` | Sara | Alerts per user or role | `NTF-01` |
| `contactMessages` | Sara | Messages sent from Nada's Contact Us page, read in Sara's admin inbox | `CNT-01` |

How features without their own resource are stored (all need approval, see Appendix B):

- **Payments** are embedded in `orders` and `rentals`. There is no separate payments resource.
- **Wishlist** is a list inside the `carts` record. **Comments, replies and reactions** are records in `reviews` with a `kind` field.
- **Addresses** live in `users`. No raw fingerprints, facial images, biometric templates or sensitive enrolment data are stored in any resource.
- **Inventory** is part of `products`. **Availability** is computed from `rentals` and `bookings`, never stored.

---

## 8. Git workflow

| Step | Rule |
|---|---|
| Main branches | `main` is stable. `dev` is where finished work meets. Never commit to either directly |
| Your branch | One primary branch per member, created in `SET-01`: `feature/tareq`, `feature/abdallah`, `feature/yaqeen`, `feature/dana`, `feature/marwa`, `feature/nada`, `feature/sara`. You work on yours and on no one else's |
| Task IDs | Every commit message and every pull request title starts with the task ID: `[AUTH-04] Add role redirect after login` |
| Pull request | From your branch into `dev`, for one finished task or a small group of related tasks. Say what changed, which files, and how you tested it |
| Optional task branches | A short-lived branch such as `feature/<name>-<ID>` is allowed only after the team and the owners of the touched files agree. Delete it after merge |
| Review | At least one teammate reviews. If the PR touches a file you do not own, its owner must approve |
| Shared files | A change to a shared file, a shared service or a resource structure goes in its **own small PR** and is announced to the team first |
| Staying current | `git pull` `dev` into your branch before you start and before you open a PR. Resolve conflicts in your own files only; ask the owner about anyone else's |
| Forbidden | Force-push to `dev` or `main`, rewriting shared history, deleting another member's branch, committing secrets or `.env` files |
| After merge | Keep your primary branch and keep working on it. Mark the finished task: strike it through and add "(done)" |
| AI tools | Claude Code, Codex and others work on your branch under your name, follow section 3, and never touch files you do not own |

Pushing, merging and creating branches is done by the team. This document only describes the rules.

---

## 9. Task size legend

| Size | Meaning |
|---|---|
| **S** | Small: one component or one small piece of logic |
| **M** | Medium: a page or a service with a few cases |
| **L** | Large: a page with several states, or logic with many rules |
| **XL** | Extra large: a feature spanning several pages or services; split it into sub-branches if useful |

Sizes describe complexity, not deadlines.

---

## 10. Development phases

| Phase | Goal | Why this order |
|---|---|---|
| **0. Project setup & shared foundation** | Repository, Angular structure, API access, shared types and components | Everyone depends on it |
| **1. Foundations** | Authentication, accounts, companies, roles, guards, the data layer and sample data for all 14 resources, notification service | Unlocks everything and lets owners work in parallel |
| **2. Marketplace & discovery** | Home, products, categories, companies, search, services, venues, catering, seller listing pages | Needs Phase 1 data and roles |
| **3. Shopping, rentals & bookings** | Cart, wishlist, checkout, mock payment, orders, rentals, bookings, delivery and returns, create event | Needs the catalog from Phase 2 |
| **4. Event management** | Requirements, budget, schedule, tasks, collaboration, quotations, links to orders, rentals, bookings | Needs the transactions from Phase 3 |
| **5. Administration & customer experience** | Dashboards, reports, reviews, comments, notifications, contact, FAQ | Needs real data from earlier phases |
| **6. Integration, testing & final review** | Cross-module tests, validation, responsive, permissions, final build | Last, needs everything |
| **Future: AI integration** | The AI features of the brief | Postponed, not assigned |

The demo data from Phase 1 is what makes parallel work possible: a person building Phase 2 pages does not wait for another person's Phase 3 pages.

### Documented stubs (cross-phase)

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


### Phase 0: Project Setup & Shared Foundation

**Goal:** A running Angular project with the structure, API access, shared types, routes and reusable parts that every member needs, so that nobody builds these twice. The starter project is prepared separately by one team member; this phase lists what it must contain.

**Phase is done when:** the repository exists with `main` and `dev`; the app builds and runs; every page in Appendix A has a placeholder route; `ApiService` reads one MockAPI project; shared interfaces, validators and reusable components are merged; all seven members have pulled and created a first branch.

| ID | Who | Task | Size |
|---|---|---|---|
| `SET-01` | Starter owner | Repository setup: GitHub repository `SmartEvent-Marketplace`, `main` and `dev`, the seven member branches (`feature/tareq` to `feature/sara`), `.gitignore`, pull request template, branch rules, invite the seven members | M |
| `SET-02` | Starter owner | Angular project structure: centralized `core/` and `shared/`, one folder per member `members/<name>/` for pages and components, lazy-loaded routes per member folder, path aliases (see section 5; paths are provisional) | M |
| `SET-03` | Starter owner | Environment and API configuration: `api.config.ts` with one placeholder base URL per MockAPI project, environment files, no secrets in Git | S |
| `SET-04` | Starter owner | `ApiService`: typed GET, POST, PUT and DELETE over MockAPI, query and pagination helpers, error mapping, loading state, HTTP interceptor. Needs `SET-03` | L |
| `SET-05` | Starter owner | Shared interfaces: `BaseEntity`, `Money`, `Address`, `StatusHistoryEntry`, `PageResult`, `UserRole` (`customer`, `company`, `admin`), status unions, plus the ID and value-format conventions file | M |
| `SET-06` | Starter owner | Routing skeleton: a placeholder route and component for every page in Appendix A, lazy loading, `data.roles` on protected routes, 404 route. Needs `SET-02` (suggested page 64) | L |
| `SET-07` | Starter owner | Public app shell: neutral header, footer and navigation with empty slots for the notification bell and cart badge (no visual identity yet) | M |
| `SET-08` | Starter owner | Reusable components: card, status pill, data table, pagination, filter panel, form-field error, date-range picker, quantity input, rating stars, empty, loading and error states, toast, confirm dialog | XL |
| `SET-09` | Starter owner | Shared validators and formatters: email, phone, required, future date, date range, quantity, JOD money pipe, date pipe | M |
| `SET-10` | Starter owner | Quality setup: lint, formatting, unit-test runner, build script, a check that runs on every pull request | M |
| `SET-11` | Starter owner | Contributor guide: `CONTRIBUTING.md` and `AI_INSTRUCTIONS.md` that repeat sections 3, 5 and 8 of this file for people and AI coding tools | S |
| `SET-12` | Starter owner | Sample-data convention (`docs/sample-data/<resource>.json`, how to load it into MockAPI, id contract page) and a `docs/limitations.md` skeleton that owners fill in (see section 4) | S |

### Phase 1: Foundations

**Goal:** Sign-in, accounts, companies, roles and the data layer for all 14 MockAPI resources. Every owner creates their own two resources with sample data and publishes their service and interfaces, so other phases can work in parallel.

**Phase is done when:** a customer and a company can register and sign in; a company waits for approval and the admin can approve it; guards block the wrong roles; all 14 resources exist with their interfaces, services and sample data; `NotificationService` is merged; both dashboard layouts exist; the Face ID and Fingerprint ID feasibility decision is written and approved (and implemented or replaced by a recorded fallback).

| ID | Who | Task | Size |
|---|---|---|---|
| `AUTH-01` | Tareq | Firebase Authentication integration: `AuthService` (register, sign in, sign out, password reset email, auth state). Firebase is used for login and registration only. Needs `SET-03` | L |
| `AUTH-02` | Tareq | `users` interface, `UserService` (including a status-update method used by Manage Users), MockAPI resource and sample data (customers, company owners, one admin). Roles are `customer`, `company`, `admin`; fix the `status` values for everyone. Needs `SET-05` | M |
| `AUTH-03` | Tareq | Session linking: load the `users` profile by `firebaseUid` after sign-in, recover a missing profile, block suspended accounts, expose current user and role. Needs `AUTH-01`, `AUTH-02` | M |
| `AUTH-04` | Tareq | Login page with validation, clear error messages and redirect by role (customer, company, admin). Biometric buttons stay hidden until `BIO-02` or `BIO-03` is merged. Needs `AUTH-03` (page 36) | M |
| `AUTH-05` | Tareq | Register page: customer form and company form with validation. A company selects its business activities (equipment, venue, catering, services). Creates `users` and, for companies, a pending `companies` record, then notifies the admins. Needs `AUTH-03`, `COMP-01`, `NTF-02` (page 37) | L |
| `AUTH-06` | Tareq | Guards for the three account roles (Customer, Company, Admin) and an approved-company guard, wired to `data.roles`; guests are unauthenticated visitors, not a role. Access Denied (403) and Waiting for Approval screens. Client-side only, see section 4. Needs `AUTH-03` (suggested pages 60, 65) | M |
| `AUTH-07` | Tareq | Reset Password page using the Firebase reset email (suggested page 61) | S |
| `COMP-01` | Tareq | `companies` interface, `CompanyService`, resource and sample data: approved, pending and rejected companies, selectable business activities (one Company account for equipment owners and service providers), gallery and portfolio arrays | M |
| `COMP-02` | Tareq | Company approval API in `CompanyService`: statuses pending, approved, rejected, suspended, reason text, approve, reject and suspend methods, helper that hides non-approved companies from public lists. The admin page by Sara calls these methods. Needs `COMP-01` | M |
| `COMP-03` | Sara | Manage Companies and the company approval UI: review queue, details, approve, reject or suspend with a reason. Consumes `CompanyService`, builds no service of its own. Needs `COMP-02`, `AUTH-06`, `ADM-01` (page 53) | L |
| `ACC-01` | Sara | Manage Users: list, search, filter by role, suspend and reactivate accounts. Consumes `UserService`. Needs `AUTH-02`, `AUTH-06`, `ADM-01` (page 52) | M |
| `BIO-01` | Tareq | Feasibility study for Face ID and Fingerprint ID. Firebase Authentication is not assumed to support them. Cover: WebAuthn passkeys, in-browser face recognition, how a biometric login maps to the Firebase uid, where data is kept, privacy, device support, fallback. Rule: raw fingerprints, facial images, biometric templates and any sensitive enrolment data are never stored in MockAPI; the decision states exactly what, if anything, is stored. Deliver a short written decision and a working prototype, approved by the team before `BIO-02` and `BIO-03` start | M |
| `BIO-02` | Tareq | Fingerprint ID: implement the option approved in `BIO-01` for enrolment, sign-in and removal, with email and password as fallback. No fingerprint data in MockAPI. If `BIO-01` finds it not feasible, record the reason and the fallback instead. Needs `BIO-01` | L |
| `BIO-03` | Tareq | Face ID: implement the option approved in `BIO-01` for enrolment and sign-in, state liveness limits, keep the fallback. No facial images or templates in MockAPI. If not feasible, record the reason and the fallback instead. Needs `BIO-01` | XL |
| `CAT-01` | Abdallah | `categories` interface, `CategoryService` (including create, update and deactivate methods used by the Manage Categories page), resource and sample data: the 7 equipment categories, the service types, venues and catering | M |
| `PROD-01` | Abdallah | `products` interface, `ProductService`, resource and sample data: sale, rent or both, separate sale and rental stock, rental terms, images, specifications | L |
| `IMG-01` | Abdallah | Image handling decision (external image URLs or fixed demo images) and an image-URL form field, added to `shared/` with the Starter owner's approval | S |
| `PROD-02` | Abdallah | `SearchService` contract: text, category, company, price range, offer type, location and sort, with client-side filtering helpers. Needs `PROD-01` | M |
| `ORD-01` | Yaqeen | `orders` interface, `OrderService`, resource and sample data: items with snapshots, price breakdown, delivery, status history, embedded mock payment | M |
| `RENT-01` | Yaqeen | `rentals` interface, `RentalService`, resource and sample data: one product per record, period, price breakdown, deposit, delivery and return dates, status history, embedded mock payment | M |
| `RENT-02` | Yaqeen | `PricingService`: `rentalDays`, `rentalCost` (quantity x price x days, weekly rate, delivery fee, deposit) and order totals, with unit tests including the brief example 10 x 2 JOD x 3 days = 60 JOD | M |
| `PAY-01` | Yaqeen | Mock payment model: method, card brand, last 4 digits, status, `transactionRef`. No real gateway; a full card number or CVV is never stored | S |
| `SERV-01` | Dana | `services` interface, `ServiceCatalogService`, resource and sample data covering all service types, venues (capacity, amenities, address) and catering (menu, price per person, minimum guests) | L |
| `BOOK-01` | Dana | `bookings` interface, `BookingService`, resource and sample data for venue, catering and service bookings with status history | M |
| `EVT-01` | Marwa | `events` interface, `EventService`, resource and sample data: requirements, budget, schedule, tasks and team arrays | M |
| `QUO-01` | Marwa | `quotations` interface, `QuotationService`, resource and sample data: request for quotation, invited companies, submitted offers, statuses | M |
| `CART-01` | Nada | `carts` interface, resource and sample data: buy lines, rent lines with dates, and the wishlist list if approved (see Appendix B) | M |
| `REV-01` | Nada | `reviews` interface, `ReviewService` data layer, resource and sample data: ratings, comments, replies, reactions | M |
| `CART-02` | Nada | `CartService` logic: add, update, remove, rent lines with dates, guest cart in local storage merged at login, cart count. Needs `CART-01`, `AUTH-03` | L |
| `NTF-01` | Sara | `notifications` interface, resource and sample data | M |
| `NTF-02` | Sara | `NotificationService` stub, published first: `notifyUser`, `notifyRole`, `markRead`, `unreadCount`. Others only call it. Needs `NTF-01` | M |
| `CNT-01` | Sara | `contactMessages` interface, `ContactService`, resource and sample data | S |
| `DASH-01` | Sara | Company dashboard layout: sidebar entries shown by the selected business activities of the company, router outlet, entries for pages 41 to 50. Needs `AUTH-06`, `COMP-01` | M |
| `ADM-01` | Sara | Admin dashboard layout: sidebar, router outlet, entries for pages 51 to 59, admin guard. Needs `AUTH-06` | M |

### Phase 2: Marketplace & Discovery

**Goal:** Everything a visitor needs to find and judge equipment, services, venues, catering and companies, plus the seller pages that create that catalog.

**Phase is done when:** the home page, products, product details, compare, search, companies, services, venues and catering pages open and show sample data; companies and providers can add and edit their listings; `AvailabilityService` passes its unit tests.

| ID | Who | Task | Size |
|---|---|---|---|
| `ACC-02` | Tareq | My Profile: personal info, contact details, password change, summary of own bookings, rentals and purchases (links). Needs `AUTH-03` (page 38) | M |
| `ACC-03` | Tareq | My Addresses: add, edit, delete and set a default address and event location. Needs `AUTH-03` (page 39) | M |
| `COMP-04` | Tareq | Companies Listing with logo, cover, business type, location, counts and rating. Needs `COMP-02` (page 4) | M |
| `COMP-05` | Tareq | Company Profile: contacts, location, products for sale and rent, services, packages, gallery, past work, reviews slot (stub). Needs `COMP-04`, `PROD-01`, `SERV-01` (page 5) | L |
| `COMP-06` | Tareq | Company Profile Management: edit name, logo, description, contacts, location, gallery and portfolio (page 50) | M |
| `SRCH-03` | Tareq | Add companies to Advanced Search as a provider for `SearchService`. Needs `PROD-02` | S |
| `PROD-03` | Abdallah | Products Listing grid with filters by category, price, location, company, sale or rent, rating, date. Needs `PROD-02` (page 6) | L |
| `PROD-04` | Abdallah | Product Details: photos, specifications, prices, stock, rental terms, similar products, with slots for reviews (stub), wishlist toggle (stub), add to cart and the rent panel. Needs `PROD-01`, `CART-02` (page 7) | L |
| `PROD-05` | Abdallah | Compare Products: side-by-side price, specifications, size, rating, rental price, availability (page 8) | M |
| `SRCH-01` | Abdallah | Advanced Search for products, services and companies with filters and sort by price, rating, popularity. Needs `PROD-02` (page 10) | L |
| `CAT-02` | Sara | Admin Manage Categories: add, edit, deactivate product and service categories. Consumes `CategoryService` from `CAT-01`. Needs `CAT-01`, `ADM-01` (page 56) | M |
| `PROD-06` | Abdallah | Manage Products: add, edit, delete, prices, quantities, images, offer type (sale, rent, both). Needs `PROD-01`, `DASH-01`, `IMG-01` (page 42) | L |
| `SERV-02` | Dana | Services Listing with type and location filters. Needs `SERV-01` (page 16) | M |
| `SERV-03` | Dana | Service Details: provider, photos, price, packages, scope, locations, dates, reviews slot, Book button. Needs `SERV-01` (page 17) | L |
| `VEN-01` | Dana | Venues Listing with filters for location, price, capacity, event type, amenities, dates. Needs `SERV-01` (page 20) | M |
| `VEN-02` | Dana | Venue Details: photos, location, capacity, prices, services, equipment, dates, booking terms (page 21) | M |
| `CATR-01` | Dana | Catering Listing: buffets, meals, desserts, drinks, coffee, conference catering (page 23) | M |
| `CATR-02` | Dana | Catering Details: menu, photos, price per person, minimum order, guest count, packages, dates (page 24) | M |
| `SERV-04` | Dana | Manage Services: add and edit services, venues and catering, prices, packages, available and blocked dates. Needs `SERV-01`, `DASH-01` (page 45) | XL |
| `SRCH-02` | Dana | Add services, venues and catering to Advanced Search as a provider for `SearchService`. Needs `PROD-02` | S |
| `HOME-01` | Nada | Home Page: navigation, search bar, categories, products for sale and rent, venues, services, catering, packages, most requested, featured companies, offers, contact links. The reviews block is a stub and the AI section a static placeholder (see Documented stubs) (page 1) | XL |
| `HOME-02` | Nada | About Us page: platform overview, goals, user types, how buying and renting works (page 2) | S |
| `HOME-03` | Nada | Wire the home sections to real data and hide anything from non-approved companies. Needs `HOME-01`, `COMP-02`, `PROD-03` | M |
| `RENT-03` | Yaqeen | `AvailabilityService`: for every day of a request, stock for rent minus reserved quantity; pending requests count as reserved if approved by the team. Educational client-side check only: it cannot stop two simultaneous requests, so document that in `docs/limitations.md`. Pure function with unit tests, no UI. Needs `RENT-01` | L |
| `RENT-04` | Yaqeen | Rent panel component for Product Details: start date, end date, quantity, live price, availability message. Needs `RENT-02`, `RENT-03` | M |
| `ORD-02` | Yaqeen | Order and rental status lifecycle: constants, allowed transitions, `statusHistory` helper | S |
| `EVT-02` | Marwa | Event helpers: event types, budget categories, requirement checklist templates, date helpers | S |
| `QUO-02` | Marwa | Quotation lifecycle and rules: statuses, who sees what, expiry rule, status helpers. Needs `QUO-01` | S |
| `NTF-03` | Sara | Notification bell and dropdown component with unread count and polling. Needs `NTF-02`, `SET-07` | M |
| `NTF-04` | Sara | Notifications Center page with filters and mark as read. Needs `NTF-02` (suggested page 62) | M |

### Phase 3: Shopping, Rentals & Bookings

**Goal:** The money and request flows: cart, wishlist, checkout, mock payment, purchase orders, rentals with availability checks, and service, venue and catering bookings, with the company side that handles them. Create Event and My Events are placed here because they only need Phase 1 data and let checkout and bookings store an `eventId`.

**Phase is done when:** a customer can buy, rent and book from start to finish; two customers cannot rent the same stock on overlapping dates; companies can accept, reject and update requests; stock and calendars stay consistent; admins can review products and services.

| ID | Who | Task | Size |
|---|---|---|---|
| `AUTH-08` | Tareq | Role-aware navigation: header menu and account dropdown for a logged-out visitor and for the Customer, Company and Admin roles. Needs `AUTH-06`, `SET-07` | M |
| `ACC-04` | Tareq | Account settings: change password and email through Firebase from My Profile. Needs `ACC-02` | S |
| `COMP-07` | Tareq | Enforce company status everywhere: suspended companies are hidden from listings and cannot receive new requests; owners of other resources call the helper from `COMP-02` | M |
| `INV-01` | Abdallah | Inventory Management: available, sold and rented quantities, approved orders never exceed stock. Needs `ORD-01`, `RENT-01`, `INV-02` (page 44) | L |
| `INV-02` | Abdallah | `StockService`: reduce and restore sale stock, read rental stock, low-stock flag. MockAPI cannot make a stock update atomic; re-read before writing and document the limit in `docs/limitations.md`. Needs `PROD-01` | M |
| `PROD-07` | Abdallah | Admin status API for products and categories (suspend, restore) for the admin pages. Needs `PROD-01` | S |
| `ORD-03` | Yaqeen | Checkout: summary, customer details, address, final costs. Splits the cart per company, re-checks stock and availability just before saving, writes payment first, then orders and rentals with a shared `checkoutId`, then clears the cart. `eventId` stays empty until `ORD-08`. Needs `CART-02`, `PAY-01`, `ACC-03`, `INV-02` (page 31) | L |
| `PAY-02` | Yaqeen | Payment page: choose a method, run the mock payment, success and failure outcomes. Needs `PAY-01` (page 32) | M |
| `ORD-04` | Yaqeen | Order Confirmation: success message, order number, purchase details (page 33) | S |
| `ORD-05` | Yaqeen | My Orders: list with status and filters (page 34) | M |
| `ORD-06` | Yaqeen | Order Details: products, quantities, prices, selling company, payment, delivery, status timeline (page 35) | M |
| `RENT-05` | Yaqeen | Rental Details: product, company, price, dates, days, quantity, cost, delivery fee, deposit, terms. Needs `RENT-02`, `RENT-03` (page 11) | M |
| `RENT-06` | Yaqeen | Rental Checkout, reusing the checkout component from `ORD-03` in rent-now mode: equipment, quantities, duration, extra fees, total, customer details, delivery address (page 12) | L |
| `RENT-07` | Yaqeen | Rental Confirmation: rental order number, company, equipment, period, cost, status (page 13) | S |
| `RENT-08` | Yaqeen | My Rentals: all rentals, pickup and return dates, status, history (page 14) | M |
| `RENT-09` | Yaqeen | Rental Order Details: company, equipment, period, payment, delivery and return information, cancel request (page 15) | M |
| `RENT-10` | Yaqeen | Manage Rentals: accept or reject requests, track duration, delivery and return, update equipment status, record condition on return. Needs `RENT-03`, `DASH-01` (page 43) | L |
| `ORD-07` | Yaqeen | Manage Orders: track sales orders and update order and delivery status. Needs `DASH-01`, `INV-02` (page 48) | L |
| `RENT-11` | Yaqeen | Delivery and return rules: late fee, deposit release and deductions, early-return rule once the team decides it, cancellation cutoff | L |
| `PAY-03` | Yaqeen | Refunds in the mock payment when a rental or order is rejected or cancelled. Needs `PAY-02` | M |
| `BOOK-02` | Dana | `BookingAvailabilityService`: date and time overlap, provider blocked dates, lead time, capacity checks. Educational client-side check; it cannot prevent two simultaneous conflicting bookings, so document that in `docs/limitations.md`. Unit tests, no UI. Needs `BOOK-01` | L |
| `BOOK-03` | Dana | Service Booking: event type, date, location, guests, package, notes, submit request. Needs `BOOK-02` (page 18) | M |
| `VEN-03` | Dana | Venue Booking: date, time, attendees, requirements, submit request. Needs `BOOK-02` (page 22) | M |
| `CATR-03` | Dana | Catering Booking: menu, guests, date, delivery location, special requirements. Needs `BOOK-02` (page 25) | M |
| `BOOK-04` | Dana | My Bookings: all bookings, status and details, cancel request (page 19) | M |
| `BOOK-05` | Dana | Manage Bookings: review service and venue requests, accept or reject, update status. Needs `DASH-01` (page 46) | L |
| `BOOK-06` | Dana | Booking price calculation: per hour, per person, per package; extras and totals | M |
| `CAL-01` | Dana | Availability Calendar for equipment, services and venues. Reads rental periods through `RentalService` and booking periods through `BookingService`. Needs `RENT-03`, `BOOK-02` (page 47) | L |
| `SERV-05` | Dana | Admin status API for services and bookings for the admin pages | S |
| `EVT-03` | Marwa | Create Event: name, type, date, place, attendees, budget, description, optional venue photo URL. Needs `EVT-01`, `EVT-02` (page 26) | M |
| `EVT-04` | Marwa | My Events: list with edit, delete and tracking. Needs `EVT-03` (page 27) | M |
| `EVT-05` | Marwa | "Add to event" selector component so cart, checkout and booking forms can attach an `eventId`. Needs `EVT-04` | M |
| `CART-03` | Nada | Shopping Cart: items, quantities, totals, edit and remove; rented lines show dates and days. Needs `CART-02` (page 30) | L |
| `CART-04` | Nada | Cart revalidation when the cart opens: re-read prices, stock and rental availability and show what changed. Needs `RENT-03`, `PROD-01` | M |
| `CART-05` | Nada | Cart badge in the header, kept in sync across tabs. Needs `CART-02`, `SET-07` | S |
| `WISH-01` | Nada | Wishlist logic and a toggle component for products and services. Needs `CART-01` | M |
| `WISH-02` | Nada | Wishlist page with saved products and services. Needs `WISH-01` (page 9) | M |
| `ADM-02` | Sara | Manage Products (admin): review, search, suspend or restore. Needs `ADM-01`, `PROD-07` (page 54) | M |
| `ADM-03` | Sara | Manage Services & Venues (admin): review, search, suspend or restore. Needs `ADM-01`, `SERV-05` (page 55) | M |
| `NTF-05` | Sara | Notification catalogue: types, message templates and link targets that all owners use. Needs `NTF-02` | S |

### Phase 4: Event Management

**Goal:** The event workspace: requirements, budget, schedule, tasks, collaboration and quotations, linked to the orders, rentals and bookings built in Phase 3.

**Phase is done when:** a customer can plan an event, link items from the catalog to each requirement, see budget spent from linked records, invite collaborators, send a request for quotation and accept an offer.

| ID | Who | Task | Size |
|---|---|---|---|
| `ACC-05` | Tareq | User lookup by email for inviting event collaborators. Needs `AUTH-02` | S |
| `COMP-08` | Tareq | Company search by category and city for choosing RFQ recipients. Needs `COMP-02` | S |
| `PROD-08` | Abdallah | Item picker component: search products and categories inside a dialog, used by event requirements and quotations. Needs `PROD-02` | M |
| `ORD-08` | Yaqeen | Event linking for orders and rentals: store `eventId`, `getByEvent`, event line in checkout. Needs `EVT-05` | M |
| `BOOK-07` | Dana | Event linking for bookings: store `eventId`, `getByEvent`, chosen venue becomes the event venue. Needs `EVT-05` | M |
| `EVT-06` | Marwa | Event Details: facts, venue, rented equipment, services, catering, budget and all linked orders, rentals and bookings. Needs `ORD-08`, `BOOK-07` (page 28) | L |
| `EVT-07` | Marwa | Event Requirements: checklist of needs, search items, link a product, rental or booking to each row. Needs `PROD-08`, `EVT-05` (page 29) | XL |
| `EVT-08` | Marwa | Event budget: planned amounts per category, spent calculated from linked records, over-budget warning. Needs `EVT-06` | L |
| `EVT-09` | Marwa | Event schedule: add, edit and order sessions, speakers and breaks. Manual only; the AI generator is postponed | M |
| `EVT-10` | Marwa | Event tasks: checklist with assignee, status and due date. Needs `EVT-06` | M |
| `EVT-11` | Marwa | Collaboration: invite team members, roles (owner, editor, viewer), permissions, shared view. Needs `ACC-05`, `EVT-10` | L |
| `EVT-12` | Marwa | Multi-event overview: switch between events and see each event's totals. Needs `EVT-04` | S |
| `QUO-03` | Marwa | Create a request for quotation from event requirements and send it to several companies. Needs `COMP-08`, `EVT-07`, `QUO-02` (suggested page 66) | L |
| `QUO-04` | Marwa | Company side: quotation inbox and form to submit an offer, in the company dashboard. Needs `QUO-03`, `DASH-01` | L |
| `QUO-05` | Marwa | Customer side: compare offers, negotiate notes, accept one and turn it into an order or booking. Needs `QUO-04`, `ORD-03`, `BOOK-03` | L |
| `QUO-06` | Marwa | Quotation notifications and expiry handling. Needs `NTF-05` | M |
| `CART-06` | Nada | Add to cart from event requirements, with `eventId` kept on each line. Needs `EVT-07`, `CART-02` | M |
| `NTF-06` | Sara | Notification triggers for events, collaborator invites and quotations through `NotificationService`. Needs `NTF-05`, `QUO-06` | S |

### Phase 5: Administration & Customer Experience

**Goal:** Dashboards and reports for companies and admins, review, rating and comment features, notifications and reminders, the contact page and FAQ.

**Phase is done when:** company and admin dashboards show correct figures from sample data; reviews, ratings, comments, replies and reactions work and update averages; notifications arrive for the agreed events; the contact page and admin inbox work.

| ID | Who | Task | Size |
|---|---|---|---|
| `ACC-06` | Tareq | Notification triggers for account and company decisions (approved, rejected, suspended). Needs `NTF-05` | S |
| `BIO-04` | Tareq | Biometric settings in My Profile: enrol, list and remove Face ID or Fingerprint ID, depending on the `BIO-01` decision. Nothing sensitive is stored in MockAPI. Needs `BIO-02`, `BIO-03` | M |
| `INV-03` | Abdallah | Low-stock alerts through `NotificationService`. Needs `INV-02`, `NTF-05` | S |
| `PROD-09` | Abdallah | Top-requested products and product statistics feed for dashboards and reports. Needs `ORD-01`, `RENT-01` | M |
| `ORD-09` | Yaqeen | Notification triggers for orders, rentals, payments, deliveries and returns. Needs `NTF-05` | S |
| `ORD-10` | Yaqeen | Revenue feed: sales and rental revenue by period and by company for dashboards and reports | M |
| `BOOK-08` | Dana | Notification triggers for booking requests and status changes. Needs `NTF-05` | S |
| `BOOK-09` | Dana | Booking statistics feed by period, service type and company | M |
| `EVT-13` | Marwa | Event summary report: planned versus actual budget, linked bookings and orders, supplier list. Needs `EVT-08` | M |
| `REV-02` | Nada | Reviews on product, service, venue, catering and company pages: star rating, written review, verified-buyer mark. Needs `REV-01` | L |
| `REV-03` | Nada | Rating aggregation: recalculate average and count from all reviews and write them to the product, service or company through the owner's service. Needs `REV-02` | M |
| `REV-04` | Nada | Comments and replies as threads on product and service pages. Needs `REV-01` | L |
| `REV-05` | Nada | Likes and reactions on comments. Needs `REV-04` | M |
| `REV-06` | Nada | My Reviews: view, edit and delete own reviews. Needs `REV-02` (page 40) | M |
| `REV-07` | Nada | Company reply to a review. Needs `REV-02` | S |
| `REV-08` | Nada | Moderation API for admin: hide or restore a review or comment | S |
| `DASH-02` | Sara | Company Dashboard Home: total sales, rental revenue, product count, items currently rented, orders, bookings, top products, revenue by period. Needs `ORD-10`, `BOOK-09`, `PROD-09` (page 41) | L |
| `DASH-03` | Yaqeen | Financial Reports for companies: sales, rental revenue, bookings, overall performance. Consumes `ReportService` and chart components from `DASH-04`, revenue from `ORD-10` and booking statistics from `BOOK-09`. Needs `DASH-04`, `ORD-10`, `BOOK-09` (page 49) | L |
| `DASH-04` | Sara | `ReportService` and chart and table components shared by company and admin reports (used by Yaqeen's Financial Reports and Sara's admin reports) | M |
| `ADM-04` | Sara | Admin Dashboard Home: users, companies, products, services, orders, rentals, bookings, sales. Needs `DASH-04` (page 51) | L |
| `ADM-05` | Sara | Manage Orders & Rentals (admin): monitor transactions with filters (page 57) | M |
| `ADM-06` | Sara | Manage Bookings (admin): monitor venue and service bookings (page 58) | M |
| `ADM-07` | Sara | Reports & Analytics: platform performance, sales, rentals, companies, customers. Needs `DASH-04` (page 59) | L |
| `ADM-08` | Sara | Admin content management: edit FAQ entries and static page text shown on the public pages of Nada. The storage choice is an open decision. Needs `ADM-01` | M |
| `CNT-02` | Nada | Contact Us page with FAQ: form with name, email, subject, message, contact details. Consumes `ContactService` from `CNT-01` and builds no service of its own. FAQ text is static until `ADM-08` decides where content is stored. Needs `CNT-01` (page 3) | M |
| `CNT-03` | Sara | Admin contact messages inbox: read, mark handled. Reads messages sent through `CNT-02`. Needs `CNT-01`, `ADM-01` | M |
| `NTF-07` | Sara | Reminders and status alerts: delivery and return dates, payment deadlines, booking changes, upcoming events. Needs `NTF-05` | L |

### Phase 6: Integration, Testing & Final Review

**Goal:** Prove that the modules work together: permissions, validation, error handling, responsive behavior, navigation, business logic and a clean final build.

**Phase is done when:** every item in the Final integration checklist is ticked, all 59 pages open for the right roles, and the production build passes with zero errors and zero warnings.

| ID | Who | Task | Size |
|---|---|---|---|
| `INT-01` | Tareq | Permission test: every route as a logged-out visitor and as Customer, Company and Admin, across account statuses, including Access Denied and Waiting for Approval. Record in `docs/limitations.md` that guards are client-side only | L |
| `INT-02` | Tareq | Authentication edge cases: orphan Firebase account, suspended user, session expiry, biometric fallback | M |
| `INT-03` | Abdallah | Catalog end to end with sample data: listing, details, compare, search, pagination, hidden non-approved companies | M |
| `INT-04` | Yaqeen | Business-logic tests: rental cost, availability, checkout failure and retry, deposit, refund, status lifecycles | L |
| `INT-05` | Dana | Booking conflict tests and calendar consistency across equipment, services and venues; confirm the limits of client-side checks are documented | M |
| `INT-06` | Marwa | Event integration: event to requirements to cart or booking to linked records; quotation to order | L |
| `INT-07` | Nada | Cart, wishlist and review integration, including rating recalculation after a new review | M |
| `INT-08` | Sara | Notification trigger audit across modules and report accuracy against sample data | M |
| `QA-01` | Tareq | Validation, error handling, empty and loading states on every page you own (dates, email, quantity, required fields, failed requests) | M |
| `QA-02` | Abdallah | Validation, error handling, empty and loading states on every page you own (dates, email, quantity, required fields, failed requests) | M |
| `QA-03` | Yaqeen | Validation, error handling, empty and loading states on every page you own (dates, email, quantity, required fields, failed requests) | M |
| `QA-04` | Dana | Validation, error handling, empty and loading states on every page you own (dates, email, quantity, required fields, failed requests) | M |
| `QA-05` | Marwa | Validation, error handling, empty and loading states on every page you own (dates, email, quantity, required fields, failed requests) | M |
| `QA-06` | Nada | Validation, error handling, empty and loading states on every page you own (dates, email, quantity, required fields, failed requests) | M |
| `QA-07` | Sara | Validation, error handling, empty and loading states on every page you own (dates, email, quantity, required fields, failed requests) | M |
| `QA-08` | Tareq | Responsive layout and navigation check on every page you own (phone, tablet, desktop; every link and back path) | S |
| `QA-09` | Abdallah | Responsive layout and navigation check on every page you own (phone, tablet, desktop; every link and back path) | S |
| `QA-10` | Yaqeen | Responsive layout and navigation check on every page you own (phone, tablet, desktop; every link and back path) | S |
| `QA-11` | Dana | Responsive layout and navigation check on every page you own (phone, tablet, desktop; every link and back path) | S |
| `QA-12` | Marwa | Responsive layout and navigation check on every page you own (phone, tablet, desktop; every link and back path) | S |
| `QA-13` | Nada | Responsive layout and navigation check on every page you own (phone, tablet, desktop; every link and back path) | S |
| `QA-14` | Sara | Responsive layout and navigation check on every page you own (phone, tablet, desktop; every link and back path) | S |
| `REL-01` | Starter owner | Final build verification: production build with zero errors and warnings, lint, unit tests, no console errors, no hard-coded URLs or secrets | M |
| `REL-02` | Starter owner | README with setup and run steps, sample-data loading and a demo walkthrough | S |

### Future phase: AI integration

**Status: postponed. Not assigned to anyone.** The AI features are documented here so they are not forgotten and so earlier phases leave room for them. Do not start them, and do not create tasks for them, until the team approves.

**What earlier phases already prepare:** one `ApiService` for catalog reads, pure `PricingService` and `AvailabilityService` functions, an "AI Hub" route placeholder (page 63), and an "AI section" placeholder on the home page (`HOME-01`).

**What the brief requires of AI when it is built:**
- An AI recommendation should end with a practical action: open a product, add to the cart or requirements list, or send a booking request.
- Suggestions must link to products and services that actually exist on the platform.
- AI-written product details, condition ratings and packages are suggestions that the company reviews and confirms before publishing.
- The choice of provider, where its key is kept and how photos are stored are open questions (Appendix B).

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
| `AIF-18` | AI Contract & Quote Analyzer | Language model | quotations, bookings | Postponed |
| `AIF-19` | AI Dynamic Pricing Advisor | Calculation | rentals, orders, products | Postponed |
| `AIF-20` | AI Risk & Contingency Planner | Language model | events, bookings | Postponed |
| `AIF-21` | AI Sustainability Advisor | Language model | products | Postponed |
| `AIF-22` | RFQ & Vendor Bidding System | Ordinary feature | quotations | Scheduled in Phase 4: `QUO-03`, `QUO-04`, `QUO-05` |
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

---

### Continuous (every phase)

| ID | Who | Task |
|---|---|---|
| `REVIEW-01` | Every member | Review pull requests that touch your files, usually within the same working day |
| `SYNC-01` | Every member | Keep your sample data and interfaces in step with what you changed; announce contract changes in the team chat before merging |
| `DOC-01` | Starter owner | Keep section 5 and Appendix A up to date when folders or routes change |

---

## 11. Final integration checklist

Tick each item only after it has been verified on the `dev` branch with the sample data.

- [ ] The production build finishes with zero errors and zero warnings.
- [ ] Lint and unit tests pass, including pricing and availability tests.
- [ ] All 59 pages in Appendix A open, for the roles allowed to see them, and show a clear message for everyone else.
- [ ] Access Denied, Not Found and Waiting for Approval screens work.
- [ ] A customer can register, sign in, browse, compare, search, add to cart and wishlist, check out, pay (mock), and see orders, rentals and bookings.
- [ ] A company can register, wait, get approved, add products and services, handle rental, order and booking requests, and read its reports.
- [ ] The admin can approve and suspend companies, manage users, categories, products, services, orders, rentals and bookings, and read reports.
- [ ] Two customers cannot rent the same stock on overlapping dates. Booking conflicts for venues and services are blocked.
- [ ] Rental cost matches the brief example (10 x 2 JOD x 3 days = 60 JOD) and every total in orders, rentals and bookings adds up.
- [ ] Every form validates dates, email, quantity and required fields, and every failed request shows a readable message.
- [ ] Events link to orders, rentals and bookings; budgets, schedules, tasks, collaboration and quotations work.
- [ ] Reviews, ratings, comments, replies and reactions work, and averages update.
- [ ] Notifications and reminders arrive for the agreed events; the contact form reaches the admin inbox.
- [ ] Face ID and Fingerprint ID work as decided in `BIO-01`, or the recorded fallback is in place.
- [ ] Layouts work on phone, tablet and desktop; navigation has no dead links.
- [ ] No hard-coded API URLs, no secrets, no card numbers stored.
- [ ] All 14 MockAPI resources have sample data and match their documented structure.
- [ ] No member's files were changed by someone else without the owner's approval.
- [ ] Only three account roles exist (Customer, Company, Admin). Guest is handled as "not logged in". Companies choose business activities and see matching dashboard pages.
- [ ] No raw fingerprint, facial image, biometric template or sensitive enrolment data is stored in MockAPI.
- [ ] `docs/limitations.md` documents the limits of client-side inventory, availability, booking and authorization checks, and the README repeats them.
- [ ] All member-specific pages and components sit inside `members/<name>/`; shared services, interfaces, components and configuration are only in the central folders and are not duplicated.
- [ ] Every stub in section 10 has been replaced or its postponement is recorded.
- [ ] Every task above is struck through with "(done)" only after its verification.

---

## Appendix A: Page coverage

All 59 pages of the brief, plus suggested support pages (60 and above). "Phase" is where the page is built.

| Page | Name | Who | Task | Phase |
|---|---|---|---|---|
| 1 | Home Page | Nada | `HOME-01` | 2 |
| 2 | About Us | Nada | `HOME-02` | 2 |
| 3 | Contact Us | Nada | `CNT-02` | 5 |
| 4 | Companies Listing | Tareq | `COMP-04` | 2 |
| 5 | Company Profile | Tareq | `COMP-05` | 2 |
| 6 | Products Listing | Abdallah | `PROD-03` | 2 |
| 7 | Product Details | Abdallah | `PROD-04` | 2 |
| 8 | Compare Products | Abdallah | `PROD-05` | 2 |
| 9 | Wishlist | Nada | `WISH-02` | 3 |
| 10 | Advanced Search | Abdallah | `SRCH-01` | 2 |
| 11 | Rental Details | Yaqeen | `RENT-05` | 3 |
| 12 | Rental Checkout | Yaqeen | `RENT-06` | 3 |
| 13 | Rental Confirmation | Yaqeen | `RENT-07` | 3 |
| 14 | My Rentals | Yaqeen | `RENT-08` | 3 |
| 15 | Rental Order Details | Yaqeen | `RENT-09` | 3 |
| 16 | Services Listing | Dana | `SERV-02` | 2 |
| 17 | Service Details | Dana | `SERV-03` | 2 |
| 18 | Service Booking | Dana | `BOOK-03` | 3 |
| 19 | My Bookings | Dana | `BOOK-04` | 3 |
| 20 | Venues Listing | Dana | `VEN-01` | 2 |
| 21 | Venue Details | Dana | `VEN-02` | 2 |
| 22 | Venue Booking | Dana | `VEN-03` | 3 |
| 23 | Catering Listing | Dana | `CATR-01` | 2 |
| 24 | Catering Details | Dana | `CATR-02` | 2 |
| 25 | Catering Booking | Dana | `CATR-03` | 3 |
| 26 | Create Event | Marwa | `EVT-03` | 3 |
| 27 | My Events | Marwa | `EVT-04` | 3 |
| 28 | Event Details | Marwa | `EVT-06` | 4 |
| 29 | Event Requirements | Marwa | `EVT-07` | 4 |
| 30 | Shopping Cart | Nada | `CART-03` | 3 |
| 31 | Checkout | Yaqeen | `ORD-03` | 3 |
| 32 | Payment | Yaqeen | `PAY-02` | 3 |
| 33 | Order Confirmation | Yaqeen | `ORD-04` | 3 |
| 34 | My Orders | Yaqeen | `ORD-05` | 3 |
| 35 | Order Details | Yaqeen | `ORD-06` | 3 |
| 36 | Login | Tareq | `AUTH-04` | 1 |
| 37 | Register | Tareq | `AUTH-05` | 1 |
| 38 | My Profile | Tareq | `ACC-02` | 2 |
| 39 | My Addresses | Tareq | `ACC-03` | 2 |
| 40 | My Reviews | Nada | `REV-06` | 5 |
| 41 | Dashboard Home | Sara | `DASH-02` | 5 |
| 42 | Manage Products | Abdallah | `PROD-06` | 2 |
| 43 | Manage Rentals | Yaqeen | `RENT-10` | 3 |
| 44 | Inventory Management | Abdallah | `INV-01` | 3 |
| 45 | Manage Services | Dana | `SERV-04` | 2 |
| 46 | Manage Bookings | Dana | `BOOK-05` | 3 |
| 47 | Availability Calendar | Dana | `CAL-01` | 3 |
| 48 | Manage Orders | Yaqeen | `ORD-07` | 3 |
| 49 | Financial Reports | Yaqeen | `DASH-03` | 5 |
| 50 | Company Profile Management | Tareq | `COMP-06` | 2 |
| 51 | Admin Dashboard Home | Sara | `ADM-04` | 5 |
| 52 | Manage Users | Sara | `ACC-01` | 1 |
| 53 | Manage Companies | Sara | `COMP-03` | 1 |
| 54 | Manage Products (Admin) | Sara | `ADM-02` | 3 |
| 55 | Manage Services & Venues | Sara | `ADM-03` | 3 |
| 56 | Manage Categories | Sara | `CAT-02` | 2 |
| 57 | Manage Orders & Rentals | Sara | `ADM-05` | 5 |
| 58 | Manage Bookings (Admin) | Sara | `ADM-06` | 5 |
| 59 | Reports & Analytics | Sara | `ADM-07` | 5 |
| 60 | Waiting for Approval (suggested) | Tareq | `AUTH-06` | 1 |
| 61 | Reset Password (suggested) | Tareq | `AUTH-07` | 1 |
| 62 | Notifications Center (suggested) | Sara | `NTF-04` | 2 |
| 63 | AI Hub | Postponed | AI Hub, see Future phase | Future |
| 64 | Not Found (404) (suggested) | Starter owner | `SET-06` | 0 |
| 65 | Access Denied (403) (suggested) | Tareq | `AUTH-06` | 1 |
| 66 | Request for Quotation (suggested) | Marwa | `QUO-03` | 4 |

The 404 route is created in `SET-06`. Page 63 (AI Hub) is a route placeholder only; its content belongs to the postponed AI phase.

---

## Appendix B: Decisions and open questions

### Decided (recorded in this version)

| Decision | Where it is applied |
|---|---|
| Manage Users (52), Manage Companies and company approval UI (53), and Admin Manage Categories (56) belong to Sara. (About Us moved to Nada, see the next row.) Financial Reports (49) belongs to Yaqeen. Resource owners keep their models, services and API operations | Sections 2, 5, 6; `ACC-01`, `COMP-03`, `CAT-02`, `DASH-03` |
| Member-specific pages and components live in `members/<name>/`. Shared services, interfaces, components and configuration stay centralized. Root paths are provisional | Section 5 |
| Three account roles (Customer, Company, Admin). Guest is an unauthenticated visitor. One Company account with selectable business activities | Sections 1, 4, 7; `AUTH-02`, `AUTH-05`, `AUTH-06`, `COMP-01`, `DASH-01` |
| One primary branch per member (`feature/<name>`). Task IDs in commits and pull requests. Task branches only by coordination | Sections 3, 8 |
| Face ID and Fingerprint ID stay with Tareq, subject to feasibility. No raw fingerprints, facial images, templates or sensitive enrolment data in MockAPI | Section 4; `BIO-01` to `BIO-04` |
| MockAPI cannot guarantee atomic stock updates, server-side authorization or prevention of simultaneous conflicting bookings. We use educational client-side validation and document the limits | Section 4; `INV-02`, `RENT-03`, `BOOK-02`, `AUTH-06`, `REL-02` |
| AI implementation and the final visual identity are postponed. All 59 pages and exactly 14 resources are kept | Future phase; Appendix A; section 7 |
| **Page ownership is approved** for all 59 pages (section 2). The repository is named `SmartEvent-Marketplace` | Sections 1, 2; Appendix A; `SET-01` |
| Nada owns all public informational pages (About Us, Contact Us with FAQ) and all Home Page sections. Sara keeps `ContactService`, the `contactMessages` resource, the admin contact inbox, admin content management, administration, dashboards and notifications | Sections 2, 5, 6, 7; `HOME-02`, `CNT-02`, `CNT-01`, `CNT-03`, `ADM-08` |

### Still open

Page ownership is no longer open. The decisions below are technical and stay open for later review; until the team answers, tasks use the proposed default shown.

| # | Question | Proposed default | Affects |
|---|---|---|---|
| 1 | Who is the Starter owner, and do they accept the Phase 0 list? | Name recorded here once confirmed | `SET-01` to `SET-12` |
| 2 | There is no payments resource among the 14. Where is the mock payment stored? | Embedded in `orders` and `rentals` | `ORD-01`, `RENT-01`, `PAY-01` |
| 3 | Where do wishlist, comments, replies and reactions live? | Wishlist in `carts`; comments and reactions in `reviews` with a `kind` field | `CART-01`, `REV-01` |
| 4 | How is a quotation stored: one record with nested offers, or one record per company? | One record with an `offers` array; Marwa decides in `QUO-01` | Phase 4 |
| 5 | Which Face ID and Fingerprint ID approach is feasible, and what (if anything) may be stored? | Decided by the `BIO-01` study | `BIO-01` to `BIO-04`, `INT-02` |
| 6 | Which business activities can a company select, and do they limit what it can add? | Equipment sale, equipment rental, venue, catering and the other service types of the brief; activities only decide which dashboard pages are shown | `COMP-01`, `AUTH-05`, `DASH-01` |
| 7 | Early-return rule: refund, partial refund or nothing? How are days counted? | No refund until the team decides; days = end minus start | `RENT-02`, `RENT-11` |
| 8 | Do pending rental requests reserve stock? | Yes | `RENT-03` |
| 9 | Are sale and rental stock one pool or two? | Two pools | `PROD-01`, `INV-02` |
| 10 | Are venue, catering and service bookings paid with the mock payment? | Request only | `BOOK-03`, `VEN-03`, `CATR-03` |
| 11 | One checkout or two? The brief lists Rental Checkout (12) and Checkout (31) | One checkout component, two entry points | `ORD-03`, `RENT-06` |
| 12 | Must the admin approve each product or service before it goes public? | No; published at once, admin can suspend | `PROD-06`, `SERV-04`, `ADM-02` |
| 13 | Where are photos stored, given MockAPI stores text only? | External image URLs or fixed demo images | `IMG-01` |
| 14 | MockAPI plan limits (resources, records) and exact query syntax | Check before creating resources | Phase 1 |
| 15 | Branch layout: the plan assumes `main` plus `dev` and pull requests into `dev`. Who merges `dev` into `main`? | Decide in `SET-01` | Section 8 |
| 16 | Report formats: charts, tables, file export? | Tiles, one chart, a table | `DASH-02` to `DASH-04`, `ADM-07` |
| 17 | Which AI provider, and how is its key kept safe? | Decided when the AI phase starts | Future phase |
| 18 | Where do FAQ entries and static page text live, so that Sara's content management can edit them? There is no content resource among the 14 | Static data file inside Nada's folder until decided; `ADM-08` waits for the decision | `CNT-02`, `ADM-08` |

