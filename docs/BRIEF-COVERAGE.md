# Brief Coverage

The official project brief decides what the platform must do. This page lists every mandatory requirement of the brief and the tasks in [TASKS.md](../TASKS.md) that build it, so nothing is forgotten. Page-by-page coverage (pages 1 to 59) is in [page coverage](ARCHITECTURE.md#page-coverage).

How to read it: **Task IDs** are the tasks that build the requirement. If a requirement still needs a team decision, the decision number points to the [open decisions](BUSINESS-RULES.md#still-open).

## 1. What each type of user must be able to do (brief, section 3)

The brief names four user types and the team follows them: **Customer**, **Company** (equipment owner), **Service provider** and **Admin** ([decided](BUSINESS-RULES.md#decided)). Companies and service providers register separately, and both wait for admin approval.

### Company, equipment owner (3.1)

| Requirement | Tasks |
|---|---|
| Create a company account with profile details and contact information | `AUTH-05`, `COMP-01`, `COMP-06` |
| Showcase equipment and products they own | `PROD-01`, `PROD-06` |
| Sell, rent, or offer both | `PROD-01`, `PROD-06` |
| Set the sale price and daily or weekly rental prices | `PROD-01`, `PROD-06`, `RENT-02` |
| Specify available quantities and availability periods | `PROD-01`, `INV-01`, `INV-02`, `CAL-01` (where availability periods are stored: decision 28) |
| Define rental, delivery and return terms, security deposit and extra fees | `PROD-01`, `RENT-05`, `RENT-11` |
| Manage purchase and rental orders and track revenue | `ORD-07`, `RENT-10`, `DASH-02`, `DASH-03` |

### Service provider (3.2)

| Requirement | Tasks |
|---|---|
| Create a business profile and showcase services | `COMP-06`, `SERV-01`, `SERV-04` |
| Add descriptions, photos, prices and packages | `SERV-01`, `SERV-04` |
| Define service scope, covered locations and available dates | `SERV-01`, `SERV-04` |
| Receive booking requests, accept or reject them, update the status | `BOOK-05`, `BOOK-01` |
| Show previous work (portfolio) and customer reviews | `COMP-01`, `COMP-05`, `COMP-06`, `REV-02` |
| Gallery of previous work on the profile page | `COMP-01`, `COMP-05`, `COMP-06` |

### Customer (3.3)

| Requirement | Tasks |
|---|---|
| Create an account; browse products, services and companies | `AUTH-04`, `AUTH-05`, `PROD-03`, `SERV-02`, `COMP-04` |
| Search, filter and compare offers and prices | `PROD-02`, `PROD-03`, `PROD-05`, `SRCH-01` |
| Buy products or rent equipment for a period | `CART-02`, `ORD-03`, `RENT-04`, `RENT-06` |
| Book venues and services, order food and catering | `BOOK-03`, `VEN-03`, `CATR-03` |
| Create an event and manage its requirements and budget | `EVT-03`, `EVT-07`, `EVT-08` |
| Complete orders, make mock payments, track orders and bookings | `ORD-03`, `PAY-02`, `ORD-05`, `RENT-08`, `BOOK-04` |
| Add products to the wishlist; rate and review products and services | `WISH-01`, `WISH-02`, `REV-02` |

### Admin (3.4)

| Requirement | Tasks |
|---|---|
| Manage users, companies and service providers | `ACC-01`, `COMP-03` |
| Review accounts: approve or suspend them | `COMP-02`, `COMP-03` |
| Manage products, services, venues and categories | `ADM-02`, `ADM-03`, `CAT-02` |
| Monitor orders, rentals and bookings | `ADM-05`, `ADM-06` |
| Manage platform content, reports and statistics | `ADM-08` (where content is stored: decision 18), `ADM-04`, `ADM-07` |

## 2. What is sold, rented and booked (brief, sections 4 and 6)

The first rows of `categories` come from these lists (`CAT-01`). The service types are the types of `services` (`SERV-01`, `SERV-04`).

| Equipment categories (section 4) | Service types (section 6) |
|---|---|
| Furniture & Venue Setup Equipment | Venue & Space Booking (`VEN-01` to `VEN-03`) |
| Sound & Lighting Equipment | Food & Catering (`CATR-01` to `CATR-03`) |
| Screens & Display Devices | Event Planning & Organization |
| Stages, Platforms & Exhibition Equipment | Decoration & Design |
| Decoration & Styling Equipment | Photography & Media Production |
| Photography & Documentation Equipment | Sound, Lighting & Technical Setup |
| Other Equipment & Supplies | Transport, Delivery & Setup |

## 3. Selling and renting equipment (brief, section 5)

| Requirement | Tasks |
|---|---|
| A product is offered for sale, for rent, or both | `PROD-01`, `PROD-06` |
| The product page shows sale price, rental price, quantity, rental terms and availability dates | `PROD-04`, `RENT-04` |
| To rent, the customer picks start date, end date and quantity, and the total is calculated (10 chairs x 2 JOD x 3 days = 60 JOD) | `RENT-02`, `RENT-04`, `RENT-05` |
| The system checks the quantity for the requested period and stops two customers renting the same equipment on overlapping dates | `RENT-03`, `ORD-03`, `RENT-10` (limits: [MockAPI limitations](BUSINESS-RULES.md#known-limitations-of-mockapi-educational-validation-only)) |
| Order status, rental duration, delivery date and return date are visible to the customer and the company | `RENT-08`, `RENT-09`, `RENT-10`, `ORD-05`, `ORD-06`, `ORD-07` |
| Returning equipment early follows a platform rule | `RENT-11` (the rule itself: decision 7) |

## 4. Other mandatory items of the brief

| Requirement | Tasks |
|---|---|
| Login with Face ID and Fingerprint ID, "as in the previous project" | `BIO-01` to `BIO-04`, `AUTH-04` (if feasible; nothing biometric is stored in MockAPI) |
| Register as customer, company or service provider; company and provider accounts are approved by the admin first | `AUTH-05`, `COMP-02`, `COMP-03`, `AUTH-06` (Waiting for Approval screen) |
| Reviews and ratings for products, companies and services | `REV-01`, `REV-02`, `REV-03`, `REV-06`, `REV-07` |
| Comments, replies, likes and reactions on the product page | `CMT-01`, `REV-04`, `REV-05`, `REV-08` |
| Mock payment only, no real gateway | `PAY-01`, `PAY-02`, `PAY-03` |
| Cart shows rental duration for rented items | `CART-03`, `CART-04` |
| Reports about everything for companies and the admin | `DASH-02`, `DASH-03`, `DASH-04`, `ADM-04`, `ADM-07` |
| Validation on everything (dates, email, quantity and the rest) | `SET-09`, `QA-01` to `QA-07` |
| Contact form (name, email, subject, message) and FAQ | `CNT-01`, `CNT-02`, `CNT-03` |
| Notifications and reminders | `NTF-01` to `NTF-07` |

## 5. AI-powered features (brief, section 8)

The brief lists 31 AI features. The team decided to **postpone** AI implementation ([decided](BUSINESS-RULES.md#decided)), and the final visual identity too. Whether this is accepted by the instructor is decision 31. The full list and what each feature needs is in [postponed AI features](BUSINESS-RULES.md#postponed-ai-features). Features that are ordinary screens are scheduled in the normal phases (for example event management `EVT-06` to `EVT-12`, notifications, basic inventory `INV-01`). The **RFQ & Vendor Bidding System** (feature 22) is postponed until the instructor confirms (decision 4).

## 6. Brief items that still need a decision

| Item | Why | Decision |
|---|---|---|
| Availability periods of equipment | The brief asks for them (3.1, page 7). `PROD-01` names them, but no resource has a field yet | 28 |
| Complete packages that combine equipment and services | The brief's introduction mentions "complete packages"; only services have packages | 29 |
| What happens on early return | The brief asks for a rule but does not give one | 7 |
| Are venue, service and catering bookings paid with the mock payment? | The brief does not say | 10 |
| Where platform content and FAQ text are stored (the admin manages "platform content") | There is no content resource among the 14 | 18 |
| AI and quotations postponed | The brief lists them | 4, 31 |
