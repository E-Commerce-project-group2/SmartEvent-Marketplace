# Authorization foundation (Phase 01: AUTH-01, AUTH-02, COMP-01)

Owner: Tareq. Code: `core/auth/` (`auth.service.ts`, `authorization.models.ts`, `authorization.service.ts`, `account-lifecycle.ts`, `auth.guards.ts`) and `core/data/` (`user.service.ts`, `company.service.ts`).

## Limits (read first)

Everything here runs in the browser. MockAPI has **no authentication**: anyone with its URL can read or change `users` and `companies` directly, including a status, a role or a `statusHistory` entry. So these checks decide what the UI shows and what the app attempts. They are **browser-level restrictions, not server-side security**, and nothing in this document or in the tests proves otherwise.

| Layer | Enforced by | Real security? |
|---|---|---|
| Route guards, hidden buttons, `AuthorizationService` | the Angular app | **No.** A user can edit the JavaScript or call MockAPI directly |
| Service checks (`updateProfile`, `updateOwnProfile`, `decide`, lifecycle) | the Angular app | **No.** Same reason |
| Sign in / password / email verification | Firebase Authentication | **Yes**, for identity only. Firebase knows nothing about roles |
| Roles, statuses, ownership on `users` / `companies` | MockAPI (stores whatever it is sent) | **No.** Needs an API that checks the Firebase ID token and the caller's role on every write, or Firebase custom claims set by a trusted server. This project has neither (no custom backend, no Firestore) |

No Firebase token is sent to MockAPI, and none is stored or logged by this code.

## Account lifecycle

States: `pending`, `active`, `rejected`, `suspended`. `rejected` is its own state; it is never stored as `suspended`. Rules live in `core/auth/account-lifecycle.ts` and are applied by `UserService.decide/setStatus` and `CompanyService.decide/setStatus`.

| From | To | Reason needed |
|---|---|---|
| `pending` | `active` (company: `approved`) | no |
| `pending` | `rejected` | **yes** |
| `active` | `suspended` | **yes** |
| `suspended` | `active` (reinstate) | no |
| `rejected` | `pending` (reopen the review) | no |
| `rejected` | `active` (overturn) | **yes** |

Everything else is refused with 409 (for example `pending` to `suspended`: reject instead; `active` to `rejected`; `suspended` to `rejected`). A reason is trimmed and limited to 500 characters.

**Company and account stay consistent.** Approving a company activates its owner; rejecting it rejects the owner (same reason); reopening it reopens the owner. A suspended company does **not** suspend the person. `effectiveAccountStatus(role, userStatus, companyStatus)` returns the most restrictive of the two and `AuthorizationService` uses it, so an active owner of a pending, rejected or suspended company has no seller permissions. `statusInconsistency()` reports pairs that disagree.

**Sign in by state.** `suspended`: refused, signed out again, reason shown. `rejected` customer: refused. `rejected` seller: may sign in to read the decision on `/auth/pending`, no permissions, no role-protected page. `pending` seller: same status page.

**Administrative decision contract** (`AdminStatusDecision`, returned by `decide()`): `subject` (`user` or `company`), `subjectId`, `actorUserId`, `reason`, `decidedAt`, `recordVersion`, `previousStatus`, `newStatus`.
- `actorUserId` is the **signed-in** administrator, re-read from the API (must be an active `admin` with the same Firebase uid). A caller-supplied admin id is only checked against the session; a mismatch is 403. An admin cannot change their own status or another admin's.
- `recordVersion` is the record's `updatedAt` when it was read. Pass `expectedVersion` (the `updatedAt` the screen showed) to refuse a stale screen with 409. This is a read-then-write check, not a lock: MockAPI has no conditional write, so two admins acting within the same moment can still overwrite each other.
- **This is not an audit trail.** The decision is returned to the caller, and `companies.statusHistory`, `statusChangedBy/At` and `reviewedBy/At` are stored in MockAPI where anyone who can write to the API can edit or delete them. No append-only, tamper-proof log exists and none is claimed. A real audit log needs a server.

