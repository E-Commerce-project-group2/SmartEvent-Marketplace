# Team Tasks: SmartEvent-Marketplace (Smart Event Planning & E-Commerce)

**Status:** a finished and verified task is struck through with "(done)" in the Task column. Nothing is marked done unless it was verified.
**Size:** **S** small (one component or one small piece of logic), **M** medium (a page or a service with a few cases), **L** large (a page with several states, or logic with many rules), **XL** extra large (a feature spanning several pages or services; it can be split into sub-branches if useful, with team coordination). Size shows complexity, never a deadline. This plan has no dates and no time estimates.
**Reading a task:** the ID goes in every commit message and pull request title, and an ID never changes even if the task moves to another owner. "Needs `ID`" is a dependency. "(page N)" is the page number from the brief. Rules, ownership, architecture, contracts and business rules are in the [documentation](README.md#documentation).

## Read this first

**Source of truth.** The official project brief decides what the platform must do. This file decides who does what. The documents it links to explain the rules.

**Approved decisions** (the whole team agreed; do not change them without approval):
- Exactly 14 MockAPI resources, two per member: `users`, `companies` (Tareq), `products`, `categories` (Abdallah), `orders`, `rentals` (Yaqeen), `services`, `bookings` (Dana), `events`, `comments` (Marwa), `carts`, `reviews` (Nada), `notifications`, `contactMessages` (Sara). `comments` and `reviews` are separate. There is no standalone `payments` resource.
- Four account roles, as in the brief: `customer`, `company` (equipment owner), `service_provider` and `admin`. A guest is a visitor, not a role. Companies and service providers need admin approval before their account is active.
- MockAPI stores the data. Firebase Authentication is used only for login and registration. Payment is a mock.
- AI features and the final visual identity are postponed. Quotations and request for quotation (RFQ) are postponed too, until the instructor confirms.
- Face ID and Fingerprint ID stay with Tareq, if feasible. Biometric data is never stored in MockAPI.
- Page ownership and resource ownership are fixed. Nobody edits another member's files without approval.

**Not decided yet.** The proposals in [open decisions](docs/BUSINESS-RULES.md#still-open) are suggestions. A task may follow the proposed default, but it is not final until the team approves it.

**Where to read more:** [README](README.md) (overview), [CONTRIBUTING](CONTRIBUTING.md) (rules and Git), [AGENTS](AGENTS.md) (AI coding tools), [architecture and page list](docs/ARCHITECTURE.md), [resources and services](docs/API-CONTRACTS.md), [business rules](docs/BUSINESS-RULES.md), [brief coverage](docs/BRIEF-COVERAGE.md).

## Table of contents

- [Phase 0: Project Setup & Shared Foundation](#phase-0-project-setup--shared-foundation)
- [Phase 1: Foundations](#phase-1-foundations)
- [Phase 2: Marketplace & Discovery](#phase-2-marketplace--discovery)
- [Phase 3: Shopping, Rentals & Bookings](#phase-3-shopping-rentals--bookings)
- [Phase 4: Event Management](#phase-4-event-management)
- [Phase 5: Administration & Customer Experience](#phase-5-administration--customer-experience)
- [Phase 6: Integration, Testing & Final Review](#phase-6-integration-testing--final-review)
- [Future phase: AI integration](#future-phase-ai-integration)
- [Continuous tasks (every phase)](#continuous-tasks-every-phase)

## Phase 0: Project Setup & Shared Foundation


**Goal:** A running Angular project with the structure, API access, shared types, routes and reusable parts that every member needs, so that nobody builds these twice. The starter project is prepared separately by one team member; this phase lists what it must contain.

**Phase is done when:** the repository exists with `main` and `dev`; the app builds and runs; every page in [page coverage](docs/ARCHITECTURE.md#page-coverage) has a placeholder route; `ApiService` reads one MockAPI project; shared interfaces, validators and reusable components are merged; all seven members have pulled and created a first branch.

| ID | Who | Task | Size |
|---|---|---|---|
| `SET-01` | Starter owner | Repository setup: GitHub repository `SmartEvent-Marketplace`, `main` and `dev`, the seven member branches (`feature/tareq` to `feature/sara`), `.gitignore`, pull request template, branch rules, invite the seven members | M |
| `SET-02` | Starter owner | Angular project structure: centralized `core/` and `shared/`, one folder per member `members/<name>/` for pages and components, lazy-loaded routes per member folder, path aliases (see [folder ownership](docs/ARCHITECTURE.md#folder-and-file-ownership); paths are provisional) | M |
| `SET-03` | Starter owner | Environment and API configuration: `api.config.ts` with one placeholder base URL per MockAPI project, environment files, no secrets in Git | S |
| `SET-04` | Starter owner | `ApiService`: typed GET, POST, PUT and DELETE over MockAPI, query and pagination helpers, error mapping, loading state, HTTP interceptor. Needs `SET-03` | L |
| `SET-05` | Starter owner | Shared interfaces: `BaseEntity`, `Money`, `Address`, `StatusHistoryEntry`, `PageResult`, `UserRole` (`customer`, `company`, `admin`), status unions, plus the ID and value-format conventions file | M |
| `SET-06` | Starter owner | Routing skeleton: a placeholder route and component for every page in [page coverage](docs/ARCHITECTURE.md#page-coverage), lazy loading, `data.roles` on protected routes, 404 route. Needs `SET-02` (suggested page 64) | L |
| `SET-07` | Starter owner | Public app shell: neutral header, footer and navigation with empty slots for the notification bell and cart badge (no visual identity yet) | M |
| `SET-08` | Starter owner | Reusable components: card, status pill, data table, pagination, filter panel, form-field error, date-range picker, quantity input, rating stars, empty, loading and error states, toast, confirm dialog | XL |
| `SET-09` | Starter owner | Shared validators and formatters: email, phone, required, future date, date range, quantity, JOD money pipe, date pipe | M |
| `SET-10` | Starter owner | Quality setup: lint, formatting, unit-test runner, build script, a check that runs on every pull request | M |
| `SET-11` | Starter owner | Contributor guide: [CONTRIBUTING.md](CONTRIBUTING.md) and [AGENTS.md](AGENTS.md), covering the ownership rules, folder ownership and Git workflow for people and AI coding tools | S |
| `SET-12` | Starter owner | Sample-data convention (`docs/sample-data/<resource>.json`, how to load it into MockAPI, id contract page) and the [limitations section](docs/BUSINESS-RULES.md#known-limitations-of-mockapi-educational-validation-only) that owners fill in | S |


## Phase 1: Foundations


**Goal:** Sign-in, accounts, companies, roles and the data layer for all 14 MockAPI resources. Every owner creates their own two resources with sample data and publishes their service and interfaces, so other phases can work in parallel.

**Phase is done when:** a customer, a company and a service provider can register and sign in; companies and service providers wait for approval and the admin can approve them; guards block the wrong roles; all 14 resources exist with their interfaces, services and sample data; `NotificationService` is merged; both dashboard layouts exist; the Face ID and Fingerprint ID feasibility decision is written and approved (and implemented or replaced by a recorded fallback).

| ID | Who | Task | Size |
|---|---|---|---|
| `AUTH-01` | Tareq | Firebase Authentication integration: `AuthService` (register, sign in, sign out, password reset email, auth state). Firebase is used for login and registration only. Needs `SET-03` | L |
| ~~`AUTH-02`~~ (done) | Tareq | `users` interface, `UserService` (including a status-update method used by Manage Users), MockAPI resource and sample data (customers, company owners, service providers, one admin). Roles are `customer`, `company`, `service_provider`, `admin`; fix the `status` values for everyone. Needs `SET-05` | M |
| `AUTH-03` | Tareq | Session linking: load the `users` profile by `firebaseUid` after sign-in, recover a missing profile, block suspended accounts, expose current user and role. Needs `AUTH-01`, `AUTH-02` | M |
| `AUTH-04` | Tareq | Login page with validation, clear error messages and redirect by role (customer, company, service provider, admin). Biometric buttons stay hidden until `BIO-02` or `BIO-03` is merged. Needs `AUTH-03` (page 36) | M |
| `AUTH-05` | Tareq | Register page: the user picks an account type (customer, company or service provider) and fills the matching form with validation. A company or service provider describes its business and selects its business types (equipment, venue, catering, services). Creates `users` and, for companies and service providers, a pending `companies` record, then notifies the admins. Needs `AUTH-03`, `COMP-01`, `NTF-02` (page 37) | L |
| `AUTH-06` | Tareq | Guards for the four account roles (Customer, Company, Service provider, Admin) and an approved-company guard, wired to `data.roles`; guests are unauthenticated visitors, not a role. Access Denied (403) and Waiting for Approval screens. Client-side only, see section 4. Needs `AUTH-03` (suggested pages 60, 65) | M |
| `AUTH-07` | Tareq | Reset Password page using the Firebase reset email (suggested page 61) | S |
| ~~`COMP-01`~~ (done) | Tareq | `companies` interface, `CompanyService`, resource and sample data: approved, pending and rejected companies, selectable business types (equipment, venue, catering, services), owned by a company or service provider account, gallery and portfolio arrays | M |
| `COMP-02` | Tareq | Company approval API in `CompanyService`: statuses pending, approved, rejected, suspended, reason text, approve, reject and suspend methods, helper that hides non-approved companies from public lists. The admin page by Sara calls these methods. Needs `COMP-01` | M |
| `COMP-03` | Sara | Manage Companies and the company approval UI: review queue, details, approve, reject or suspend with a reason. Consumes `CompanyService`, builds no service of its own. Needs `COMP-02`, `AUTH-06`, `ADM-01` (page 53) | L |
| `ACC-01` | Sara | Manage Users: list, search, filter by role, suspend and reactivate accounts. Consumes `UserService`. Needs `AUTH-02`, `AUTH-06`, `ADM-01` (page 52) | M |
| ~~`BIO-01`~~ (done) | Tareq | Feasibility study for Face ID and Fingerprint ID. Firebase Authentication is not assumed to support them. Cover: WebAuthn passkeys, in-browser face recognition, how a biometric login maps to the Firebase uid, where data is kept, privacy, device support, fallback. Rule: raw fingerprints, facial images, biometric templates and any sensitive enrolment data are never stored in MockAPI; the decision states exactly what, if anything, is stored. Deliver a short written decision and a working prototype, approved by the team before `BIO-02` and `BIO-03` start | M |
| `BIO-02` | Tareq | Fingerprint ID: implement the option approved in `BIO-01` for enrolment, sign-in and removal, with email and password as fallback. No fingerprint data in MockAPI. If `BIO-01` finds it not feasible, record the reason and the fallback instead. Needs `BIO-01` | L |
| `BIO-03` | Tareq | Face ID: implement the option approved in `BIO-01` for enrolment and sign-in, state liveness limits, keep the fallback. No facial images or templates in MockAPI. If not feasible, record the reason and the fallback instead. Needs `BIO-01` | XL |
| `CAT-01` | Abdallah | `categories` interface, `CategoryService` (including create, update and deactivate methods used by the Manage Categories page), resource and sample data: the 7 equipment categories, the service types, venues and catering | M |
| `PROD-01` | Abdallah | `products` interface, `ProductService`, resource and sample data: sale, rent or both, sale price and daily and weekly rental prices, available quantities, availability periods (where they are stored is open decision 28), separate sale and rental stock, rental terms, condition, images, specifications | L |
| `IMG-01` | Abdallah | Image handling decision (external image URLs or fixed demo images) and an image-URL form field, added to `shared/` with the Starter owner's approval | S |
| `PROD-02` | Abdallah | `SearchService` contract: text, category, company, price range, offer type, location and sort, with client-side filtering helpers. Needs `PROD-01` | M |
| `ORD-01` | Yaqeen | `orders` interface, `OrderService`, resource and sample data: items with snapshots, price breakdown, delivery, status history, embedded mock payment | M |
| `RENT-01` | Yaqeen | `rentals` interface, `RentalService`, resource and sample data: one product per record, period, price breakdown, deposit, delivery and return dates, status history, embedded mock payment | M |
| `RENT-02` | Yaqeen | `PricingService`: `rentalDays`, `rentalCost` (quantity x price x days, weekly rate, delivery fee, deposit) and order totals, with unit tests including the brief example 10 x 2 JOD x 3 days = 60 JOD | M |
| `PAY-01` | Yaqeen | Mock payment model: method, card brand, last 4 digits, status, `transactionRef`. No real gateway; a full card number or CVV is never stored | S |
| `SERV-01` | Dana | `services` interface, `ServiceCatalogService`, resource and sample data covering all service types, venues (capacity, amenities, address) and catering (menu, price per person, minimum guests) | L |
| `BOOK-01` | Dana | `bookings` interface, `BookingService`, resource and sample data for venue, catering and service bookings with status history | M |
| `EVT-01` | Marwa | `events` interface, `EventService`, resource and sample data: requirements, budget, schedule, tasks and team arrays | M |
| `CMT-01` | Marwa | `comments` interface, `CommentService`, MockAPI resource and sample data | M |
| `CART-01` | Nada | `carts` interface, resource and sample data: buy lines, rent lines with dates, and the wishlist list if approved (see [open decisions](docs/BUSINESS-RULES.md#still-open)) | M |
| `REV-01` | Nada | `reviews` interface, `ReviewService` data layer, resource and sample data: ratings, written reviews and company replies | M |
| `CART-02` | Nada | `CartService` logic: add, update, remove, rent lines with dates, guest cart in local storage merged at login, cart count. Needs `CART-01`, `AUTH-03` | L |
| `NTF-01` | Sara | `notifications` interface, resource and sample data | M |
| `NTF-02` | Sara | `NotificationService` stub, published first: `notifyUser`, `notifyRole`, `markRead`, `unreadCount`. Others only call it. Needs `NTF-01` | M |
| `CNT-01` | Sara | `contactMessages` interface, `ContactService`, resource and sample data | S |
| `DASH-01` | Sara | Company and service provider dashboard layout: sidebar entries for pages 41 to 50 shown by role (company: equipment pages; service provider: services, bookings and calendar pages), router outlet. Needs `AUTH-06`, `COMP-01` | M |
| `ADM-01` | Sara | Admin dashboard layout: sidebar, router outlet, entries for pages 51 to 59, admin guard. Needs `AUTH-06` | M |


## Phase 2: Marketplace & Discovery


**Goal:** Everything a visitor needs to find and judge equipment, services, venues, catering and companies, plus the seller pages that create that catalog.

**Phase is done when:** the home page, products, product details, compare, search, companies, services, venues and catering pages open and show sample data; companies and providers can add and edit their listings; `AvailabilityService` passes its unit tests.

| ID | Who | Task | Size |
|---|---|---|---|
| `ACC-02` | Tareq | My Profile: personal info, contact details, password change, summary of own bookings, rentals and purchases (links). Needs `AUTH-03` (page 38) | M |
| `ACC-03` | Tareq | My Addresses: add, edit, delete and set a default address and event location. Needs `AUTH-03` (page 39) | M |
| ~~`COMP-04`~~ (done) | Tareq | Companies Listing with logo, cover, business type, location, counts and rating. Needs `COMP-02` (page 4) | M |
| ~~`COMP-05`~~ (done) | Tareq | Company Profile: contacts, location, products for sale and rent, services, packages, gallery, past work, a working Reviews tab (`ensemble-review-panel`, average rating, written reviews) - live-checked, no longer a stub. Needs `COMP-04`, `PROD-01`, `SERV-01` (page 5) | L |
| `COMP-06` | Tareq | Company Profile Management: edit name, logo, description, contacts, location, gallery and portfolio (page 50) | M |
| `COMP-09` | Tareq | Dynamic business profile: the category-specific answers given at registration are shown on the public profile and editable by the owner, for all eight categories and for equipment activity. Unit-tested; the signed-in edit page was not run against a real owner account yet (Phase 08) | M |
| ~~`COMP-10`~~ (unblocked) | Tareq | Delivery Partner Directory (`/companies/delivery-partners`): approved providers of the independent Delivery category only. Built and tested; `CAT-03` (Abdallah) is done - the Delivery category row exists (id 15) and two companies are approved in it (Swift Event Logistics, North Route Delivery), so the page now lists real providers instead of its "not available yet" state | S |
| ~~`SRCH-03`~~ (done) | Tareq | Add companies to Advanced Search as a provider for `SearchService`. Needs `PROD-02` | S |
| `PROD-03` | Abdallah | Products Listing grid (photo, name, company, price, offer type, rating, availability) with filters by category, price, location, company, sale or rent, rating, date. Needs `PROD-02` (page 6) | L |
| `PROD-04` | Abdallah | Product Details: photos, description, company, condition, specifications, sale and rental prices, stock, rental terms, availability dates, similar products, with slots for reviews and comments (stubs), wishlist toggle (stub), add to cart and the rent panel. Needs `PROD-01`, `CART-02` (page 7) | L |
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
| `HOME-01` | Nada | Home Page: navigation, platform overview, search bar, categories, products for sale and rent, venues, services, catering, packages, most requested, featured companies, offers, contact links. The reviews block is a stub and the AI section a static placeholder (see Documented stubs) (page 1) | XL |
| `HOME-02` | Nada | About Us page: platform overview, goals, user types, products and services, how buying and renting works, the role of AI (page 2) | S |
| `HOME-03` | Nada | Wire the home sections to real data and hide anything from non-approved companies. Needs `HOME-01`, `COMP-02`, `PROD-03` | M |
| `RENT-03` | Yaqeen | `AvailabilityService`: for every day of a request, stock for rent minus reserved quantity; pending requests count as reserved if approved by the team. Educational client-side check only: it cannot stop two simultaneous requests, so document that in [limitations section](docs/BUSINESS-RULES.md#known-limitations-of-mockapi-educational-validation-only). Pure function with unit tests, no UI. Needs `RENT-01` | L |
| `RENT-04` | Yaqeen | Rent panel component for Product Details: start date, end date, quantity, live price, availability message. Needs `RENT-02`, `RENT-03` | M |
| `ORD-02` | Yaqeen | Order and rental status lifecycle: constants, allowed transitions, `statusHistory` helper | S |
| `EVT-02` | Marwa | Event helpers: event types, budget categories, requirement checklist templates, date helpers | S |
| `NTF-03` | Sara | Notification bell and dropdown component with unread count and polling. Needs `NTF-02`, `SET-07` | M |
| `NTF-04` | Sara | Notifications Center page with filters and mark as read. Needs `NTF-02` (suggested page 62) | M |


## Phase 3: Shopping, Rentals & Bookings


**Goal:** The money and request flows: cart, wishlist, checkout, mock payment, purchase orders, rentals with availability checks, and service, venue and catering bookings, with the company side that handles them. Create Event and My Events are placed here because they only need Phase 1 data and let checkout and bookings store an `eventId`.

**Phase is done when:** a customer can buy, rent and book from start to finish; two customers cannot rent the same stock on overlapping dates; companies can accept, reject and update requests; stock and calendars stay consistent; admins can review products and services.

| ID | Who | Task | Size |
|---|---|---|---|
| `AUTH-08` | Tareq | Role-aware navigation: header menu and account dropdown for a logged-out visitor and for the Customer, Company, Service provider and Admin roles. Needs `AUTH-06`, `SET-07` | M |
| `ACC-04` | Tareq | Account settings: change password and email through Firebase from My Profile. Needs `ACC-02` | S |
| `COMP-07` | Tareq | Enforce company status everywhere: suspended companies are hidden from listings and cannot receive new requests; owners of other resources call the helper from `COMP-02` | M |
| `INV-01` | Abdallah | Inventory Management: available, sold and rented quantities, approved orders never exceed stock. Needs `ORD-01`, `RENT-01`, `INV-02` (page 44) | L |
| `INV-02` | Abdallah | `StockService`: reduce and restore sale stock, read rental stock, low-stock flag. MockAPI cannot make a stock update atomic; re-read before writing and document the limit in [limitations section](docs/BUSINESS-RULES.md#known-limitations-of-mockapi-educational-validation-only). Needs `PROD-01` | M |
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
| `BOOK-02` | Dana | `BookingAvailabilityService`: date and time overlap, provider blocked dates, lead time, capacity checks. Educational client-side check; it cannot prevent two simultaneous conflicting bookings, so document that in [limitations section](docs/BUSINESS-RULES.md#known-limitations-of-mockapi-educational-validation-only). Unit tests, no UI. Needs `BOOK-01` | L |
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


## Phase 4: Event Management


**Goal:** The event workspace: requirements, budget, schedule, tasks and collaboration, linked to the orders, rentals and bookings built in Phase 3.

**Phase is done when:** a customer can plan an event, link items from the catalog to each requirement, see budget spent from linked records and invite collaborators.

| ID | Who | Task | Size |
|---|---|---|---|
| ~~`ACC-05`~~ (done) | Tareq | User lookup by email for inviting event collaborators. Needs `AUTH-02` | S |
| ~~`COMP-08`~~ (done) | Tareq | Company search by category and city, used by Companies Listing and Advanced Search. Needs `COMP-02` | S |
| `PROD-08` | Abdallah | Item picker component: search products and categories inside a dialog, used by event requirements. Needs `PROD-02` | M |
| `ORD-08` | Yaqeen | Event linking for orders and rentals: store `eventId`, `getByEvent`, event line in checkout. Needs `EVT-05` | M |
| `BOOK-07` | Dana | Event linking for bookings: store `eventId`, `getByEvent`, chosen venue becomes the event venue. Needs `EVT-05` | M |
| `EVT-06` | Marwa | Event Details: facts, venue, rented equipment, services, catering, budget and all linked orders, rentals and bookings. Needs `ORD-08`, `BOOK-07` (page 28) | L |
| `EVT-07` | Marwa | Event Requirements: checklist of needs, search items, link a product, rental or booking to each row. Needs `PROD-08`, `EVT-05` (page 29) | XL |
| `EVT-08` | Marwa | Event budget: planned amounts per category, spent calculated from linked records, over-budget warning. Needs `EVT-06` | L |
| `EVT-09` | Marwa | Event schedule: add, edit and order sessions, speakers and breaks. Manual only; the AI generator is postponed | M |
| `EVT-10` | Marwa | Event tasks: checklist with assignee, status and due date. Needs `EVT-06` | M |
| `EVT-11` | Marwa | Collaboration: invite team members, roles (owner, editor, viewer), permissions, shared view. Needs `ACC-05`, `EVT-10` | L |
| `EVT-12` | Marwa | Multi-event overview: switch between events and see each event's totals. Needs `EVT-04` | S |
| `CART-06` | Nada | Add to cart from event requirements, with `eventId` kept on each line. Needs `EVT-07`, `CART-02` | M |
| `NTF-06` | Sara | Notification triggers for events and collaborator invites through `NotificationService`. Needs `NTF-05` | S |


## Phase 5: Administration & Customer Experience


**Goal:** Dashboards and reports for companies and admins, review, rating and comment features, notifications and reminders, the contact page and FAQ.

**Phase is done when:** company, service provider and admin dashboards show correct figures from sample data; reviews, ratings, comments, replies and reactions work and update averages; notifications arrive for the agreed events; the contact page and admin inbox work.

| ID | Who | Task | Size |
|---|---|---|---|
| ~~`ACC-06`~~ (done) | Tareq | Notification triggers for account and company decisions (approved, rejected, suspended). Needs `NTF-05` | S |
| ~~`SEC-02`~~ (done) | Tareq | AI permission context: `AuthorizationService.aiContext()` re-reads the account and company from the API, returns null for signed-out, suspended, unapproved or unconfirmable accounts, carries no token, uid or admin power, and is re-checked before every tool. Browser-level only (Phase 09) | S |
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
| `REV-04` | Nada | Comments and replies as threads on product and service pages. Consumes `CommentService` from `CMT-01` and builds no service of its own. Needs `CMT-01` | L |
| `REV-05` | Nada | Likes and reactions on comments, saved through `CommentService`. Needs `REV-04` | M |
| `REV-06` | Nada | My Reviews: view, edit and delete own reviews. Needs `REV-02` (page 40) | M |
| `REV-07` | Nada | Company reply to a review. Needs `REV-02` | S |
| `REV-08` | Nada | Moderation API for admin: hide or restore a review, and a comment through `CommentService`. Needs `CMT-01` | S |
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


## Phase 6: Integration, Testing & Final Review


**Goal:** Prove that the modules work together: permissions, validation, error handling, responsive behavior, navigation, business logic and a clean final build.

**Phase is done when:** every item in the [Final integration checklist](CONTRIBUTING.md#final-integration-checklist) is ticked, all 59 pages open for the right roles, and the production build passes with zero errors and zero warnings.

| ID | Who | Task | Size |
|---|---|---|---|
| `INT-01` | Tareq | Permission test: every route as a logged-out visitor and as Customer, Company, Service provider and Admin, across account statuses, including Access Denied and Waiting for Approval. Record in [limitations section](docs/BUSINESS-RULES.md#known-limitations-of-mockapi-educational-validation-only) that guards are client-side only | L |
| `INT-02` | Tareq | Authentication edge cases: orphan Firebase account, suspended user, session expiry, biometric fallback | M |
| `INT-03` | Abdallah | Catalog end to end with sample data: listing, details, compare, search, pagination, hidden non-approved companies | M |
| `INT-04` | Yaqeen | Business-logic tests: rental cost, availability, checkout failure and retry, deposit, refund, status lifecycles | L |
| `INT-05` | Dana | Booking conflict tests and calendar consistency across equipment, services and venues; confirm the limits of client-side checks are documented | M |
| `INT-06` | Marwa | Event integration: event to requirements to cart or booking to linked records | L |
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

## Future phase: AI integration

**Goal:** document the AI features of the brief without building them yet. AI implementation is postponed and is not assigned to any member. The final visual identity is postponed too.

**Phase is done when:** the team approves the AI scope and assigns owners. Until then do not start these features and do not create tasks for them. The feature list and requirements are in the [postponed AI features](docs/BUSINESS-RULES.md#postponed-ai-features).

**Postponed: quotations and request for quotation (RFQ).** This feature is moved to this phase, pending the instructor's confirmation. There is no `quotations` resource among the 14, and suggested page 66 (Request for Quotation) is not built. Nobody starts these items now. The former tasks keep their IDs and owners for when the feature resumes:

- `QUO-02` (Marwa): Quotation lifecycle and rules: statuses, who sees what, expiry rule, status helpers. Requires a team decision on where RFQs and offers will be stored.
- `QUO-03` (Marwa): Create a request for quotation from event requirements and send it to several companies. Needs `COMP-08`, `EVT-07`, `QUO-02` (suggested page 66).
- `QUO-04` (Marwa): Company side: quotation inbox and form to submit an offer, in the company dashboard. Needs `QUO-03`, `DASH-01`.
- `QUO-05` (Marwa): Customer side: compare offers, negotiate notes, accept one and turn it into an order or booking. Needs `QUO-04`, `ORD-03`, `BOOK-03`.
- `QUO-06` (Marwa): Quotation notifications and expiry handling. Needs `NTF-05`.

## Continuous tasks (every phase)

| ID | Who | Task |
|---|---|---|
| `REVIEW-01` | Every member | Review pull requests that touch your files, usually within the same working day |
| `SYNC-01` | Every member | Keep your sample data and interfaces in step with what you changed; announce contract changes in the team chat before merging |
| `DOC-01` | Starter owner | Keep [folder ownership](docs/ARCHITECTURE.md#folder-and-file-ownership) and [page coverage](docs/ARCHITECTURE.md#page-coverage) up to date when folders or routes change |

## Tareq final audit (Phase 10)

One status per task, from what was actually run. "Not Fully Verified" means built and unit-tested here but not run against real Firebase or a signed-in browser. All authorization is browser-level; MockAPI has no server-side security.

| ID | Task | Status | Remaining requirement and dependency |
|---|---|---|---|
| `AUTH-01` | Firebase Authentication integration | Implemented but Not Fully Verified | Real Firebase run (docs/FIREBASE-VERIFICATION.md checklist) needs a team-approved test project and account. |
| `AUTH-02` | `users` contract and `UserService` | Completed and Verified | None. |
| `AUTH-03` | Session linking and restore | Implemented but Not Fully Verified | Real Firebase session restore and expiry not run. |
| `AUTH-04` | Login page and role redirect | Implemented but Not Fully Verified | Real sign-in not run; logged-in browser pass needs an authorized test account. |
| `AUTH-05` | Register page | Implemented but Not Fully Verified | Real Firebase registration and verification email not run. |
| `AUTH-06` | Route guards, Access Denied, Waiting for Approval | Implemented but Not Fully Verified | Logged-out redirects checked in the browser; role-by-role browser pass needs test accounts. |
| `AUTH-07` | Reset password | Implemented but Not Fully Verified | No real reset email sent. |
| `AUTH-08` | Role-aware navigation | Implemented but Not Fully Verified | Menu rules unit-tested; per-role browser view needs test accounts. |
| `AUTH-09` | Category-specific registration | Completed and Verified | All eight categories work; CAT-03 (Abdallah) is done, and two Delivery-category companies are registered and approved live. |
| `AUTH-10` | Category access guard | Partially Implemented | `categoryGuard` exists and is tested; now applied to the Delivery category's own routes (service-provider.module.ts, local commit, not yet pushed); other members' category routes still need it added. |
| `AUTH-11` | Dynamic role routing | Partially Implemented | Role dashboards work; category-specific dashboards need other members' routes. |
| `COMP-01` | `companies` contract and `CompanyService` | Completed and Verified | None. |
| `COMP-02` | Company approval API | Implemented but Not Fully Verified | Admin screens belong to Sara and were not checked. |
| `COMP-04` | Companies Listing | Completed and Verified | None. |
| `COMP-05` | Company Profile | Completed and Verified | None. |
| `COMP-06` | Company Profile Management | Implemented but Not Fully Verified | Validation and ownership unit-tested; saving as a signed-in owner not run. |
| `COMP-07` | Company status enforcement | Implemented but Not Fully Verified | Own lists and AI enforce it; other owners' pages must call the helper. |
| `COMP-08` | Company search | Completed and Verified | None. |
| `COMP-09` | Dynamic business profile | Implemented but Not Fully Verified | Unit-tested for all eight categories; owner edit page not run signed in. |
| `COMP-10` | Delivery Partner Directory | Completed and Verified | CAT-03 is done; live-checked, the page lists the two approved Delivery providers. |
| `SRCH-03` | Companies in Advanced Search | Completed and Verified | `searchProvider` ready and called from `SearchService.searchAll()` (confirmed in code, `da90719`). |
| `ACC-02` | My Profile | Implemented but Not Fully Verified | Logged-in browser pass not run. |
| `ACC-03` | My Addresses | Implemented but Not Fully Verified | Logged-in browser pass not run; unit-tested. |
| `ACC-04` | Change password and email | Implemented but Not Fully Verified | Real Firebase re-authentication and change not run. |
| `ACC-05` | User lookup for invitations | Completed and Verified | None. |
| `ACC-06` | Account and company notifications | Completed and Verified | Notifications are MockAPI records; account rejection has no notification type (Sara's contract). |
| `BIO-01` | Biometric feasibility study | Completed and Verified | None. |
| `BIO-02` | Fingerprint ID | Partially Implemented | Device unlock and fallback work; secure biometric login needs a server that verifies passkeys. |
| `BIO-03` | Face ID | Implemented but Not Fully Verified | Browser camera Face ID switched on by Tareq (team approval still pending), with a local JSON face file. No liveness check: a photo can pass; it only unlocks the session saved on this device. Not tested on a real camera. |
| `BIO-04` | Biometric settings | Implemented but Not Fully Verified | Needs a real device and a signed-in account. |
| `SEC-01` | Ownership and isolation | Blocked by External Dependency | Browser-level only; real isolation needs an API that checks the caller. |
| `SEC-02` | AI permission context | Completed and Verified | Browser-level, not server-side. |
| `AI-CORE-01` | Gateway (Ollama and ComfyUI) | Completed and Verified | Live suite on this machine. |
| `AI-CORE-02` | Agent and tools | Completed and Verified | None. |
| `AI-CORE-03` | Knowledge search (RAG) | Completed and Verified | None. |
| `AI-CORE-04` | Vision | Completed and Verified | None. |
| `AI-CORE-05` | Image generation | Completed and Verified | None. |
| `AI-CORE-06` | Memory | Completed and Verified | None. |
| `AI-CORE-07` | AI security | Completed and Verified | None. |
| `AI-CORE-08` | Validation of AI output | Completed and Verified | None. |
| `AI-CORE-09` | Team integration contract (capabilities) | Completed and Verified | None. |
| `AI-CORE-10` | Performance and documentation | Completed and Verified | Timings are from this one machine. |
| `INT-01` | Route permission testing | Implemented but Not Fully Verified | Route table and guards tested; logged-in role runs need test accounts. |
| `INT-02` | Authentication edge cases | Implemented but Not Fully Verified | All cases tested with fakes; nothing against real Firebase. |
| `INT-09` | Role and category testing | Implemented but Not Fully Verified | Four roles and eight categories tested; Delivery category row missing (CAT-03). |
| `QA-01` | Validation and error handling | Implemented but Not Fully Verified | Reviewed and tested; signed-in pages not run in a browser. |
| `QA-08` | Responsive testing | Partially Implemented | Public pages checked at 375, 768 and desktop; protected pages need an authorized test account. |

Totals: 20 Completed and Verified, 19 Implemented but Not Fully Verified, 4 Partially Implemented, 4 Blocked by External Dependency, 0 Not Implemented (47 tasks).

## Final DFD gap closure (2026-12-09, uncommitted)

Decisions 7, 10, 18, 28, 29, the delivery fee payer and the REV-10 quality score were **approved by Tariq** (not recorded as team or instructor approval; see [BUSINESS-RULES](docs/BUSINESS-RULES.md#decided)). Owner approvals for the files touched were relayed by Tariq. No task below is marked done: none was walked through in a browser with signed-in accounts.

| Task / cycle | Owner of the affected files | Status | What is left |
|---|---|---|---|
| `RENT-11` early return (Decision 7, O32) | Yaqeen | Implemented but Not Fully Verified | Unit-tested (D7, O32); return and date change not run signed in. |
| `BOOK-03` service payment (Decision 10, SP14) | Dana, Yaqeen (master order) | Implemented but Not Fully Verified | Unit-tested (SP14); pay flow not run signed in. |
| `ADM-08` / `CNT-02` FAQ (Decision 18, AD51) | Sara, Nada | Blocked by External Dependency | The `faq` MockAPI collection must be created (EXTERNAL-ACTIVATION §7). |
| `CAL-01` / `RENT-03` availability with buffers (Decision 28, ED04) | Yaqeen, Abdallah, Dana | Implemented but Not Fully Verified | Unit-tested (ED04, D28). |
| Mixed packages (Decision 29, C14) | Abdallah, Yaqeen | Partially Implemented | Mixed checkout and package customization work; a stored combined equipment+service package is not built. |
| Delivery fee payer (`DEL-01`, `CART-08`) | Tariq (`core/integration`) | Implemented but Not Fully Verified | Two approved Delivery providers now exist (Swift Event Logistics, North Route Delivery) with live contracts and shipments (EXTERNAL-ACTIVATION §6); a full signed-in checkout pass showing the delivery quote has not been run. |
| `REV-10` supplier quality (O44) | Tariq (`core/integration`), Sara (admin page) | Implemented but Not Fully Verified | Shows "Insufficient data" until the `disputes` collection exists. |
| Access log (AD10) | Tariq | Implemented but Not Fully Verified | Unit-tested; real sign-ins not run. |
| Provider feasibility (SP33), concept exchange (SP38) | Dana | Implemented but Not Fully Verified | Unit-tested; not run signed in. |
| Exchange rates (C46) | Starter owner (`environments/`, `shared/`) | Implemented but Not Fully Verified | Live endpoint checked; currency picker not run in a browser. |
| ComfyUI images (C22, C23, O08, SP07) | Tariq (AI) | Completed and Verified | Live suite on this machine with SDXL. |
| Passkey (C02, `BIO-02`) | Tariq | Blocked by External Dependency | Identity Platform + OIDC provider (EXTERNAL-ACTIVATION §4). |
| Disputes (AD27), AI audit (AD46) | Tariq | Blocked by External Dependency | `disputes` and `aiAudit` collections. |
