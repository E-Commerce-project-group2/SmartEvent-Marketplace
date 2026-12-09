# MockAPI project 1: `users` and `companies` (owner: Tareq)

Source of truth for the TypeScript types: [`user-company.models.ts`](../Angular-Project/src/app/core/data/user-company.models.ts).
Sample data to load: [`sample-data/users.json`](sample-data/users.json) and [`sample-data/companies.json`](sample-data/companies.json).

## Rules for both resources

- `id` is a string created by MockAPI. Every foreign key is one of those ids as a **string**.
- Dates are ISO 8601 UTC strings. Money is a number in JOD. Text that is empty is `''`, a missing link is `null`.
- Roles, statuses, business types and governorates come from fixed unions in the models file. No page invents a value.
- Firebase stores only the login. Role, status and profile live in `users`. No password, no biometric data, no card data in MockAPI.
- MockAPI cannot enforce uniqueness or relations. `UserService` and `CompanyService` check `email`, `firebaseUid` and `slug` before every POST and keep the links below consistent.
- Guards and status checks are client side only (educational limit, record it in the limitations section).

## Relations

```
users.companyId  ->  companies.id         (only role company / service_provider, otherwise null)
companies.ownerUserId  ->  users.id       (the owner; reciprocal with users.companyId)
companies.ownerFirebaseUid                (same owner by Firebase uid, used to recover a missing profile)
users.statusChangedBy / companies.reviewedBy / statusHistory[].byUserId  ->  users.id of the admin
```

## `users`

| Field | MockAPI type | Required | Values / format | Used by |
|---|---|---|---|---|
| `id` | auto | auto | string | everything |
| `createdAt` | Date | auto | ISO | Manage Users |
| `updatedAt` | Date | yes | ISO, set on every PUT | Manage Users |
| `firebaseUid` | String | yes, unique | Firebase uid | AUTH-03 session link |
| `email` | String | yes, unique | lowercase | login, ACC-05 lookup |
| `emailVerified` | Boolean | yes | | profile |
| `name` | String | yes | 2-60 chars | header, orders, reviews |
| `phone` | String | no | `+9627XXXXXXXX` or `''` | checkout, profile |
| `avatar` | String | no | image URL, a picture uploaded at registration (`data:image/jpeg;base64,...`, at most 200,000 characters) or `''` | header, reviews |
| `role` | String | yes | `customer` `company` `service_provider` `admin` | guards, navigation |
| `status` | String | yes | `pending` `active` `rejected` `suspended` | guards, Manage Users |
| `statusReason` | String | no | shown to the user when rejected or suspended | login message, status page |
| `statusChangedAt` | Date | no | ISO or `null` | Manage Users |
| `statusChangedBy` | String | no | admin `users.id` or `null` | audit |
| `companyId` | String | no | `companies.id` or `null` | seller dashboards |
| `addresses` | Array of Object | yes | see below, `[]` for non customers | My Addresses, checkout |
| `preferences` | Object | yes | see below | profile, language |
| `lastLoginAt` | Date | no | ISO or `null` | Manage Users |

`addresses[]` item: `id` (local, `addr-1`), `label`, `recipientName`, `phone`, `line1`, `line2`, `city`, `governorate`, `postalCode`, `country`, `notes`, `isDefault`. Exactly one default when the array is not empty.

`preferences`: `language` (`en` or `ar`), `currency` (`JOD`), `emailNotifications`, `smsNotifications`, `marketingEmails`, `favoriteCategoryIds` (array of `categories.id`).

**Status rules:** customers register as `active`. Company and provider accounts register as `pending` and become `active` when the admin approves their company. `rejected` is its own state (never stored as `suspended`): the owner of a rejected company is `rejected` with the same reason; a rejected seller can sign in only to read the decision on `/auth/pending`, a rejected customer cannot sign in. `suspended` blocks sign in with `statusReason`. Allowed moves: `pending` to `active` or `rejected`; `active` to `suspended`; `suspended` to `active`; `rejected` to `pending` (reopen) or `active` (overturn, needs a reason). `needs_correction` is prepared but **not approved**, so it is not a valid value. Full rules: [AUTHORIZATION.md](AUTHORIZATION.md).

## `companies`

