# Roles, permissions and approval (Phase 04: AUTH-06, AUTH-08, AUTH-10, COMP-02, COMP-07, SEC-01)

**Browser-level only.** Guards, menus, service checks and the AI context decide what the app SHOWS and ATTEMPTS. MockAPI
has no authentication, so anyone who knows its address can read or change any record directly, whatever this app does.
Nothing below is server-side authorization or real data isolation ([AUTHORIZATION.md](AUTHORIZATION.md#limits-read-first)).

## Status

| Task | Status |
|---|---|
| AUTH-06 Guards, Access Denied, Waiting for Approval | Implemented but Not Fully Verified |
| AUTH-08 Role/status-aware navigation | Implemented but Not Fully Verified (no per-category menu: no category routes exist) |
| AUTH-10 Category access, eight categories | Implemented but Not Fully Verified; guard not applied to any route: Blocked by External Dependency (Sara) |
| COMP-02 Approval contract | Implemented but Not Fully Verified (admin screens by Sara not changed or checked) |
| COMP-07 Status enforced consistently | Partially: enforced in AuthService, guards, navigation, CompanyService, UserService, AuthorizationService and AI; other members' services are not gated (see Integration requirements) |
| SEC-01 Ownership and isolation | Browser-level only. Server-side isolation: Blocked by External Dependency (needs a real API) |

`TASKS.md` is not changed: a task is struck through only after it is verified (real Firebase run, real API).

## What changed in this phase
- **The business counts, not only the person.** A company suspension does not suspend its owner, so before this phase an
  owner with an `active` account and a suspended company could still open its dashboard. `AuthService.effectiveStatus()`
  now combines both (most restrictive wins). `hasRole()`, `isAwaitingApproval()` and `isRejected()` use it, so every
  guard and every service that calls them follows. The company status is read at sign in and on each revalidation.
- **Unverifiable means closed.** Two separate rules:
  - *Routes* (display only): if the API has not confirmed the account for 5 minutes, administrator and business routes
    redirect to Access Denied (`verifiedRecently()`). Within those 5 minutes a page may still open from the cached
    session. The session is kept; customer routes are not affected.
  - *Writes* never use that grace period or the cached session. Every sensitive write re-reads the account from the API
    and stops if it cannot: own profile and addresses (`UserService.updateProfile`), company profile
    (`updateOwnProfile`), every admin decision, and `AuthorizationService.requireFresh(permission)` for other owners.
    API down, record missing or reassigned, account or company not active, or permission missing all throw (403) and
    nothing is written.
- **CompanyService** (COMP-02): `approve`, `reject`, `suspend`, `reinstate` and `reopen` all accept `expectedVersion`; the
  contract interface lists `reopen`. Profile edits now require an *approved* company (pending was allowed before).
- **Navigation:** the account menu shows the reason (waiting, not approved, business suspended, verify your email); an
  unverified account sees only the verification link; cart and events links hide until verified.
- **Landing:** a business with a suspended company goes to `/auth/pending`; the pending page redirects only when the
  effective status is active (no redirect loop).

## Approval contract (CompanyService, used by Sara's Manage Companies page)

| Method | Valid from | To | Reason |
|---|---|---|---|
| `approve` | pending, rejected, suspended | approved | required when overturning a rejection |
| `reject` | pending | rejected | required |
| `suspend` | approved | suspended | required |
| `reinstate` | suspended | approved | no |
| `reopen` | rejected | pending | no |
| `requestCorrection` | - | - | refused (501): "Needs Correction" is not approved by the team |

Every decision: the actor is the signed-in account, re-read from the API, and must be an active administrator (a claimed
id that differs is refused); the history entry records actor, reason and time; `expectedVersion` (the `updatedAt` the
administrator saw) refuses a stale screen. The owner account follows (approved to active, rejected to rejected, reopened
to pending). The history is not a tamper-proof audit trail. Sara's pages currently call `setStatus` without
`expectedVersion`, so stale-screen protection is available but not used by them yet.

## Where status is enforced

| Place | Uses |
|---|---|
| Route guards (`authGuard`, `roleGuard`, `categoryGuard`) | `AuthService` (effective status, verification, recent confirmation) |
| Navigation | `AuthService` |
| `CompanyService.updateOwnProfile`, admin decisions, `UserService` | fresh read from the API per call |
| Central AI | `AuthorizationService.aiContext()` (fresh); a suspended business gets no assistant; the AI has no approve/role tool and `canMutateAccounts` is always false |
| Other members' services (products, services, bookings, orders, ...) | **not changed by this phase.** They should call `AuthService.hasRole()` (now status-aware) or `AuthorizationService.can()`. Open dependency for each owner. |

## Categories (AUTH-10)
`AuthorizationService.hasCategory()` reads the category from the company record (not from the profile or a URL) and maps
it to one of the eight agreed slugs; a missing row (Delivery before CAT-03) gives no category and never falls back to
another. `categoryGuard([...])` is ready but no route uses it: the service-provider module has one shared dashboard and
creating category pages belongs to Sara. Delivery is a category (permission `delivery:manage-own`), never a role.

## Ownership and isolation (SEC-01), what is checked in the browser
Own profile only (`requireSession`), only the allowed fields (role, status, company, category, uid and email are refused),
own company only and only when approved, administrator actions only by an active administrator, never on oneself or
another administrator, no administrator account created by the app. All of it can be bypassed by calling MockAPI directly.

## Integration requirements (exact)

**Every service owner, before any write that changes business data** (create, edit, delete, status, price, stock, booking
or order state):

```ts
private readonly authz = inject(AuthorizationService);
// ...
const me = await this.authz.requireFresh('product:manage-own'); // throws 403 when not confirmable or not allowed
const companyId = me.companyId; // the verified company: never a companyId taken from the caller, a URL or storage
```

- Use the permission that matches the operation (`product:manage-own`, `service:manage-own`, `booking:manage-own`,
  `delivery:manage-own`, `company:manage-own`, `order:place`, `event:manage-own`). Do not add roles or permissions.
- On a record that has an owner, also check `ownsCompany(me, record.companyId)` (from `authorization.models.ts`) before
  changing it; reject when it is not the verified company.
- Synchronous UI decisions (show or hide a button) may use `AuthService.hasRole()`, which is status-aware. They are not
  a substitute for the check above on a write.
- Do not catch the 403 and continue. Show the message and stop.

**Sara (admin and service-provider modules)**
- Admin pages: pass `expectedVersion` (the `updatedAt` shown on the screen) to `approve/reject/suspend/reinstate/reopen` and
  `UserService.setStatus`; ask for a reason before `reject` and `suspend`; show the 409 message ("changed by someone else").
  Call `reopen` and `reinstate` where the screen offers them (the contract is in `CompanyReviewContract`).
- Show `statusReason` and the status history on the company page; do not write `status` fields directly.
- Service-provider module: category-specific pages (when you create them) must be routed with
  `canActivate: [categoryGuard(['<slug>'])]` using the agreed slugs; keep one shared `roleGuard(['service_provider'])` parent.
  Until then every category lands on `/dashboard/service-provider`.

**Abdallah (categories, products)**
- CAT-03: add the `delivery` row (`kind: service`, `isActive: true`, slug `delivery`) and keep the other seven slugs exactly as
  in `SERVICE_CATEGORY_SLUGS`; the app matches by slug, never by id. Until it exists Delivery cannot be registered.
- Product writes: use `requireFresh('product:manage-own')` and the returned `companyId`.

**Yaqeen, Dana, Nada and any other owner of orders, rentals, bookings, payments, reviews, carts**
- Gate each write as above. Customers: `order:place` / `event:manage-own`. Never trust a `userId` or `companyId` in the request.
- `ReviewService`, `TransactionReportDataService` and similar already call `AuthService.hasRole()`; that is now status-aware
  but still cached, so writes should additionally call `requireFresh`.

**Team**
- Decide on "Needs Correction" (off until approved). Real isolation needs an API that verifies the Firebase token on every
  request; until then all of this is browser-level.

## Not verified
- Real Firebase (no real sign in, session restore, suspension or reset was run) and real API behaviour.
- Server-side authorization and data isolation: none exists in MockAPI.
- Services owned by other members: not changed, not checked.

## Tests
`node src/app/core/auth/tests/run.mjs`: `permissions.spec.ts` (decision matrix, versions, actors, ownership, escalation,
eight categories, category manipulation, API failure, stale permissions, navigation), plus new cases in
`auth-service.spec.ts`, `flow.spec.ts` and `login.spec.ts`. Firebase and the API are in-memory fakes.
