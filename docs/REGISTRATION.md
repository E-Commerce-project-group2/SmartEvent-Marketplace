# Registration and onboarding (AUTH-05, AUTH-09)

Owner: Tariq (Auth & Accounts). Phase 02. Builds on [AUTHORIZATION.md](AUTHORIZATION.md) (Phase 01): the same `AuthService`, `UserService`, `CompanyService`, `AuthorizationService` and account lifecycle. Nothing was rebuilt.

## What a visitor can register

Exactly three public account types: **Customer**, **Equipment Company**, **Service Provider**. Admin is never offered, never accepted (`PUBLIC_ACCOUNT_TYPES` in `core/auth/registration.models.ts`), and there is no Company Manager, Department Manager or Delivery role. Delivery is one of the eight Service Provider categories, not a role.

## The wizard (`/auth/register`)

| Type | Steps |
|---|---|
| Customer (4) | Account type, Your details, Profile (optional), Review |
| Equipment company (5) | Account type, Account owner, Business, Equipment, Review |
| Service provider (6) | Account type, Account owner, Category, Business, Services, Review |

- Continue validates only the current step; Back keeps every answer; the progress bar lets you go back, never forward past an unchecked step.
- On Create account the **whole** request is validated again (`validateRegistration`) in the page and a third time inside `AuthService.register()`.
- Answers are kept in `sessionStorage` (`se.register.draft.v1`) so a refresh does not lose them. **Passwords are never written there** (`sanitizeDraft` removes `password`, `confirm` and tokens at any depth). A restored wizard goes back to the account step and asks for the password again. The draft is deleted after a successful registration.
- Pictures are **links** (`https://...`). There is no approved media-upload API, so nothing is uploaded and no upload is simulated. `isAcceptableImageFile` (type and 2 MB size) is ready for the day an upload API exists.

## Fields and rules

All rules live in `core/auth/registration.models.ts` and are shared by the wizard and the service.

**Account (everyone):** full name 2-60 characters; email (`name@domain.tld`, max 120); Jordanian mobile (07X, normalised to `+9627XXXXXXXX`); password at least 8 characters with a letter and a number (Firebase itself needs 6); confirmation must match.
**Customer optional:** profile picture link; first address (street 5-120, city, governorate; all or none). More addresses later in My Addresses.
**Business (company and provider):** business name 2-80; business email; business phone (Jordan mobile or landline, `+962...`); governorate; city; address 5-120; description 20-500; logo link (required); cover link (optional).
**Equipment company:** activity `sale`, `rent` or `both` (required); equipment specialisations (optional, up to 10 active `product` categories from the shared catalog). No products, prices, deposits, stock or quantities at registration.
**Service provider:** exactly one service category (below); service scope 10-300; at least one covered governorate; the category questions.

### The eight categories

The wizard shows all eight. Each one maps to a **real row** of the shared `categories` resource (`kind: service`, active) by its agreed slug. Ids are never hard-coded. A category without a row is shown as "Not available yet" and cannot be chosen.

**Delivery (CAT-03) is currently not in the API** (the live resource has seven service rows). Result: the Delivery card is disabled, `validateRegistration` rejects a Delivery request (`company.serviceCategoryId`), and category 7 (Transportation & Setup) is never used as a substitute. When Abdallah adds the row with slug `delivery`, the card becomes selectable with no code change.

| Category | Questions asked (required **\***) |
|---|---|
| Venue & Space Booking | venue type\*, general guest capacity, facilities summary\* |
| Food & Catering | cuisines\*, catering service types\*, general service capacity |
| Event Planning & Organization | supported event types\*, planning specialisations\*, organisation scope\* |
| Decoration & Design | decoration styles\*, design specialisations\*, indoor / outdoor scope\* |
| Photography & Media | photography specialisations\*, video and media services, supported event types\* |
| Sound, Lighting & Technical Setup | technical specialisations\*, sound services, lighting services, installation and operation\* |
| Transportation & Setup | event setup capabilities\*, assembly and dismantling scope\*, supported equipment types\* |
| Delivery | supported cargo types\*, outbound delivery capabilities\*, rental return collection\* (coverage areas = covered locations) |