| Field | MockAPI type | Required | Values / format | Used by |
|---|---|---|---|---|
| `id` | auto | auto | string | everything |
| `createdAt`, `updatedAt` | Date | yes | ISO | admin |
| `ownerUserId` | String | yes | `users.id` | dashboards |
| `ownerFirebaseUid` | String | yes | Firebase uid | profile recovery |
| `name` | String | yes | 2-80 chars | cards, listing |
| `slug` | String | yes, unique | lowercase-with-dashes | URLs |
| `legalName` | String | no | | admin review |
| `tagline` | String | no | one line, max 100 | cards |
| `description` | String | yes | | company page |
| `companyType` | String | yes | `equipment_company` or `service_provider` | permissions, listings |
| `serviceCategoryId` | String | no | exactly one `categories.id` for a service provider, else `null` | Delivery directory, category dashboards |
| `equipmentActivity` | String | no | `sale`, `rent` or `both` for an equipment company, else `null` | equipment pages |
| `businessTypes` | Array of String | yes, at least 1 | `equipment` `venue` `catering` `services` | filters, register |
| `logo`, `cover` | String | no | image URL or a picture uploaded at registration (`data:image/jpeg;base64,...`, at most 200,000 characters) | cards, company page |
| `gallery` | Array of String | no | image URLs | company page |
| `portfolio` | Array of Object | no | `id`, `title`, `description`, `image`, `eventType`, `year` | company page |
| `contact` | Object | yes | `email`, `phone`, `whatsapp`, `website` | company page, orders |
| `social` | Object | no | `instagram`, `facebook`, `tiktok` | company page |
| `address` | Object | yes | `line1`, `city`, `governorate`, `country`, `lat`, `lng` | listing, map, delivery |
| `serviceAreas` | Array of String | yes | governorates | search filters, delivery check |
| `workingHours` | Array of Object | yes | 7 items: `day`, `open`, `close`, `closed` | company page, booking |
| `foundedYear` | Number | no | or `null` | company page |
| `commercialRegistrationNo` | String | no | | admin review |
| `taxNumber` | String | no | | financial reports |
| `offersDelivery` | Boolean | yes | | checkout |
| `languages` | Array of String | yes | `en` `ar` | company page |
| `status` | String | yes | `pending` `approved` `rejected` `suspended` | approval, COMP-07 |
| `statusReason` | String | no | required text when rejected or suspended | owner notice |
| `statusHistory` | Array of Object | yes | `status`, `reason`, `byUserId`, `at`; append only | admin |
| `reviewedBy`, `reviewedAt` | String / Date | no | admin id / ISO or `null` | admin |
| `featured` | Boolean | yes | admin only | home page |
| `rating` | Number | yes | 0-5 | listing, sorting |
| `reviewCount` | Number | yes | | listing |
| `serviceScope` | String | no | proposed (Phase 02), provider only; may be missing on older rows | company page |
| `specializationCategoryIds` | Array of String | no | proposed (Phase 02), equipment company only: `categories.id` of kind product | company page, search |
| `categoryProfile` | Object | no | proposed (Phase 02), provider only: answers to the category questions | category dashboards, company page |

**Status rules:** a new company is `pending` with one history entry. Approve, reject and suspend always append a history entry and set `reviewedBy`, `reviewedAt` and `statusReason`; reject and suspend require a reason. Only `approved` companies appear in public lists or receive requests (`isPubliclyVisible`). Counts of products, services and orders are **not stored** here: they are derived from the other resources.

## Live project (created on mockapi.io)

Base URL: `https://6b150c83aa93651fbc361e95.mockapi.io` with the resources `/users` (18 fields) and `/companies` (33 fields), created with exactly the fields and types above (String, Number, Boolean, Date, Array, Object). Both are empty until the sample data is loaded.

Behaviour checked against the live endpoint (test records were deleted afterwards):

- **A POST that omits a field gets a fake value** (`"status": "status 1"`, `"reviewCount": 17`, `"social": {}`). Every POST must send **all** fields. Build the body with `newUserDefaults()` / `newCompanyDefaults()` and then override.
- Arrays and objects are stored exactly as sent (nested objects, arrays of objects, `null`), and ISO date strings are kept as strings. Only fields MockAPI generates itself (`createdAt` and `updatedAt` when you omit them) come back as Unix seconds, so always send both as ISO strings.
- `PUT` is a partial merge: sending `{ "status": "suspended" }` changes only that field. Still send `updatedAt` with it.
- Unknown extra fields are also stored, so a typo in a field name creates a new field instead of failing. Use the interfaces, not raw objects.
- The free plan limits the number of resources and does not allow the JSON "object template" or custom endpoints, which is why nested shapes are validated by the TypeScript interfaces only, not by MockAPI.

## Loading the sample data

1. The two resources already exist (see above); skip creating them.
2. **Done:** `node scripts/seed-firebase-users.mjs` (run from `Angular-Project`) created the 10 demo Firebase accounts and wrote the real uids into `firebaseUid` and `ownerFirebaseUid` in the sample files. All demo accounts share one demo password (the script default, or `SEED_PASSWORD`). Never reuse it for a real account.
3. POST `companies.json` first, then `users.json` (each array item as one POST). Ids are assigned in order `1..n`, which keeps `companyId` and `ownerUserId` valid. Use a fresh resource so the ids start at 1.

