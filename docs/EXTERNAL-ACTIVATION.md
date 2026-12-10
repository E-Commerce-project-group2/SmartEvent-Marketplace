# External activation steps

Everything below is already implemented in the Angular code. Each item only needs an outside resource that cannot be created from the repository. Checked on 2026-12-09 with read-only `GET` requests: no `disputes` or AI audit collection exists in any of the five configured MockAPI projects (all answered HTTP 404).

MockAPI collections are created in the MockAPI dashboard (there is no API for creating a collection). MockAPI does not enforce authorization, ownership or status rules: the checks in the code guide honest users only.

## 1. Disputes resource

- **Create**: a collection named `disputes` in an approved team MockAPI project.
- **Configure**: `disputesUrl: 'https://<project>.mockapi.io/<prefix>/disputes'` in `environment.ts` and `environment.development.ts`.
- **Schema** (`core/integration/disputes/dispute.rules.ts`):

| Field | Type | Rule |
|---|---|---|
| `id` | string | MockAPI id |
| `customerId` | string | `users.id` of the claimant |
| `companyId` | string | supplier `companies.id` (copied from the transaction) |
| `sourceType` | `'order' \| 'rental' \| 'booking'` | exactly one transaction |
| `sourceId` | string | id in `orders`, `rentals` or `bookings` |
| `sourceLabel` | string | e.g. `Order SE-0012` |
| `reason` | `'not_delivered' \| 'damaged' \| 'not_as_described' \| 'late' \| 'billing' \| 'other'` | |
| `description` | string | 20 to 1500 characters |
| `status` | `'open' \| 'under_review' \| 'resolved' \| 'rejected'` | open -> under_review / resolved / rejected; under_review -> resolved / rejected; resolved and rejected are final |
| `resolution` | string | required decision note when resolved or rejected |
| `history` | `{ status, at, byRole: 'customer' \| 'admin', note }[]` | append only |
| `createdAt`, `updatedAt` | ISO string | |

- **Fixture** (one row for a test): `{ "customerId": "<test customer>", "companyId": "<its supplier>", "sourceType": "order", "sourceId": "<an order of that customer>", "sourceLabel": "Order …", "reason": "late", "description": "The delivery arrived two days after the agreed date.", "status": "open", "resolution": "", "history": [{ "status": "open", "at": "…", "byRole": "customer", "note": "" }], "createdAt": "…", "updatedAt": "…" }`.
- **Verify after activation**: customer opens a dispute at `/account/disputes`; a second one on the same transaction is refused; supplier sees it read-only at `/dashboard/company/disputes` or `/dashboard/service-provider/disputes`; admin moves it to under review and resolves it with a note at `/dashboard/admin/disputes`; a resolved dispute cannot change. No refund or penalty is applied (none is approved).

## 2. AI operational audit store

- **Create**: a collection named `aiAudit` in an approved team MockAPI project.
- **Configure**: `aiAuditUrl: 'https://<project>.mockapi.io/<prefix>/aiAudit'` in both environment files.
- **Schema** (`core/ai/services/ai-audit.service.ts`, only these fields are ever sent): `requestId` (random string), `at` (ISO), `actorRole` (`customer|company|service_provider|admin`), `capability` (`ai:use`), `tool` (string), `result` (`allowed|denied|failed|cancelled`), `reason` (fixed code), `durationMs` (number or null), `model` (string), `localId` (string). No prompt, conversation, arguments, tokens or personal data.
- **Limit**: MockAPI accepts writes and reads from any client, so this is operational telemetry, not a tamper-proof audit trail. A secure trail needs a server-side writer, which the approved architecture does not include.
- **Verify**: use one AI tool, then open `/admin/ai-audit` as admin; the page shows "Shared store".

## 3. Exchange rates (requirement #31, C46) — activated

- **Source (approved by Tariq on 2026-12-09)**: `https://open.er-api.com/v6/latest/JOD` (ExchangeRate-API free endpoint, no key). Configured in both environment files. Checked live on 2026-12-09: `result: success`, `base_code: JOD`, published `2026-12-09T00:02:32Z`.
- **Behaviour**: only USD, EUR, GBP, SAR, AED, KWD, QAR and EGP are offered; the publish time is the provider's own `time_last_update_unix`; the table is cached 6 hours in the browser and ignored when older than 48 hours, dated in the future, failed (`result` not `success`) or not based on JOD; the navbar shows "Rates by ExchangeRate-API" with a link and the date (the provider's terms ask for attribution). JOD stays the contractual amount everywhere.
- **Verify in a browser**: pick USD in the navbar; product, cart, checkout and order pages show both amounts; block the address and clear `se.rates.v1` from local storage: the site falls back to JOD only.

