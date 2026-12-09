# Firebase verification (what ran, what did not)

## What ran
The tests in `src/app/core/auth/tests/auth-service.spec.ts` (run with `node src/app/core/auth/tests/run.mjs`) execute the real `AuthService` against an **in-memory fake** of `firebase/auth` and `firebase/app`. No network, no Firebase project, no real account. They show how `AuthService` reacts to answers Firebase can give. **They do not verify Firebase.** Whether real Firebase behaves like the fake (error codes, listener timing, email-link flows, rate limits) is unproven.

## What did not run
No test was run against the configured Firebase project (`environment.ts` / `environment.development.ts`). I cannot tell from the code whether that project is a test or a production project, and a test run would create accounts and send emails there. A browser is also needed for the email links and passkeys. Firebase Auth Emulator is not set up in this repo (no `firebase.json`, no `firebase-tools` dependency) and adding it needs a dependency decision by the team.

## Manual checklist (in a browser, on a Firebase project the team agrees is a test project)
Use accounts you can delete afterwards. Do not use real people's data.

| # | Check | Expect |
|---|---|---|
| 1 | Register a customer | account created, signed in, verification email arrives, `users` row has the same `firebaseUid` |
| 2 | Register a company | account `pending`, company `pending`, lands on `/auth/pending` |
| 3 | Register with an email that already exists | refused, no second profile |
| 4 | Break the API mid registration (block `companies` in dev tools) | no Firebase account, no profile left behind |
| 5 | Sign in with a wrong password, then an unknown email | same message both times |
| 6 | Sign in, refresh the page | still signed in (session restore) |
| 7 | Suspend the user in Manage Users, sign in again | refused with the reason; refresh while signed in: signed out on next profile refresh |
| 8 | Reject a company (with a reason) | owner can sign in and sees the decision on `/auth/pending`; a rejected customer cannot sign in |
| 9 | Click the verification link, then "check again" | `emailVerified` becomes true in the profile |
| 10 | Password reset for a known and for an unknown email | the same neutral confirmation both times; only the known one receives mail |
| 11 | Change password with a wrong, then the right current password | wrong one refused; right one changes it |
| 12 | Change email, click the link, sign in again | profile email follows; an email used by another profile is refused |
| 13 | Create a Firebase login by hand (console) with an existing profile's email | sign in refused with the "email already belongs to another account" message; the existing profile is unchanged |
| 14 | Sign out | signed out, protected pages redirect to login |
| 15 | Open the AI chat as a customer, suspend the account in another tab, send a message | "not available for this account" |
| 16 | Register a customer through the wizard (with and without the optional picture and address) | lands on `/auth/verify-email`; protected pages redirect there until the link is clicked; then `/` |
| 17 | Register an equipment company with Sale, then Rental, then Both | company `pending` with that `equipmentActivity`; admin gets an "account_review" notification; after verification lands on `/auth/pending` |
| 18 | Register a service provider in each category that exists in the API | exactly one `serviceCategoryId`; category answers saved in `categoryProfile`; Delivery card disabled until CAT-03 |
| 19 | Refresh the page in the middle of the wizard | answers come back, the password does not, and the account step asks for it again |
| 20 | Click Create account twice quickly | one Firebase account, one profile, one company |
| 21 | Sign in with a verified customer, company (active), service provider (active) and admin | each lands on its own home (`/`, `/dashboard/company`, `/dashboard/service-provider`, `/dashboard/admin`) |
| 22 | Sign in with an unverified account | lands on `/auth/verify-email`, protected pages redirect there |
| 23 | Open `/dashboard/admin` signed out, then sign in as the admin | login shows, then returns to `/dashboard/admin`; as a customer the same link ends on `/` |
| 24 | Open `/auth/login?returnUrl=//example.com` and sign in | stays in the app (home), never leaves the site |
| 25 | Stay signed in, suspend the account in Manage Users, wait a minute, click any protected link | signed out, login page shows the suspension notice with the reason |
| 26 | Reject a business, sign in as its owner | `/auth/pending` shows the rejection reason; dashboards stay closed |
| 27 | Reset password for a known and an unknown email, then click Send again at once | same confirmation both times; the button waits 30 seconds; only the known address receives mail |
| 28 | Sign out, then sign in as another account in the same tab | no history of the AI chat or cart of the first account |
| 29 | Approve a company, sign in as its owner, then suspend the COMPANY (not the person) and click any dashboard link after a minute | dashboard closes, account menu says "Business suspended", `/auth/pending` shows the reason; reinstating reopens it |
| 30 | Reject a company with a reason, sign in as the owner | "Application not approved" and the reason; no dashboard link |
| 31 | As a customer type `/dashboard/admin` and `/dashboard/company` in the address bar | Access denied (403 page) |
| 32 | As an approved service provider of each category that exists, open `/dashboard/service-provider` | opens; another role's dashboard is denied |
| 33 | Block the API in dev tools for several minutes while signed in as an admin, then open an admin page | Access denied until the API answers again; customer pages keep working |
| 34 | Signed in as a customer, block the API in dev tools, then save My Profile | save refused, nothing changed; works again when the API is back |
| 35 | My Profile > Device unlock > Set up (account active, password confirmed) | your device asks for fingerprint, face or PIN; card shows On since today |
| 36 | Cancel that prompt, or use a device with no unlock | an error or the unsupported note; email and password still work |
| 37 | Log out, then Device unlock on the login page | opens the account only after the device check; a suspended account is refused |
| 38 | My Profile > Remove (password asked first) | card shows Set up again; login page no longer offers it |
| 39 | Face card | shows Not available; no camera opens |
| 40 | My Profile: change name, phone (079…), photo link, preferences; save; reload | saved values come back; invalid phone or link is refused with a message |
| 41 | My Addresses: add two, switch default, edit, delete the default | always exactly one default; refused fields show a reason |
| 42 | Change password with a wrong current password, then the right one | wrong one refused; right one changes it; old password stops working |
| 43 | Change email to a new address, open the link, sign in again | email changes only after the link; profile shows the new email after sign in |
| 44 | Change email to an address another account uses | refused, nothing sent |
| 45 | Resize My Profile and My Addresses to 375 px | no sideways scroll, forms usable |
