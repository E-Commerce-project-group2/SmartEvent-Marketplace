# Architecture

How the project is built and who owns which files. Contracts are in [API-CONTRACTS.md](API-CONTRACTS.md), business logic in [BUSINESS-RULES.md](BUSINESS-RULES.md), team rules in [CONTRIBUTING.md](../CONTRIBUTING.md).

## Technology and structure

"Source" says where each rule comes from. **Proposed** rules are suggestions that the team confirms in Phase 0; they are not final until then.

| Agreement | Source |
|---|---|
| Angular app, MockAPI for data, Firebase Authentication only for login and registration. No other Firebase product | Brief |
| Shared services, interfaces, components and configuration are centralized (`core/`, `shared/`). Member-specific pages and components live in `members/<name>/` | Team decision |
| AI implementation and the final visual identity are postponed | Team decision |
| Exactly 14 MockAPI resources ([MockAPI resource ownership](API-CONTRACTS.md#mockapi-resource-ownership)) and the 59 pages of the brief | Team decision |

## Folder and file ownership

One owner per file, always. **The exact root paths are provisional** until the starter project (Phase 0) is available; the Starter owner updates this table in `SET-02` and `DOC-01`. The layout itself is open decision 27 in [BUSINESS-RULES](BUSINESS-RULES.md#still-open).

Two rules shape the layout:

- **Centralized:** shared services, interfaces, components and configuration stay in `core/` and `shared/`, so nothing is duplicated. A resource's model and service files are in `core/`, and the resource owner is responsible for them.
- **Per member:** pages and components that belong to one member live in `members/<name>/`, in a subfolder per feature. Each member also keeps a routes file there, which the root routes load lazily.

| Owner | Pages and components (inside `src/app/members/<name>/`) | Models and services in `core/` that they own |
|---|---|---|
| **Tareq** (`members/tareq/`) | `auth/` (login, register, reset password, waiting for approval, access denied), `account/` (profile, addresses, settings, biometric settings), `companies/` (listing, profile), `company-profile/` (page 50), `biometrics/` | `core/auth/` (`AuthService`, guards), `models/user.model.ts`, `company.model.ts`, `services/user.service.ts`, `company.service.ts` |
| **Abdallah** (`members/abdallah/`) | `products/` (listing, details, compare, item picker), `search/`, `seller-products/` (page 42), `seller-inventory/` (page 44) | `models/product.model.ts`, `category.model.ts`, `services/product.service.ts`, `category.service.ts`, `stock.service.ts`, `search.service.ts` |
| **Yaqeen** (`members/yaqeen/`) | `orders/` (checkout, payment, confirmation, my orders, order details), `rentals/` (rental details, rental checkout, confirmation, my rentals, rental details, rent panel), `seller-orders/` (page 48), `seller-rentals/` (page 43), `financial-reports/` (page 49) | `models/order.model.ts`, `rental.model.ts`, `payment.model.ts`, `services/order.service.ts`, `rental.service.ts`, `payment.service.ts`, `pricing.service.ts`, `availability.service.ts` |
| **Dana** (`members/dana/`) | `services/`, `venues/`, `catering/`, `bookings/`, `seller-services/` (page 45), `seller-bookings/` (page 46), `seller-calendar/` (page 47) | `models/service.model.ts`, `booking.model.ts`, `services/service-catalog.service.ts`, `booking.service.ts`, `booking-availability.service.ts` |
| **Marwa** (`members/marwa/`) | `events/` | `models/event.model.ts`, `comment.model.ts`, `services/event.service.ts`, `comment.service.ts` |
| **Nada** (`members/nada/`) | `home/` (page 1, all Home Page sections), `about/` (page 2), `contact/` (page 3, Contact Us and FAQ), `cart/` (page 30), `wishlist/` (page 9), `reviews/` (review, comment and reaction components, My Reviews page 40) | `models/cart.model.ts`, `review.model.ts`, `services/cart.service.ts`, `wishlist.service.ts`, `review.service.ts` |
| **Sara** (`members/sara/`) | `notifications/` (bell, center), `seller-dashboard/` (page 41), `dashboard-layouts/` (company and admin layouts), `admin/` (dashboard 51, users 52, companies 53, products 54, services 55, categories 56, orders 57, bookings 58, reports 59, contact messages inbox, content management) | `models/notification.model.ts`, `contact-message.model.ts`, `services/notification.service.ts`, `contact.service.ts`, `report.service.ts` |
| **Starter owner** | Root files (`app.config`, `app.routes`, `angular.json`, `package.json`, lint and CI config), `core/api/`, `core/config/`, `environments/`, `shared/` (components, validators, pipes, base interfaces), `layouts/public-layout/`, `docs/` | `ApiService`, `api.config.ts`, shared base interfaces |

Notes:

- A page that sits in someone else's menu (for example Sara's company dashboard pages, or the admin pages) is still owned by the member whose folder it is in. The menu owner only links to it.
- Shared files nobody edits without asking the Starter owner: root config, `core/api/`, `core/config/`, `shared/`.
- When a page needs another member's component (for example a rent panel inside Product Details), the page owner leaves a slot and the component owner supplies it in their own folder.
- Comment threads and reactions (components in Nada's `reviews/` folder) call `CommentService`, which belongs to Marwa. Nobody copies it.
- A page owner **consumes** services. Sara's admin pages call `CompanyService`, `UserService` and `CategoryService`; Yaqeen's Financial Reports calls `ReportService`, `OrderService` and the booking statistics. Nobody copies a service or its logic into a page.

## Page coverage

All 59 pages of the brief, plus suggested support pages (60 and above). "Phase" is where the page is built. "Access" says who may open the page: it is a **proposal** for the route guards (`AUTH-06`, `INT-01`). It follows the brief (company dashboard for companies, admin pages for admins) and the usual rules for the rest. Guards only hide pages; they are not real security (see the [limitations](BUSINESS-RULES.md#known-limitations-of-mockapi-educational-validation-only)). A company and a service provider each see the dashboard pages of their role.

| Page | Name | Who | Task | Phase | Access (proposed) |
|---|---|---|---|---|---|
| 1 | Home Page | Nada | `HOME-01` | 2 | Everyone |
| 2 | About Us | Nada | `HOME-02` | 2 | Everyone |
| 3 | Contact Us | Nada | `CNT-02` | 5 | Everyone |
| 4 | Companies Listing | Tareq | `COMP-04` | 2 | Everyone |
| 5 | Company Profile | Tareq | `COMP-05` | 2 | Everyone |
| 6 | Products Listing | Abdallah | `PROD-03` | 2 | Everyone |
| 7 | Product Details | Abdallah | `PROD-04` | 2 | Everyone |
| 8 | Compare Products | Abdallah | `PROD-05` | 2 | Visitors and customers |
| 9 | Wishlist | Nada | `WISH-02` | 3 | Customer |
| 10 | Advanced Search | Abdallah | `SRCH-01` | 2 | Everyone |
| 11 | Rental Details | Yaqeen | `RENT-05` | 3 | Customer |
| 12 | Rental Checkout | Yaqeen | `RENT-06` | 3 | Customer |
| 13 | Rental Confirmation | Yaqeen | `RENT-07` | 3 | Customer |
| 14 | My Rentals | Yaqeen | `RENT-08` | 3 | Customer |
| 15 | Rental Order Details | Yaqeen | `RENT-09` | 3 | Customer |
| 16 | Services Listing | Dana | `SERV-02` | 2 | Everyone |
| 17 | Service Details | Dana | `SERV-03` | 2 | Everyone |
| 18 | Service Booking | Dana | `BOOK-03` | 3 | Customer |
| 19 | My Bookings | Dana | `BOOK-04` | 3 | Customer |
| 20 | Venues Listing | Dana | `VEN-01` | 2 | Everyone |
| 21 | Venue Details | Dana | `VEN-02` | 2 | Everyone |
| 22 | Venue Booking | Dana | `VEN-03` | 3 | Customer |
| 23 | Catering Listing | Dana | `CATR-01` | 2 | Everyone |
| 24 | Catering Details | Dana | `CATR-02` | 2 | Everyone |
| 25 | Catering Booking | Dana | `CATR-03` | 3 | Customer |
| 26 | Create Event | Marwa | `EVT-03` | 3 | Customer |
| 27 | My Events | Marwa | `EVT-04` | 3 | Customer |
| 28 | Event Details | Marwa | `EVT-06` | 4 | Customer |
| 29 | Event Requirements | Marwa | `EVT-07` | 4 | Customer |
| 30 | Shopping Cart | Nada | `CART-03` | 3 | Customer |
| 31 | Checkout | Yaqeen | `ORD-03` | 3 | Customer |
| 32 | Payment | Yaqeen | `PAY-02` | 3 | Customer |
| 33 | Order Confirmation | Yaqeen | `ORD-04` | 3 | Customer |
| 34 | My Orders | Yaqeen | `ORD-05` | 3 | Customer |
| 35 | Order Details | Yaqeen | `ORD-06` | 3 | Customer |
| 36 | Login | Tareq | `AUTH-04` | 1 | Visitor only |
| 37 | Register | Tareq | `AUTH-05` | 1 | Visitor only |
| 38 | My Profile | Tareq | `ACC-02` | 2 | Signed in |
| 39 | My Addresses | Tareq | `ACC-03` | 2 | Customer |
| 40 | My Reviews | Nada | `REV-06` | 5 | Customer |
| 41 | Dashboard Home | Sara | `DASH-02` | 5 | Company or service provider |
| 42 | Manage Products | Abdallah | `PROD-06` | 2 | Company |
| 43 | Manage Rentals | Yaqeen | `RENT-10` | 3 | Company |
| 44 | Inventory Management | Abdallah | `INV-01` | 3 | Company |
| 45 | Manage Services | Dana | `SERV-04` | 2 | Service provider |
| 46 | Manage Bookings | Dana | `BOOK-05` | 3 | Service provider |
| 47 | Availability Calendar | Dana | `CAL-01` | 3 | Company or service provider |
| 48 | Manage Orders | Yaqeen | `ORD-07` | 3 | Company |
| 49 | Financial Reports | Yaqeen | `DASH-03` | 5 | Company or service provider |
| 50 | Company Profile Management | Tareq | `COMP-06` | 2 | Company or service provider |
| 51 | Admin Dashboard Home | Sara | `ADM-04` | 5 | Admin |
| 52 | Manage Users | Sara | `ACC-01` | 1 | Admin |
| 53 | Manage Companies | Sara | `COMP-03` | 1 | Admin |
| 54 | Manage Products (Admin) | Sara | `ADM-02` | 3 | Admin |
| 55 | Manage Services & Venues | Sara | `ADM-03` | 3 | Admin |
| 56 | Manage Categories | Sara | `CAT-02` | 2 | Admin |
| 57 | Manage Orders & Rentals | Sara | `ADM-05` | 5 | Admin |
| 58 | Manage Bookings (Admin) | Sara | `ADM-06` | 5 | Admin |
| 59 | Reports & Analytics | Sara | `ADM-07` | 5 | Admin |
| 60 | Waiting for Approval (suggested) | Tareq | `AUTH-06` | 1 | Company or service provider |
| 61 | Reset Password (suggested) | Tareq | `AUTH-07` | 1 | Visitor only |
| 62 | Notifications Center (suggested) | Sara | `NTF-04` | 2 | Signed in |
| 63 | AI Hub | Postponed | AI Hub, see Future phase | Future | Visitors and customers |
| 64 | Not Found (404) (suggested) | Starter owner | `SET-06` | 0 | Everyone |
| 65 | Access Denied (403) (suggested) | Tareq | `AUTH-06` | 1 | Everyone |
| 66 | Request for Quotation (suggested) | Postponed | Quotations and RFQ, see Future phase | Future | Postponed |

The 404 route is created in `SET-06`. Page 63 (AI Hub) is a route placeholder only; its content belongs to the postponed AI phase. Page 66 is postponed together with the quotations and RFQ feature, pending the instructor's confirmation.

## Why the phases are in this order

| Phase | Goal | Why this order |
|---|---|---|
| **0. Project setup & shared foundation** | Repository, Angular structure, API access, shared types and components | Everyone depends on it |
| **1. Foundations** | Authentication, accounts, companies, roles, guards, the data layer and sample data for all 14 resources, notification service | Unlocks everything and lets owners work in parallel |
| **2. Marketplace & discovery** | Home, products, categories, companies, search, services, venues, catering, seller listing pages | Needs Phase 1 data and roles |
| **3. Shopping, rentals & bookings** | Cart, wishlist, checkout, mock payment, orders, rentals, bookings, delivery and returns, create event | Needs the catalog from Phase 2 |
| **4. Event management** | Requirements, budget, schedule, tasks, collaboration, links to orders, rentals, bookings | Needs the transactions from Phase 3 |
| **5. Administration & customer experience** | Dashboards, reports, reviews, comments, notifications, contact, FAQ | Needs real data from earlier phases |
| **6. Integration, testing & final review** | Cross-module tests, validation, responsive, permissions, final build | Last, needs everything |
| **Future: AI integration** | The AI features of the brief | Postponed, not assigned |

The demo data from Phase 1 is what makes parallel work possible: a person building Phase 2 pages does not wait for another person's Phase 3 pages.
