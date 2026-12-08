# Authentication, permissions and page-state test report (INT-01, INT-02, QA-01, QA-08)

Owner: Tareq. Tested on 8 Dec 2026 against the live MockAPI project and the Firebase project `smartevent-marketplace`, with the demo accounts from `docs/sample-data/users.json`, using `ng serve` on `http://localhost:4200`.

## Known limitations (client-side guards only)

Route guards (`authGuard`, `roleGuard`) only **hide pages in the browser**. They are not real protection:

- MockAPI has no authentication, so anyone who knows the URL `https://<project>.mockapi.io/api/...` can read or change `users`, `companies` and every other resource directly, whatever the app shows.
- A user can edit local state in the browser (for example the biometric lock in `localStorage`) or call the code paths directly from the console.
- `users.role` and `users.status` are trusted because the browser reads them. A real project would check them on a server (Firebase custom claims or security rules).
- Firebase Authentication itself is secure (passwords are checked by Google); the profile data around it is the educational part.

This is accepted for the course project. Do not put real personal or payment data in MockAPI.

## INT-01 Permission test: routes x roles x statuses

Legend: **OK** = page opens, **LOGIN** = redirected to `/auth/login?returnUrl=...`, **403** = `/auth/forbidden` (Access Denied), **PENDING** = `/auth/pending` (Waiting for Approval).

| Route | Visitor | Customer (active) | Company (active) | Provider (active) | Admin | Company / provider (pending or rejected) |
| --- | --- | --- | --- | --- | --- | --- |
| `/companies`, `/companies/:slug` (approved) | OK | OK | OK | OK | OK | OK |
| `/companies/:slug` (not approved) | "not available" | "not available" | owner sees it with a status banner | owner sees it | OK (preview) | owner sees it with status banner |
| `/auth/forbidden`, `/auth/reset-password` | OK | OK | OK | OK | OK | OK |
| `/account`, `/account/addresses` | LOGIN | OK | OK | OK | OK | OK |
| `/auth/pending` | LOGIN | OK (page shows status) | OK | OK | OK | OK |
| `/dashboard/company` and `/dashboard/company/profile` | LOGIN | 403 | OK | 403 | 403 | PENDING |
| `/dashboard/service-provider` and `/profile` | LOGIN | 403 | 403 | OK | 403 | PENDING |
| `/dashboard/admin` | LOGIN | 403 | 403 | 403 | OK | PENDING |
| Suspended customer / company owner | cannot sign in: "This account has been suspended ... Reason: ..." and the Firebase session is dropped | | | | | |

Checked in the browser on 8 Dec 2026 (all rows matched except where noted):

- Visitor: 9 routes (account, addresses, 3 dashboards, pending, companies, forbidden): all as in the table.
- `customer1`: `/dashboard/admin` gives 403 with "with a customer account"; `/account` and `/account/addresses` open.
- `provider1`: lands on `/dashboard/service-provider`; `/dashboard/service-provider/profile` opens; `/dashboard/company` and `/dashboard/admin` give 403.
- `company1`: `/dashboard/company/profile` opens, loads the company, saves, and validation blocks bad input.
- `company3` (pending) and `provider3` (rejected): every dashboard URL goes to `/auth/pending`, which shows the company status and the admin's reason.
- `customer3` (suspended): login refused with the reason.
- `admin`: dashboard opens and can preview a pending company page.
- Not separately clicked: customer / company on `/dashboard/service-provider`, company1 on `/dashboard/admin`, and active users opening `/auth/pending` (same `roleGuard` / `authGuard` code as the rows above).

## INT-02 Authentication edge cases

| Case | Behaviour | Checked |
| --- | --- | --- |
| Orphan Firebase account (Firebase user without a `users` row) | `AuthService` finds the profile by uid, then by email, otherwise creates a customer profile (`resolveProfile`). | Code path; not triggered live (would need an extra Firebase account) |
| Profile exists but Firebase password was never set | Login fails with "Email or password is incorrect." | By design |
| Suspended user signs in | Sign in refused with the admin's reason, session dropped. | Yes (`customer3`) |
| User suspended while signed in | The status is re-read on the next `refreshProfile()` / reload; then the session is dropped. | Code path |
| Session expiry / Firebase token revoked | The auth listener finds no user, `ready` becomes true and guards redirect to login. A biometric lock with no Firebase session is deleted and the password is required (`AuthService.unlock()` throws `auth/session-expired`). | Code path |
| Page refresh while signed in | Session restored from Firebase persistence; guards wait for `whenReady()`; the navbar waits for `ready` so it does not flash "Login". | Yes |
| Registration fails after the Firebase account is created | The Firebase user and any partial rows are rolled back (`rollbackRegistration`). | Not triggered live |
| Email changed through Firebase | The confirmation link goes to the new address; on the next sign in the profile email is synced from Firebase. | Code path (needs a real inbox) |
| Biometric not available or fails | Buttons are hidden or disabled when the device cannot do it; errors are shown and the password form is always visible under the biometric card. Logout removes the lock. | Fingerprint: unsupported device message verified. Face: "camera blocked" message verified. A real camera / sensor run must be done on the user's device |
| Forgot password | Standalone page; same message whether or not the account exists (no account enumeration). | Page renders; the email itself needs a real inbox |

## QA-01 Validation, errors, empty and loading states (pages owned by Tareq)

| Page | Validation | Loading | Empty | Failed request |
| --- | --- | --- | --- | --- |
| Login / Register / Reset password | email, phone (Jordan mobile), strong password, matching passwords, terms, company fields | button shows "Signing in... / Creating... / Sending..." | n/a | Firebase and profile errors mapped to safe messages |
| Waiting for approval | n/a | n/a | n/a | "Check again" with error text |
| Access denied | n/a | n/a | n/a | n/a |
| My Profile | name (2-60), phone, photo URL, password strength + match, email format; verified live that empty and bad values show messages | "Loading..." | n/a | save and load errors shown |
| My Addresses | recipient, phone, address, city, postal code, notes length; verified live (3 errors on empty submit, phone error on bad number, saved, deleted) | "Loading..." | "You have no saved addresses yet" | save and load errors shown |
| Companies listing | n/a | "Loading companies..." | "No companies match your search" + Clear | error with Retry; stale answers ignored |
| Company profile | n/a | "Loading..." | "not available" for hidden companies, per-tab empty messages | error shown |
| Company profile management | name, URLs, email, phones, lat/lng, founded year, portfolio title, gallery links; verified live (3 messages on bad input; saved on valid) | "Loading..." | "No company profile was found" | save error shown; suspended companies are read-only |
| Advanced Search (companies) | n/a | "Searching..." | "No companies match" / hint before first search | error shown |

## QA-08 Responsive check

All pages above were opened at a 278 px wide viewport (narrower than any phone): none has horizontal scrolling (`scrollWidth <= innerWidth`). Grids use `auto-fill` columns, forms are single column, tabs and filters wrap. Visual polish (spacing, typography) is left to the design pass.

## What I could not test here

- The camera, Windows Hello / Touch ID and the Firebase emails (reset password, change email): the in-app browser blocks the camera, has no platform authenticator, and no inbox was available. The code compiles, loads the models (HTTP 200 for all three) and shows the right error messages. **Please run the hand test in `docs/BIOMETRICS-DECISION.md` section 7 on your own device.**
- Notification writes: the `notifications` resource does not exist yet in MockAPI (task NTF-05); `NotificationService` skips the write quietly and logs a warning, so approving, rejecting or suspending is never blocked.