Sample data covers every state: admin; customers (active with addresses, suspended); companies (two approved, one pending); providers (approved, approved but company **suspended**, **rejected** with its company). Service providers have a `serviceCategoryId` only where their own business text states the category (Taste of Jordan Catering: `2`, Pixel Moments Photography: `5`); Bloom Wedding Planners is `null` until the team confirms (see [CATEGORY-MIGRATION.md](CATEGORY-MIGRATION.md)).

## Needs team approval

- **`service_provider` role.** TASKS.md (SET-05, AUTH-02, COMP-01) defines three roles and says one Company account covers equipment owners and service providers. The code already has a fourth role. The schema supports both: if the team drops `service_provider`, remove it from `UserRole` and use `company` with `businessTypes: ['services']`.
- **`needs_correction`.** The admin DFD (AD07) mentions a correction-required status. It is prepared in `core/auth/account-lifecycle.ts` (switch `NEEDS_CORRECTION_ENABLED`, currently `false`) but not active until the team approves it.
- **`AppUser` still uses `uid`.** AUTH-02 renames it to `firebaseUid`; it is not changed here because `AuthService` and the guards use it. The new `UserRecord` already uses `firebaseUid`.

## How the app uses these resources (AUTH-02, AUTH-03, AUTH-05, COMP-01, COMP-02)

- `MockApiService` (`core/data/mock-api.service.ts`) is the only code that calls MockAPI. A filter with no match answers 404; it returns `[]` / `null`.
- `UserService` and `CompanyService` build complete records, compare filters exactly (MockAPI filters are substring matches) and keep the links consistent. `CompanyService.approve / reject / suspend / reopen / reinstate` check the move, append `statusHistory` and keep the owner account in step (approved -> active, rejected -> rejected). The administrator is the signed-in account, re-read from the API.
- `AuthService`: sign in with Firebase, then load the profile by `firebaseUid`. A missing profile is created as an active customer only when no profile uses that email; a profile with the same email but another Firebase login is refused (never re-linked by email). Suspended accounts are signed out with the admin's reason. A profile that cannot be loaded signs the user out instead of guessing a role.
- Register creates the Firebase account, the `users` record and (companies and providers) a `pending` company. If any step fails everything created so far is deleted again. The wizard, the fields and the three proposed `companies` fields are described in [REGISTRATION.md](REGISTRATION.md).
- Company and provider accounts that are pending or rejected are sent to `/auth/pending`, which shows the company status and reason and a "Check again" button.

## Company directory, profile and search (Phase 08: COMP-04, 05, 06, 08, 09, 10, SRCH-03)

Rules live in `core/data/company-directory.ts`; `CompanyService` calls them. Everything here is browser-side; MockAPI neither validates nor authorizes.

- **Listing and search (`searchPublic`)**: approved companies only. Filters: text, `companyType` (equipment company or service provider), `categoryId` (a real `categories.id`), `activity` (sale, rent; "both" matches either), `businessType`, governorate (home or covered), city. Old rows without `companyType` are normalised (`normalizeCompany`): equipment-only business types mean equipment company, nothing else is invented.
- **Profile**: shows type, real category name, equipment activity, service scope and the category answers (labels from `CATEGORY_FIELDS`). Products (equipment companies) and services with their packages (providers) are read from `ProductService` / `ServiceCatalogService`, published only; reviews from `ReviewService.byTarget('company', id)`. An empty or failed source shows an honest message, never invented data.
- **Owner edit (`updateOwnProfile`)**: same ownership and status checks as before, plus `validateProfilePatch`: image links (http/https, logo required), contact formats, governorates, working hours, lengths, and the registration rules for the category answers. A bad value is refused with 400 and nothing is written. Type, category, activity, status, rating and owner stay read-only (403). `serviceScope`, `categoryProfile` and `specializationCategoryIds` are now owner-editable.
- **Delivery directory**: `listDeliveryProviders(filters)` uses the real `delivery` category id and returns service providers only. While the row does not exist (CAT-03) it returns `[]` and the page says "not available yet"; Transportation & Setup is never substituted. No contracts, fleets or shipments.
- **SRCH-03**: `CompanyService.searchProvider.search(query)` returns `CompanySearchHit[]` (public fields and a `/companies/<slug>` link; no price, since a company has none). Abdallah's `SearchService` can call it; none of his files were changed. The Advanced Search page already lists companies through `searchPublic`.
- Pictures stay https links (no approved upload API).

