# Face and fingerprint sign-in: decision (BIO-01)

Owner: Tareq. Status: **implemented, waiting for team approval** (TASKS.md asks the team to approve this decision).

## 1. Constraints

- Firebase Authentication only: no backend of our own, no custom database, no Firestore.
- No passwords or face images stored anywhere; no fingerprint data in the app at all.
- **Exception chosen by the owner:** Face ID keeps numeric face descriptors in `localStorage`, so it works on a laptop with an ordinary camera and no PIN.
- No secret keys in Angular.

## 2. Findings

| Topic | Finding |
| --- | --- |
| Firebase and passkeys | The web SDK has no native passkey sign-in. Custom tokens need a server. OpenID Connect providers work from the browser alone (Firebase Authentication with Identity Platform). |
| Face and fingerprint | **WebAuthn** lets the device check the user (Face ID, Touch ID, Windows Hello, Android). The page only gets a signed answer. It **cannot choose** face or fingerprint: the device decides, and may offer its PIN. |
| Face on an ordinary camera | WebAuthn cannot do it: without a Windows Hello camera the device only offers a PIN. So Face uses `@vladmandic/face-api` in the browser. It has **no liveness check** (a photo can pass). The safe alternative is an external verification service with liveness detection. The old JSON backup / restore files were not brought back. |

## 3. Decision

| | **Face** | **Fingerprint, device mode** (default) | **Fingerprint, provider mode** (`passkeyProviderId` set) |
| --- | --- | --- | --- |
| Check | Camera in the browser, no PIN | Device passkey (may offer PIN) | External OpenID Connect provider |
| Login | Unlocks the Firebase session saved on this device | Same | New Firebase session, no email or password |
| After a full sign out or on a new device | Password needed once | Password needed once | Passkey works |

Email and password always work. At login the camera only compares against the account whose session is waiting on the device.

### Turning on provider mode

1. Firebase console: upgrade Authentication to **Identity Platform** (check its pricing for OIDC users).
2. At the provider, create a web application with redirect URI `https://<authDomain>/__/auth/handler` and enable passkeys with **user verification required**.
3. Firebase console > Authentication > Sign-in method: add an **OpenID Connect** provider with the provider's issuer and client id. Any client secret is entered there, never in Angular.
4. Put its id (for example `oidc.passkey`) in `passkeyProviderId` in both environment files.
5. Keep Firebase's "one account per email address" setting.

**Important:** whatever the provider accepts as a login also opens the linked account. Turn off social logins and any weaker method the provider lets you disable. Auth0 does not offer passkey-only sign-in, so its password or email fallback stays and must be strong. The app sends `prompt=login` so a provider session left in the browser is not reused.

The app refuses a provider identity that was not linked from a SmartEvent account (every account has a password provider).

## 4. Registration

After the account is created, `/auth/enroll` is required before protected pages open. One method is needed on a supported device. The password-only fallback appears when the device has neither a camera nor a platform authenticator, or after three failed attempts so nobody gets stuck. This rule is enforced in the browser only, like the route guards.

## 5. What is stored in the browser

| Key | Content |
| --- | --- |
| `se.face.v1` | By Firebase UID: `{descriptors[9][128], createdAt}` (numbers, no picture) |
| `se.biometrics.v2` | By Firebase UID: passkey `{credentialId, publicKey, algorithm, createdAt}` |
| `se.lock.v1` | `{firebaseUid, email, name, at}` while locked |
| `se.enroll.v1` | Firebase UID that still has to finish enrolment |

Face backup files downloaded by an older version (`smartevent-faces-….json`) should be deleted by hand.

## 6. Limits

- **Face ID can be fooled by a photo or video.** Do not rely on it to protect anything sensitive such as payments.
- **Unlocking a saved session is a convenience lock, not server-side security.** The Firebase session stays in the browser while locked, so someone with developer tools on this browser profile can get past the lock. Use *Sign out completely* on shared computers.
- Removing a method in the app does not delete the passkey from the device's own password manager.
- Passkeys are tied to the host name: one made on `localhost` does not work on another domain.
- Needs https or `localhost`.

## 7. Where the code is

| Part | File |
| --- | --- |
| Session, password and provider sign-in | `src/app/core/auth/auth.service.ts` |
| Face / fingerprint facade | `src/app/core/auth/biometric.service.ts` |
| WebAuthn | `src/app/core/auth/webauthn.service.ts` |
| Face recognition | `src/app/core/auth/face.service.ts`, camera panel `src/app/shared/ui/face-capture/`, models `public/models/face/` |
| Device records | `src/app/core/auth/biometric-store.ts` |
| Enrolment and settings cards | `src/app/shared/ui/biometric-settings/` |
| Scan animation | `src/app/shared/ui/biometric-visual/` |
| Pages | `src/app/features/public/auth/` |

## 8. Hand test (needs a real device)

1. On `http://localhost:4200`, register a test account and set up Face (allow the camera, follow the three head positions).
2. Choose *Logout*, then use the Face card on the login page. Also try with another person: it must be refused.
3. Lock again, type a wrong password, reload: you must still be signed out.
4. In My Profile remove both methods; the next *Logout* is a full sign out.
5. Provider mode: enrol, *Sign out completely*, then sign in with a card without typing anything.
