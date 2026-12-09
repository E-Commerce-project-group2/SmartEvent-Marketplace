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