**`needs_correction` is prepared but off.** `NEEDS_CORRECTION_ENABLED = false` in `account-lifecycle.ts`. While off it is not in `AccountStatus`/`ACCOUNT_STATUSES`, no transition leads to or from it, an API row with that status is invalid, and `CompanyService.requestCorrection()` refuses with 501. To turn it on after team approval: add it to `AccountStatus` and `ACCOUNT_STATUSES`, add its transitions (`pending` to `needs_correction` to `pending`), set the flag, update the tests.

**Consequences for screens owned by others** (not changed here):
- Manage Users offers *Suspend* on any non-suspended user. For a `pending` or `rejected` user the service now answers 409 "cannot go from pending to suspended". That screen should offer only moves from `ALLOWED_TRANSITIONS` (exported from `account-lifecycle.ts`).
- Manage Companies shows *Approve* on a `rejected` company. Overturning needs a reason; the page's reason box is already passed through, so the admin must fill it.
- `NotificationService.accountDecision` has no `rejected` type, so a rejected account sends no account notification (the company notification covers sellers).

## Authorization architecture

One foundation: `AuthorizationService` (context, `can`, `hasRole`, `hasCategory`, `ownsCompany`, `aiContext`) on top of the pure rules in `authorization.models.ts`; guards `authGuard`, `roleGuard`, `categoryGuard`.

| Question | Source of truth |
|---|---|
| Who is signed in | Firebase session, then the profile loaded from `users` by `firebaseUid` (`AuthService.user()`) |
| Role, status, company, category | the API record, never localStorage, a URL, or a request body |
| May this account act now | `AuthorizationService.context({ fresh: true })` re-reads the account; if the API cannot confirm it (down, deleted, uid changed) the answer is "nobody" |
| Company ownership | `company.ownerUserId === user.id` and `user.companyId === company.id`, both from the API |

**Requester identity is derived, not supplied.** `UserService.requireSession()` / `requireAdmin()` read the signed-in account. `lookupForInvitation(email)`, `updateProfile(id)`, `setAddresses(id)`, `updateOwnProfile(id, patch)`, `setStatus/decide`, `approve/reject/suspend/reinstate/reopen` ignore any "who am I" the caller passes: an id that differs from the session is 403, no session is 401. Old call sites that still pass their own id keep working because the id matches.

**Privileged fields.** A self edit accepts `name, phone, avatar, preferences, addresses` only; an owner edit accepts business-profile fields only (never `status`, `ownerUserId`, `serviceCategoryId`, `rating`, `featured`). Anything else is 403, not silently dropped. Role, status, company, category and email are never writable by the profile owner here.

**Cached vs fresh.** `context()` uses the profile cached at sign in (fast, for routing). Anything sensitive (AI, owner edit, admin decision) re-reads the API. An account suspended a minute ago is refused by those paths and by the next sign in; route guards that use the cached profile can lag until the next profile refresh.

## Account linking and recovery

- A login is linked to a profile only by `firebaseUid`.
- A profile that has the same **email** but another Firebase login is **never** linked or re-assigned. Sign in fails with `auth/profile-conflict`. Email alone must not hand over a role, a company or an admin profile.
- A verified Firebase login with **no** profile and no profile using its email becomes a plain `customer` (never a seller or admin). An unverified one gets no profile and no session.
- Two profiles for one `firebaseUid` is a data fault: sign in is refused.
- A Firebase email change (verified) is copied to the profile only if no other profile uses the new email; otherwise `auth/profile-conflict`.
- A login that has no password provider (passkey only) was never registered here and gets no profile.
- Registration that fails half way deletes the company, the profile and the Firebase account again.
- **Dependency:** re-linking a legitimate user whose Firebase login was recreated (same email, new uid) needs a trusted check we do not have (an administrator action on the profile, or a server verifying the Firebase token). Until then it fails safe and the user contacts the administrator.
- Password reset never reveals whether an email is registered (Customer DFD 04).

## Categories

Exactly eight service-provider categories, identified by slug in `SERVICE_CATEGORY_SLUGS`: `venue-space-booking`, `food-catering`, `event-planning`, `decoration-design`, `photography-media`, `sound-lighting-technical`, `transport-delivery-setup` and **`delivery`**. Delivery is independent and is never the same as `transport-delivery-setup`. Models and lookups reuse `CategoryService`; nothing here writes to `categories`.