## 4. Passkey sign-in (Face ID, Touch ID, Windows Hello, Android)

Provider mode is implemented (`AuthService.passkeyProvider`, `BiometricService`): Firebase `OAuthProvider` with `prompt=login`, link-only (a provider identity not linked from an existing SmartEvent account is refused), status/role/company re-checked through the same path as a password login. Steps (also in `docs/BIOMETRICS-DECISION.md` §3):

1. Firebase console: upgrade Authentication to Identity Platform.
2. At a passkey-capable OpenID Connect provider: create a web app, redirect URI `https://smartevent-marketplace.firebaseapp.com/__/auth/handler`, passkeys with user verification required, other login methods off where the provider allows it.
3. Firebase > Authentication > Sign-in method: add the OIDC provider (issuer, client id; any secret only in the console).
4. Set `passkeyProviderId` (e.g. `oidc.passkey`) in both environment files.
5. **Verify on a real device**: sign in with password, link the passkey in My Profile (recent password required), sign out completely, sign in with the passkey, confirm a suspended test account is refused, unlink and confirm it no longer works.

The browser cannot tell which modality the device used; the UI says "device unlock". Face sign-in with the browser face matcher stays switched off.

## 5. ComfyUI (image generation, 11 live AI tests)

`C:\Users\user\Desktop\ComfyUI` is a source checkout without a Python environment (PyTorch is not installed) and without the approved checkpoint (`models/checkpoints/` holds only the placeholder). Steps:

1. Create a Python environment in that folder and install PyTorch for the installed GPU, then `pip install -r requirements.txt`.
2. Put `sd_xl_base_1.0.safetensors` (the checkpoint named in `core/ai/config/ai.config.ts`) in `models/checkpoints/`.
3. Start it with `python main.py --listen 127.0.0.1 --port 8188`.
4. **Verify**: `GET http://127.0.0.1:8188/system_stats` answers; `node src/app/core/ai/tests/run.mjs live` reports `comfy:true, checkpoint:true` and the 11 image tests pass.

## 6. Delivery provider (DEL-01, DEL-02, CART-08, REV-09)

The `Delivery` category exists (`categories` id 15). Two approved companies now exist in it: Swift Event Logistics (id 11) and North Route Delivery (id 12), each with live contracts and shipments. Steps to extend or re-verify this:

1. Run `node scripts/migrate-delivery-setup.mjs` (dry run) and check that it lists the providers and no blocker.
2. A supplier creates a contract covering a governorate at `/dashboard/company/delivery` (fee and fee payer, or fee left empty to be quoted).
3. **Verify**: a customer checkout to an address in a covered governorate shows the delivery quote; the supplier requests the outbound shipment; the provider moves it to delivered at `/dashboard/service-provider/deliveries`; a rental gets a return leg; the customer can leave a verified delivery review (REV-09). A full signed-in pass of this checkout-to-delivered flow has not been run yet - the two providers' existing contracts/shipments were created directly, not walked through the UI end to end.

## 7. FAQ store (Decision 18, AD51)

- **Create**: a collection named `faq` in an approved team MockAPI project.
- **Configure**: `faqUrl: 'https://<project>.mockapi.io/<prefix>/faq'` in both environment files.
- **Schema** (`core/integration/faq-knowledge.ts`): `questionEn`, `answerEn`, `questionAr`, `answerAr` (strings, question up to 200 and answer up to 2000 characters, both languages required), `status` (`draft|published|archived`), `version` (integer), `order` (integer), `versions` (`{ version, status, questionEn, answerEn, questionAr, answerAr, at, byUserId }[]`, last 20), `createdAt`, `updatedAt`, `publishedAt` (ISO or null).
- **Limit**: MockAPI lets any client write; the administrator check is in the app only.
- **Verify**: as admin at `/dashboard/admin/ai-knowledge`, save a draft, publish it, edit it (version 3), archive it; the Contact page shows the entry only while published (in the selected language); the assistant answers from it only while published.

## 8. Shared resources that still need a collection

`disputes` (§1), `aiAudit` (§2) and `faq` (§7) were checked with read-only `GET` requests on 2026-12-09 in all configured MockAPI projects and answered 404. No collection was created and no shared record was written by this work.
