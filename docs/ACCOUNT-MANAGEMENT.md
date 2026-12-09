# Personal account management (ACC-02, ACC-03, ACC-04, ACC-05)

Owner: Tareq. All checks below run in the browser. MockAPI has no authentication, so none of this is server-side security: anyone who can call the API directly can bypass it (see [AUTHORIZATION.md](AUTHORIZATION.md)).

## What is enforced, and where

| Task | Rule | Where |
| --- | --- | --- |
| ACC-02 My Profile | Editable: name (2-60), phone (`+962 7xxxxxxxx` or empty), photo link (`http(s)://` or empty), preferences. Role, status, company, category, email, Firebase uid, verification and ownership are shown read-only and a patch containing them is refused with 403. Shows the company (name, status) of a business account. | `UserService.updateProfile` (limits re-checked there), `my-profile` page |
| ACC-02 | Only your own record, only while `active` or `pending`; the record is re-read first, so a suspension or an API outage stops the write. | `UserService.updateProfile` |
| ACC-03 My Addresses | Max 10; each has a unique id, label, recipient (2-60), street (3-120), city, a valid governorate (12 Jordan governorates), `+962` mobile, 0-6 digit postal code, country `Jordan`; exactly one default. The page keeps one default after add, edit, switch and delete (the next address is promoted). Refused saves show the reason. | `UserService.assertAddresses`, `my-addresses` page |
| ACC-03 | Another user's addresses can't be read-modified: `setAddresses(id)` is 403 unless `id` is the signed-in account. The `Address` shape is unchanged, so checkout, orders, rentals and delivery keep working. | `UserService.requireSession` |
| ACC-04 Email and password | Both need the current password again (Firebase re-authentication). New password: 8+ characters with a letter and a number, different from the old one. New email: valid, different from the current one, not used by another SmartEvent profile. Firebase sends a confirmation link to the NEW address; the email only changes after the link is opened. The profile follows at the next sign in, and only for a verified email nobody else uses. A profile is never matched to a login by email alone. No password is stored or shown. | `AuthService.changePassword`, `requestEmailChange` |
| ACC-05 User lookup | `UserService.lookupForInvitation(email)`: requester is the signed-in session (a different id is 403, signed out is 401); the requester is re-read and must be an active customer; 10 lookups per minute per account (429); returns only `{ id, name, avatar }`; returns `null` (the same answer) for unknown, yourself, suspended, pending, rejected or non-customer. | `UserService` |

## What Marwa needs to change (her file, not changed here)

`event-details.component.ts` `inviteCollaborator()` currently calls `UserService.findByEmail(email)`. That returns the **full** user record (phone, addresses, preferences) and has no requester check or rate limit. Replace it with:

```ts
const found = await this.users.lookupForInvitation(email); // null = no active customer with that email
if (!found) { this.teamError = 'No active customer was found with that email.'; ... }
// use found.id; the role/status checks are already done by the lookup
```

`findByEmail` exists for sign-in and registration conflict checks and must not be used from pages. Until Marwa makes this change, ACC-05 is complete on the service side only.

## Verification status

- Unit tests (fakes, no network): profile and address validation, forbidden fields, cross-account writes, suspended and signed-out accounts, default-address behaviour through the page, lookup minimum data, requester checks and rate limit, email and password reauthentication, invalid or unchanged email, email conflict.
- **Not verified:** the Profile and Addresses pages in a browser at desktop and mobile width (they need a real signed-in Firebase account, which this phase did not use); real Firebase email-change and password-change behaviour; any server-side enforcement.