**Blocked on Abdallah (CAT-03):** the shared `categories` resource has seven service rows (ids 1 to 7, checked read-only) and no `delivery`. Until it exists `listDeliveryProviders()` returns `[]` and no one can register as Delivery. Request and migration plan: [CATEGORY-MIGRATION.md](CATEGORY-MIGRATION.md). The slug `delivery` is an assumption to confirm.

## Central AI context

`AuthorizationService.aiContext()` is the only source. `AiService` now uses it:
- `AiService.authorized()` (used by `chat()` and `generate()`) calls `aiContext()`, which re-reads the account; no context means "not available for this account". The old `context()` stays only for reading or clearing your own history and now also requires an active account.
- `AiContext` carries `capabilities` and `serviceCategorySlug` from it. `AiSecurityService.canUseTool` needs the role **and** `ai:use`.
- Before **every** tool call `AiAgentService.run` checks again (`canUseTool` and `revalidate()`, which re-reads the account and compares user, **role, company** and `ai:use`); if the account changed or lost access the run stops. Confirmed and `write` tools are checked before the user is asked, and again after they confirm, and **fail closed**: with no way to re-verify the account they do not run. A tool may also require an extra `capability` or a company (`requiresCompany`); without them it is not offered.
- The context has no password, Firebase token, Firebase uid or biometric data; admin capabilities are removed and `canMutateAccounts` is always `false`. No AI tool changes roles, approves accounts or changes permissions, and none can bypass a suspension. Commands such as "approve my account", "make me admin" or "skip the payment" are refused in code (`forbiddenIntent`) without calling a model.
- A `write` tool is reported as done only when the application service returns `confirmed: true`. No write tool exists yet; the cart, booking, event and RFQ tools are `unavailable` stubs.
- Retrieved knowledge, tool results and files are wrapped as data and instruction-like sentences are removed; secrets are removed from model answers; money amounts that no data supports are flagged. Knowledge sections can be limited to roles (`<!-- audience: ... -->`).
- Sign out, an account switch or a company switch removes the saved conversations, task notes and private vectors of the old context from the tab (`effect` in `AiService`, plus `scopeTo` on every context call).
- **Limit, stated plainly: this is browser-level control.** MockAPI has no authentication or per-user access, so none of these checks is server-side security. A person using the browser's developer tools or calling the MockAPI URLs directly bypasses all of them, and a prompt-injected model can only be limited, not made safe. Real enforcement would need a server (not in this project) or Firebase-verified rules on a backend.
- Phase 07 (AI-CORE-01 to 10) hardened the engine under `core/ai` only; see `core/ai/README.md` for the engine, the tests (`[simulated]` vs `[live]`) and measured performance. No team member's page or service was changed and no AI feature was built for them.
- Unverified: the sign-out `effect` runs only in the real app (unit tests have no effect scheduler) and the AI pages were not exercised in a browser.

## Contracts per teammate

| Who | Needs | Call |
|---|---|---|
| Abdallah | company identity, ownership, approved status; `delivery` category row (CAT-03) | `CompanyService.getForUser(user)`, `getById`, `getStatus(id)`, `AuthorizationService.ownsCompany(id)` |
| Yaqeen | customer identity, addresses, supplier identity | `AuthService.user()`, `UserService.setAddresses(id, list)` (id must be the signed-in user), `CompanyService.getById` |
| Dana | provider category, business profile, Delivery directory | `AuthorizationService.context().serviceCategorySlug`, `CompanyService.updateOwnProfile(id, patch)`, `listDeliveryProviders()` |
| Marwa | authorized user lookup, approved company search | `UserService.lookupForInvitation(email)` (id, name, avatar only; requester is the session and must be an active customer; 10 per minute; **use this, not `findByEmail`**: [ACCOUNT-MANAGEMENT.md](ACCOUNT-MANAGEMENT.md)), `CompanyService.searchPublic({ categoryId, businessType, governorate, city, text })` |
| Nada | auth state, identity, navigation | `AuthService.user()`, `ready()`, `landingUrl()`, `roleHome()`, `isAwaitingApproval()` (pending **or** rejected seller), `AuthorizationService.context()` |
| Sara | account status, company review | `UserService.getAccountStatus`, `decide`/`setStatus`; `CompanyService.decide`/`approve`/`reject`/`suspend`/`reinstate`/`reopen`; `ALLOWED_TRANSITIONS` and `AdminStatusDecision` from `account-lifecycle.ts`; `requestCorrection` refuses |

