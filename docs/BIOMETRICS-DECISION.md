# Face and fingerprint sign-in: decision (BIO-01)

Owner: Tareq. Status: **Phase 05 assessment done; Face ID and fingerprint through the device passkey implemented; the browser-camera face matcher stays switched off; real biometric login blocked** (see the table below). TASKS.md still asks the team to approve this decision.

## 0. Phase 05 result (read this first)

| Task | Status | What is true |
| --- | --- | --- |
| BIO-01 Feasibility | **Done** (assessment) | Section 2 and this table. |
| BIO-02 Fingerprint | **Partial: enrolment, settings, cancel, fallback and revoke done; secure login BLOCKED** | The page cannot ask for a fingerprint, only for "the device verifies the user" (fingerprint, face or PIN, the device decides), so it is called **Device unlock**. It is verified in the browser against a locally stored public key and then unlocks a Firebase session that is already saved in this browser. That is a convenience lock, not server-verified authentication. A new Firebase session from a passkey needs a trusted verifier (provider mode: an OpenID Connect provider with passkeys, behind Firebase Identity Platform). None is configured, so this is **blocked on external infrastructure**. |
| BIO-03 Face | **Face through the device: implemented, not verified on a real device. Browser-camera matcher: switched off (blocked)** | **Device face (Face ID, Windows Hello face, Android face unlock)** is the same WebAuthn passkey as fingerprint. By the member's choice, login, the enrolment step after registration and My Profile show **two buttons, Face ID and Fingerprint**, but both make the same passkey call: **neither button forces a face or a finger**. The device decides whether it checks the face, the finger or its PIN, and the screens say so. One passkey per account and device covers both (a second passkey for the same account would replace the first on most devices), so turning on one turns on both and removing one removes both. A line under the buttons names the device's check (Apple: Face ID or Touch ID; Windows: Windows Hello face, fingerprint or PIN; Android: face unlock or fingerprint); the name comes from the user agent and is only a label. No face or fingerprint data reaches the page. The browser face matcher has no liveness check (a photo passes), keeps numeric templates in localStorage and is verified only by the page. It must never open an account, so `FACE_SIGN_IN_ENABLED = false`: no new face is stored, the camera is never opened, the login page does not offer it. Older saved face data is shown as "saved earlier, not used" and can be removed (that card only appears while such data exists). A WebAuthn credential cannot be forced to be a face. Enabling it needs an external verification service with liveness. No general AI vision model is used for identity. |
| BIO-04 Settings | **Done** | My Profile and the enrolment step: availability check, status with date, turn on, remove, password confirmation (last 5 minutes) before turning on or removing, password fallback always available, no raw biometric ever handled. |

Rules that always hold: the password always works; unlock re-checks Firebase, the account status, the company approval and the role (the same `applyIdentity` path as a password login); a suspended, rejected or pending account cannot turn it on and is refused on unlock; nothing biometric goes to MockAPI.

**Verified by tests (fakes, no device):** the passkey verifier with real WebCrypto (correct signature passes; cancel, bad signature, missing user-verification flag, other site, other challenge and another device's key are refused), enrolment and revoke rules, restricted accounts, face switched off, settings flows. **Not verified:** a real fingerprint, Windows Hello, Face ID, Touch ID or Android sensor; real Firebase; provider mode.


## 1. Constraints

- Firebase Authentication only: no backend of our own, no custom database, no Firestore.
- No passwords or face images stored anywhere; no fingerprint data in the app at all.
- **Exception chosen by the owner:** Face ID keeps numeric face descriptors in `localStorage`, so it works on a laptop with an ordinary camera and no PIN.
- No secret keys in Angular.

## 2. Findings

| Topic | Finding |
| --- | --- |
| Firebase and passkeys | The web SDK has no native passkey sign-in. Custom tokens need a server. OpenID Connect providers work from the browser alone (Firebase Authentication with Identity Platform). |
| Face and fingerprint | **WebAuthn** (verified on Windows, macOS, iOS and Android by browser support only; not run on a real device in this project) lets the device check the user (Face ID, Touch ID, Windows Hello, Android). The page only gets a signed answer. It **cannot choose** face or fingerprint: the device decides, and may offer its PIN. |
| Face on an ordinary camera | WebAuthn cannot do it: without a Windows Hello camera the device only offers a PIN. The earlier version used `@vladmandic/face-api` in the browser. It has **no liveness check** (a photo can pass) and is now **switched off** (section 0). The safe alternative is an external verification service with liveness detection. The old JSON backup / restore files were not brought back. |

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

After the account is created, `/auth/enroll` is shown once before protected pages open. Device unlock is optional there: **Continue with email and password only** is always available (unsupported device, cancelled or failed prompt included). Enforced in the browser only, like the route guards.

## 5. What is stored in the browser

| Key | Content |
| --- | --- |
| `se.face.v1` | By Firebase UID: `{descriptors[9][128], createdAt}` (numbers, no picture) |
| `se.biometrics.v2` | By Firebase UID: passkey `{credentialId, publicKey, algorithm, createdAt}` |
| `se.lock.v1` | `{firebaseUid, email, name, at}` while locked |
| `se.enroll.v1` | Firebase UID that still has to finish enrolment |

Face data an older version saved stays in these keys until removed in My Profile. Face backup files downloaded by an older version (`smartevent-faces-….json`) should be deleted by hand.

## 6. Limits

- **Face is off** because it can be fooled by a photo or video.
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

1. On `http://localhost:4200`, register a test account and press *Face ID* or *Fingerprint* on the enrolment step (Windows Hello face, Face ID, Touch ID or a fingerprint sensor must be set up on the device first).
2. Choose *Logout*, then press *Face ID* on the login page and look at the camera, then repeat with *Fingerprint* (the device may show the same prompt for both). Cancel the prompt once: nothing must open.
3. Lock again, type a wrong password, reload: you must still be signed out.
4. In My Profile remove both methods; the next *Logout* is a full sign out.
5. Provider mode: enrol, *Sign out completely*, then sign in with a card without typing anything.
