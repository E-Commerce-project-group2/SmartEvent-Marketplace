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
| `avatar` | String | no | image URL or `''` | header, reviews |
| `role` | String | yes | `customer` `company` `service_provider` `admin` | guards, navigation |
| `status` | String | yes | `pending` `active` `suspended` | guards, Manage Users |
| `statusReason` | String | no | shown to the user when suspended | login message |
| `statusChangedAt` | Date | no | ISO or `null` | Manage Users |
| `statusChangedBy` | String | no | admin `users.id` or `null` | audit |
| `companyId` | String | no | `companies.id` or `null` | seller dashboards |
| `addresses` | Array of Object | yes | see below, `[]` for non customers | My Addresses, checkout |
| `preferences` | Object | yes | see below | profile, language |
| `lastLoginAt` | Date | no | ISO or `null` | Manage Users |

`addresses[]` item: `id` (local, `addr-1`), `label`, `recipientName`, `phone`, `line1`, `line2`, `city`, `governorate`, `postalCode`, `country`, `notes`, `isDefault`. Exactly one default when the array is not empty.

`preferences`: `language` (`en` or `ar`), `currency` (`JOD`), `emailNotifications`, `smsNotifications`, `marketingEmails`, `favoriteCategoryIds` (array of `categories.id`).

**Status rules:** customers register as `active`. Company and provider accounts register as `pending` and become `active` when the admin approves their company. `suspended` blocks sign in with `statusReason`.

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
| `businessTypes` | Array of String | yes, at least 1 | `equipment` `venue` `catering` `services` | filters, register |
| `logo`, `cover` | String | no | image URL | cards, company page |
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

Sample data covers every state: admin; customers (active with addresses, suspended); companies (two approved, one pending); providers (approved, approved but company **suspended**, pending with company **rejected**).

## Needs team approval

- **`service_provider` role.** TASKS.md (SET-05, AUTH-02, COMP-01) defines three roles and says one Company account covers equipment owners and service providers. The code already has a fourth role. The schema supports both: if the team drops `service_provider`, remove it from `UserRole` and use `company` with `businessTypes: ['services']`.
- **Rejected companies.** `AccountStatus` has no `rejected`; the owner keeps `status: 'pending'` and sees the company's `statusReason`. Add `rejected` to `AccountStatus` if the team wants it on the account.
- **`AppUser` still uses `uid`.** AUTH-02 renames it to `firebaseUid`; it is not changed here because `AuthService` and the guards use it. The new `UserRecord` already uses `firebaseUid`.

## How the app uses these resources (AUTH-02, AUTH-03, AUTH-05, COMP-01, COMP-02)

- `MockApiService` (`core/data/mock-api.service.ts`) is the only code that calls MockAPI. A filter with no match answers 404; it returns `[]` / `null`.
- `UserService` and `CompanyService` build complete records, compare filters exactly (MockAPI filters are substring matches) and keep the links consistent. `CompanyService.approve / reject / suspend` append `statusHistory`; approving also activates the owner account.
- `AuthService`: sign in with Firebase, then load the profile by `firebaseUid`. A missing profile is recovered by email, otherwise created as an active customer. Suspended accounts are signed out with the admin's reason. A profile that cannot be loaded signs the user out instead of guessing a role.
- Register creates the Firebase account, the `users` record and (companies and providers) a `pending` company. If any step fails everything created so far is deleted again.
- Company and provider accounts that are not active are sent to `/auth/pending`, which shows the company status and reason and a "Check again" button.