Covered locations are asked for every provider (it is the brief's "covered locations" and "delivery coverage areas"). Menus, prices, packages, calendars, fleets, contracts, bookings and inventories are **not** asked: they belong to the dashboards of the people who own them.

## Execution (`AuthService.register`)

1. One registration at a time (`auth/registration-in-progress` for a second call; the page also ignores a second click).
2. Validate everything against the live category list. A failure creates nothing anywhere.
3. Refuse an email that already has a profile (no linking, no overwrite) before Firebase is touched.
4. Create the Firebase account, then the `users` row. **Role, status and category are set by the service from the validated account type**: customer `active`, business `pending`. They are never read from the request, and the request is rejected if it carries `status`, `role`, `companyId`, owner ids, `featured`, `rating` and so on.
5. Business: create the linked `companies` row (`pending`, one history entry), then link `users.companyId`.
6. Send the verification email (best effort; the verification page can resend).
7. Sign the person in locally and notify the admins (`NotificationService.notifyRole('admin', 'account_review', ...)`, link `/dashboard/admin/companies`). A notification that fails is logged and ignored; it never undoes a finished registration.
8. Any failure in steps 3-6 removes everything created so far (company, profile, Firebase account) and signs out. The person gets an error, never a success, and the same request can simply be sent again.

## Navigation after registering

`/auth/register` → `/auth/verify-email` (new). Protected routes (`authGuard`, `roleGuard`, `categoryGuard`) send an unverified email there first. After verification:

| Account | Lands on |
|---|---|
| Customer (active) | `/` (home); `returnUrl` honoured |
| Equipment company, pending | `/auth/pending` (waiting for approval) → `/dashboard/company` once approved |
| Service provider, pending | `/auth/pending` → `/dashboard/service-provider` once approved |
| Rejected business | `/auth/pending`, which shows the decision and reason; no business feature opens |
| Suspended | cannot sign in (Phase 01) |

Email verification and admin approval are separate: verifying never approves, and a business cannot approve itself (`setStatus`/`approve` require the signed-in **admin**, read from the API).

## Data contract

`users`: unchanged. A customer may now be created with `avatar` and one `addresses` entry (id `addr-1`, label Home, `isDefault: true`).

`companies`: three **optional, proposed** fields were added to `CompanyRecord`. They are not part of an approved shared schema; older rows do not have them, so readers must fall back (`?? ''`, `?? []`, `?? {}`). Add them to the live MockAPI resource only after the team agrees (an unknown field is simply accepted by MockAPI, but the Company Profile owners need to know).

| Field | Type | Meaning |
|---|---|---|
| `serviceScope` | String | provider: what the business covers |
| `specializationCategoryIds` | Array of String | equipment company: `categories.id` (kind product) it specialises in |
| `categoryProfile` | Object | provider: answers to the category questions (keys in `CATEGORY_FIELDS`) |

Mapped to existing fields: business email/phone → `contact`; city/address → `address`; covered locations → `serviceAreas`; logo/cover → `logo`/`cover`; description → `description`; `companyType`, `serviceCategoryId`, `equipmentActivity`, `businessTypes` as before (`businessTypes` is **derived** from the type and category, e.g. Food & Catering → `catering`, Venue → `venue`, other providers → `services`, equipment company → `equipment`).

Not collected and not invented: gallery and portfolio (the Company Profile page, COMP-01, already edits them), products, services and packages (company and provider dashboards), reviews (REV). The profile can already display company, contact, specialisation, products, services, portfolio and reviews because those live in their own resources and link by `companyId`.

## Frontend validation is not authorization

Everything above runs in the browser. It keeps honest users on the rules and stops a tampered client **inside this app**. **MockAPI has no authentication**: anyone who knows its URL can write any value straight to `users` or `companies`, including `role`, `status` and `companyId`. Real enforcement needs a server that verifies the Firebase ID token; until the team adds one, treat every client-side rule (including the guards) as UI behaviour, not security. See [AUTHORIZATION.md](AUTHORIZATION.md).

## AI and biometrics boundary

Registration is deterministic: no AI call, no model decides a role, category or approval. `AuthorizationService.aiContext()` is unchanged and still returns `null` for an account that is not active and approved, and never contains a password, token or biometric value. No biometric is collected here. The existing enrolment step (`/auth/enroll`) is untouched and still follows verification; Phase 05 owns BIO-01 to BIO-04.

## Tests

From `Angular-Project`: `node src/app/core/auth/tests/run.mjs` (Firebase and MockAPI are in-memory fakes; no network, no real account). Phase 02 added `registration.spec.ts` (rules), `wizard.spec.ts` (the wizard component), `flow.spec.ts` (guards, landing, verification page) and Phase 02 cases in `auth-service.spec.ts`. These do **not** verify real Firebase or the visual layout; see [FIREBASE-VERIFICATION.md](FIREBASE-VERIFICATION.md).

## Open items

1. **CAT-03 (Abdallah):** add the `delivery` category row; Delivery registration is blocked until then.
2. **Team approval** of the three new optional `companies` fields and of the category question lists (they are proposals).
3. **Media upload API:** until one is approved, pictures are links.
4. **Sara's admin screens** should show the new application (`account_review` notification) and the extra profile fields.
5. **Server-side enforcement** (token-verifying API) for role, status and ownership.
6. **Real Firebase run** of the manual checklist in FIREBASE-VERIFICATION.md (steps 1 to 4 and 16 to 20 cover registration).