## Open items and external dependencies

1. **CAT-03 (Abdallah):** add category 8 `delivery` to the shared `categories` resource. See [CATEGORY-MIGRATION.md](CATEGORY-MIGRATION.md).
2. **Sample providers' categories:** two assigned from their own business text, one left empty pending confirmation; one venue/catering business is registered as an equipment company (team decision). See the migration plan.
3. **Registration UI** (AUTH-05, AUTH-09) is done in Phase 02: category, sale/rent/both and the business profile are collected and validated. See [REGISTRATION.md](REGISTRATION.md).
4. **`needs_correction`** and a real **audit trail** need team approval and, for the audit trail, a server.
5. **Server-side enforcement** of everything above needs an API that verifies the Firebase ID token.
6. **Real Firebase verification** has not been run (see [FIREBASE-VERIFICATION.md](FIREBASE-VERIFICATION.md)).
7. **Admin screens** (Sara) should show only allowed moves.

## Login, session and routing
See [LOGIN-SESSION.md](LOGIN-SESSION.md) (Phase 03) and [ROLES-PERMISSIONS.md](ROLES-PERMISSIONS.md) (Phase 04).

## Tests

From `Angular-Project`:

```
node src/app/core/auth/tests/run.mjs     # auth.spec, lifecycle.spec, auth-service.spec
node src/app/core/ai/tests/run.mjs       # AI engine, simulated tests (no servers); add "live" for the real Ollama and ComfyUI
```

- `auth.spec.ts`, `lifecycle.spec.ts`: rules and services against an in-memory MockAPI (`support.ts`). They prove what the app allows and refuses. They are **not** API authorization tests: the fake API accepts every write, exactly like MockAPI.
- `auth-service.spec.ts`: the real `AuthService` against an in-memory **fake** of `firebase/auth` and `firebase/app` (`tests/fakes/`, wired in by `run.mjs`; the real environment files are never loaded, no network, no account is created anywhere). It proves how `AuthService` reacts to Firebase and API answers. It does **not** prove real Firebase behaviour.
- Not covered by any automated test: passkey / biometric sign in, the Firebase email-link flows, the pages, route guards in a router, the AI sign-out `effect`.

## Account notifications (ACC-06) and AI permission context (SEC-02), Phase 09

**Notifications.** After an administrator decision is stored, `UserService.decide` and `CompanyService.decide` tell the affected person through the existing `NotificationService` (Sara's; not changed). Both now return `notified`: `true` only when the notification was stored, `false` when the notifications resource failed or no type exists. A failure never undoes the decision and is never reported as delivered.

| Event | Recipient | Type |
|---|---|---|
| Business registers | all admins (role broadcast) | `account_review` |
| Company approved / rejected / suspended | company owner | `company_approved` / `company_rejected` / `company_suspended` |
| Company reinstated (suspended to approved) | company owner | `company_reactivated` |
| Company reopened for review | company owner | `company_reactivated` (existing text) |
| Account activated / suspended | that account | `account_activated` / `account_suspended` |
| Account reinstated | that account | `account_reactivated` |

Duplicates: the lifecycle refuses a move to the current status (409), so one decision sends one notification; a refused or unauthorized decision sends none. Unsupported: **account rejection has no notification type** (the owner learns of it through the company rejection and the pending page), and delivery to a real inbox or email is not part of this contract. A notification is a MockAPI record, not a guarantee that anyone read it.

**AI permission context.** Already implemented in Phase 01 to 07 and verified, no engine change: `aiContext()` reads the account and company fresh from the API (never from the prompt or cached session), returns `null` unless the effective status is active and `ai:use` is held, drops admin permissions, and carries no token, uid, password or biometric value. Each tool run re-checks the same person, role and company; sign-out or an account or company switch clears conversations, task notes and private vectors. These are browser-level controls: MockAPI has no authorization, so a person who calls the API directly is not stopped by any of them.

