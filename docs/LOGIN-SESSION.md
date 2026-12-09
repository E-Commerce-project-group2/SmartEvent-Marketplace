# Login, session, password reset and role routing (Phase 03: AUTH-03, AUTH-04, AUTH-07, AUTH-11)

Everything here runs in the browser. Guards, redirects and the messages below decide what the app SHOWS. They are not
real server-side security: MockAPI has no authentication, so anyone who knows the API address can read or change data
directly (see [AUTHORIZATION.md](AUTHORIZATION.md#limits-read-first)).

## Status

| Task | Status |
|---|---|
| AUTH-03 Session linking and restore | Implemented but Not Fully Verified (real Firebase not run) |
| AUTH-04 Login | Implemented but Not Fully Verified (real Firebase not run; biometric entry points kept for Phase 05) |
| AUTH-07 Reset password | Implemented but Not Fully Verified (no real reset email sent) |
| AUTH-11 Dynamic role routing | Implemented but Not Fully Verified; category-specific dashboards Blocked by External Dependency (see below) |

`TASKS.md` is not changed: a task is struck through there only after it is verified.

## Login (`/auth/login`)
- Email and password with field messages (required / valid email), password Show/Hide, one submission at a time
  (a second click or Enter while signing in does nothing), the button shows "Signing in…".
- Errors are the `AuthService` messages: wrong credentials (same text for unknown email and wrong password), suspended
  (with the admin's reason), rejected customer, missing profile, missing company, network problem. Anything unexpected
  shows a generic message, never internal details.
- A notice appears above the form when a saved session could not be restored or an administrator ended it.
- The Face and Fingerprint buttons, `verify()` and the scan view are untouched (Phase 05).

## Where an account lands after signing in
Checked in this order by `landingUrl()` (`auth.models.ts`):

| Account state | Destination |
|---|---|
| Email not verified (Firebase `emailVerified`) | `/auth/verify-email` |
| Business account `pending`, `rejected` or whose company is `suspended` | `/auth/pending` (shows the decision and the rejection reason) |
| Suspended | refused at sign in; no session, message with the reason |
| Rejected customer | refused at sign in |
| Active and verified | a safe `returnUrl`, otherwise the role home |

Role homes: admin `/dashboard/admin`, company `/dashboard/company`, service provider `/dashboard/service-provider`
(all eight categories share it), customer `/`.

### Return URLs (`safeReturnUrl()`)
Followed only if it is an in-app path: not `//host`, not a backslash form, no spaces or control characters, not longer
than 2000 characters, not an `/auth/...` page (loop), and a `/dashboard/...` path only when it is the account's own
dashboard. Anything else falls back to the role home.

## Session (AUTH-03)
- The profile is found by Firebase UID. A missing profile is recovered as a plain customer, only for a verified email.
  An email that belongs to another profile is refused (`auth/profile-conflict`); it is never linked by email.
- On page refresh `whenReady()` holds every guard until the session check and the profile load are finished, so no
  protected page opens while the profile is loading.
- `revalidate()` (called by `authGuard`, `roleGuard` and `categoryGuard`) re-reads the profile at most once a minute:
  - suspension, or rejection of a customer: the session is closed and the login page explains why;
  - a deleted profile, or one that now belongs to another login: the session is closed;
  - approval or a role change: the open session follows;
  - an API outage keeps the session and is not retried on every click.
- Sign out clears the user signals. The AI conversation history and the cart already follow `AuthService.user()`, so they
  are cleared or switched on sign out and on account change (`AiService`, `CartService`).

## Reset password (`/auth/reset-password`)
Validates the address, sends the Firebase reset email, and shows the same confirmation whether or not the address has an
account. One request at a time and a 30 second cool-down before another (the button counts down). "Use another email"
reopens the form, "Back to login" returns to sign in.

## Routing check (AUTH-11)
Tested for admin, customer, company, and a service provider of each of the eight categories: pending goes to
`/auth/pending`, active goes to `/dashboard/service-provider`. Guards: signed out goes to login with the return URL;
unverified goes to `/auth/verify-email`; wrong role goes to `/auth/forbidden`; unapproved business goes to
`/auth/pending`.

## Dependencies on other members (not built here)
- **Sara (service-provider module):** `ServiceProviderModule` has one dashboard (home, services, bookings, calendar,
  profile). No route uses `categoryGuard`, so there is no per-category page yet. When she adds category pages, wrap them
  with `categoryGuard([...])`; nothing in the auth code needs to change.
- **Abdallah (CAT-03):** the `delivery` category row. Until it exists, Delivery cannot be registered.
- **Admin screens:** `/auth/pending` reads the company's `statusReason`; the admin pages must keep writing it.

## Tests
`node src/app/core/auth/tests/run.mjs`: `login.spec.ts` (return URLs, landing, eight categories, login page, reset page),
`flow.spec.ts` (guards re-check the account), `auth-service.spec.ts` (revalidation, notices, sign out). Firebase and the
API are in-memory fakes, so this proves how the app reacts, not how real Firebase behaves.
