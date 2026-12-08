# Biometric sign-in: feasibility study and decision (BIO-01)

Owner: Tareq. Status: **implemented, waiting for team approval** (TASKS.md asks the team to approve this decision; the code in BIO-02, BIO-03 and BIO-04 follows it).

## 1. Question

Can the app offer **Fingerprint ID** and **Face ID** sign-in when:

- login is Firebase Authentication only (email and password),
- there is no backend of our own (only MockAPI as a data store), and
- the rule is: raw fingerprints, face images, biometric templates and sensitive enrolment data are **never stored in MockAPI**.

## 2. Findings

| Topic | Finding |
| --- | --- |
| Firebase Authentication | Has no built-in fingerprint, Face ID or passkey sign-in for the web SDK. Sign-in methods are email/password, phone, and social providers. Custom tokens need a server (Admin SDK), which we do not have. |
| Fingerprint | **Feasible with WebAuthn** and a *platform authenticator*: Windows Hello, Touch ID, Android fingerprint. The browser asks the device to verify the user; the page never sees the fingerprint, only a signed answer. Needs a secure context (https or localhost). |
| Face | **Feasible in the browser** with `@vladmandic/face-api` (TensorFlow.js, MIT licence): detect a face in the camera stream, turn it into a 128-number descriptor and compare distances. Works offline once the models (about 7 MB) are served from the project. No server needed. |
| Mapping to the Firebase uid | Firebase cannot sign someone in from a biometric alone, and we must not keep the password. So a biometric **unlocks a Firebase session that already exists on the device**. The enrolment is stored per `users.id` on this device. |
| Privacy | WebAuthn: only a public key and credential id are kept (public data, useless to an attacker). Face: only a 128-number descriptor, no photo. Both are in `localStorage` of this browser. |
| Device support | Fingerprint: needs a built-in sensor or screen-lock authenticator. Face ID: needs a camera. Both are hidden or disabled when missing. |

## 3. Decision

| Method | Chosen approach | Stored where |
| --- | --- | --- |
| Fingerprint ID | WebAuthn platform authenticator, user verification required. The signature of a random challenge is verified in the app with the public key saved at enrolment. | Public key + credential id: `localStorage`, this device only. **Nothing in MockAPI.** |
| Face ID | Camera + `@vladmandic/face-api`. No blink or liveness check (removed for speed and ease of use). Match = distance to an enrolled sample of at most 0.5. | 9 descriptors (numbers, no image): 3 straight, 3 turned right, 3 turned left: `localStorage`, this device only. **Nothing in MockAPI.** |
| Fallback | Email + password always works. | Firebase |

### The "lock" flow (how a biometric maps to the account)

1. The user signs in with email and password and, in **My Profile > Biometric sign-in**, turns on fingerprint and/or Face ID for this device. (Registration offers the same choice.)
2. Instead of *Logout*, the account menu offers **Lock**. The Firebase session stays on the device, the app behaves as signed out, and a small lock record (`userId`, `firebaseUid`, email, name) is remembered locally.
3. On the login page the user sees **Sign in with fingerprint / Face ID**. After the check passes, the app loads the profile of the locked session. No password is typed and none is stored.
4. **Logout** removes the Firebase session completely, the lock record is deleted, and the next sign in needs the password. The same happens if the Firebase session expires or the account is suspended.

## 4. What is stored (exact list)

| Where | What |
| --- | --- |
| MockAPI | **Nothing biometric.** |
| Firebase | Nothing biometric (email/password account only). |
| Browser `localStorage` key `se.biometrics.v1` | per `users.id`: passkey `{credentialId, publicKey, algorithm, createdAt}` and/or face `{descriptors[9][128], createdAt}` |
| Browser `localStorage` key `se.lock.v1` | `{userId, firebaseUid, email, name, at}` while locked |

Camera frames are processed in memory and never saved or uploaded.

## 5. Limits (read before trusting it)

- **It is a convenience lock, not server-side security.** There is no backend that checks the biometric. Anyone who can already read this browser profile's storage could remove the lock. The persisted Firebase session has the same exposure with or without this feature.
- **There is no face liveness check.** A photo or video of you held to the camera, a 3D mask or a close look-alike could pass. Face ID must not protect anything sensitive such as payments. Distance 0.5 is stricter than the library default (0.6) to reduce false matches.
- Face descriptors are personal data. They are device-local and are deleted by *Turn off* or *Remove all biometrics from this device*. Clearing browser data also removes them.
- Enrolment is per browser and device. A new device needs a password sign in first.
- Fingerprint needs https or `localhost`. Face ID needs camera permission.
- WebAuthn credentials created for `localhost` do not work on another host name (the relying party id is the host name).
- The 7 MB face models are loaded only when a face feature is opened, so normal pages are not slowed down.

## 6. Where the code is

| Part | File |
| --- | --- |
| Device storage | `src/app/core/biometrics/biometric-store.ts` |
| Fingerprint (WebAuthn) | `src/app/core/biometrics/webauthn.service.ts` |
| Face recognition | `src/app/core/biometrics/face.service.ts`, camera panel `src/app/shared/ui/face-capture/` |
| Facade | `src/app/core/biometrics/biometric.service.ts` |
| Lock / unlock | `AuthService.lock()` and `AuthService.unlock()` |
| Settings (BIO-04) | `src/app/shared/ui/biometric-settings/` (shown in My Profile) |
| Login buttons | `src/app/features/public/auth/pages/login/` |
| Register opt-in | `src/app/features/public/auth/pages/register/` |
| Face models (copied from the npm package) | `public/models/face/` |

## 7. How to test by hand

1. Run the app on `http://localhost:4200`, sign in as a demo account, open **My Profile**.
2. Fingerprint: *Turn on* and confirm with Windows Hello / Touch ID. Open the account menu, choose **Lock**, and use **Sign in with fingerprint** on the login page.
3. Face ID: *Turn on*, allow the camera, follow the on-screen steps (straight, right, left). Lock, then **Sign in with Face ID**: wait for "Face recognized".
4. Fallback: on the locked login page type the email and password instead. Logout and confirm the biometric buttons are gone.
