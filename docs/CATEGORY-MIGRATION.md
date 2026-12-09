# Service categories: CAT-03 request and sample-data migration plan

Owner of this document: Tareq (Auth and Accounts). The `categories` resource belongs to **Abdallah**. Nothing here writes to it.

## 1. Request to Abdallah (CAT-03): add the Delivery category

**What the account code needs.** The brief defines **eight** service-provider categories. The shared `categories` resource (https://6abb8256b2118ed7abb8cb8f.mockapi.io/api/categories, read-only check, no personal data) currently has seven rows with `kind: "service"`:

| id | slug | name |
|---|---|---|
| 1 | `venue-space-booking` | Venue & Space Booking Services |
| 2 | `food-catering` | Food & Catering Services |
| 3 | `event-planning` | Event Planning & Organization Services |
| 4 | `decoration-design` | Decoration & Design Services |
| 5 | `photography-media` | Photography & Media Production Services |
| 6 | `sound-lighting-technical` | Sound, Lighting & Technical Setup Services |
| 7 | `transport-delivery-setup` | Transport, Delivery & Setup Services |

**Please add one more row** for **Delivery**, independent of row 7 (row 7 is "Transport, Delivery & Setup" and must stay as it is):

| field | proposed value |
|---|---|
| `kind` | `service` |
| `slug` | `delivery` (**please confirm**: the account code assumes this exact slug in `DELIVERY_CATEGORY_SLUG`) |
| `name` | Delivery Services |
| `isActive` | `true` |
| other fields | the same shape as the existing rows (send every field: MockAPI fills missing ones with fake values) |

Do not renumber or reuse an id. Tell Tareq the new id; the app finds the category by slug, not by id.

**Why it matters.** Until the row exists: `CompanyService.listDeliveryProviders()` returns `[]` and the Delivery Partner Directory (`/companies/delivery-partners`, COMP-10) shows "not available yet" (nothing is faked), `AuthService.register()` cannot accept a Delivery provider, and no account can hold the `delivery:manage-own` permission. Delivery orders and contracts are a later phase and are not built.

**If the team prefers another slug**, change `DELIVERY_CATEGORY_SLUG` and the eight-slug list in `core/auth/authorization.models.ts` (one line each) and re-run the tests. Eight slugs and no more: a ninth category is refused.

## 2. Audit of the sample service providers

`docs/sample-data` (`users.json` and `companies.json`). Rule used: a category is assigned only when the company's **own name or description states it**. Otherwise it stays `null` and the account has no category-gated access.

| company | owner | business text | decision |
|---|---|---|---|
| 4 Bloom Wedding Planners | user 8 | "Full-service planners: decoration, flowers, photography, DJ and coordination on the day" | **left `null`.** It lists four services. `event-planning` (3) is the likely primary one, but a provider has exactly one category, so the team must confirm |
| 5 Taste of Jordan Catering | user 9 | "Catering for 20 to 1000 guests with live stations, mansaf and sweets" | **assigned `2` (`food-catering`)**: stated by name and description |
| 6 Pixel Moments Photography | user 10 | "Photography and videography for events" | **assigned `5` (`photography-media`)**: stated by name and description |

Other inconsistencies found (not changed, team decision):
- **Company 2 "Golden Hall Venues & Catering"** (owner user 6, role `company`, type `equipment_company`) offers halls and catering. That is a service business (categories 1 and 2), not an equipment company. Decide: make it a service provider (and pick one category) or keep it as is.
- **Company 3 "Prime Sound & Light"** (pending) offers sound and lighting. Equipment company or provider (category 6)? Its sale/rent activity is not stated, so `equipmentActivity` is `null`. Company 2's activity is `null` for the same reason; company 1 states "rental and sale" so it is `both`.
- An equipment company with `equipmentActivity: null` is not valid for a **new** registration (`CompanyService.create` requires it). The sample rows are only seed data.
- User 10 / company 6 were `pending` / `rejected`. They are now `rejected` / `rejected`, matching the lifecycle.

## 3. Migration plan (nothing is run automatically)

For **sample data** (`docs/sample-data`, then reload MockAPI):
1. Abdallah adds category 8 `delivery` and confirms the slug.
2. The team confirms Bloom's category, and decides on companies 2 and 3 (above).
3. Edit `serviceCategoryId` / `companyType` / `equipmentActivity` in the two JSON files, **keeping `users.serviceCategoryId` and `companies.serviceCategoryId` equal** for each provider.
4. Reload MockAPI companies first, then users (ids must stay `1..n`), as described in `MOCKAPI-USERS-COMPANIES.md`.
5. Check: every `service_provider` has a non-null category that exists, is active and is one of the eight slugs; every `company` has `serviceCategoryId: null`.

For **records that already exist in the live MockAPI** (accounts people registered before categories existed): do **not** bulk-assign. Export the providers with `serviceCategoryId` missing or `null`, ask each owner (or an admin, reading their business profile) to choose one category, then update the user and the company together. A script must be a reviewed dry run first, and must never write to `categories`.

Until a provider has a category, it can sign in and use the pages that are not category-gated; `categoryGuard` and `hasCategory` deny it, and the account cannot become a Delivery provider by accident.
