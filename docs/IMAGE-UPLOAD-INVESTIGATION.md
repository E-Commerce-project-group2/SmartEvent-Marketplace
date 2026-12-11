# Image Upload Infrastructure — Investigation & Recommendation

**Status: investigation and proposal only. Nothing has been implemented, no dependency installed, no external account created, no shared model changed, no live data touched.** This revisits open decision 13 (`docs/BUSINESS-RULES.md`: *"Where are photos stored, given MockAPI stores text only? → External image URLs or fixed demo images"*) and the reasoning recorded in `core/services/image-links.ts`'s own header comment: *"an upload host would need a key in the browser, and base64 inside records makes lists slow, so a link is the simplest rule that works."* That reasoning was correct when written; this document re-examines it now that the team has asked for real file uploads.

---

## 1. What exists today (confirmed by reading the code, not assumed)

- **Every** image field in the app — Products, Packages, Company/Service Provider profiles during registration, the AI photo tools — is one of two things:
  1. A **pasted external URL** (`shared/components/image-url-field/image-url-field.component.ts`, backed by `core/services/image-links.ts`'s `ImageLink { url, alt }` shape and `MAX_IMAGE_LINKS = 8`). Today this component has exactly **one** consumer in the whole codebase: Manage Products (via `features/company/company.module.ts`). No other member currently uses it.
  2. A **local-only, ephemeral file read** (`<input type="file">` in the AI Seller Assistant / Image Enhancer / Condition Checker): the browser reads the file into memory for one AI request and never stores it anywhere.
- Neither is a real upload-and-host flow. MockAPI itself only stores text (confirmed again here), so a real upload needs a *separate* storage service that returns a URL MockAPI can hold — exactly as `image-links.ts`'s own comment already identifies.
- The data **MockAPI actually stores** is already just `{ url: string, alt: string }[]` — a plain array of links. This matters a lot for the recommendation below: whichever upload service is chosen, it only has to produce a URL that gets written into this exact same field. **No product, package, company or user record needs a new field or a different shape** — a Cloudinary/Firebase/Supabase URL is stored exactly like a pasted URL is today, and every page that already reads `product.images[0].url` through `SafeImageComponent` needs no change at all.

## 2. Required user experience (from your brief) — how each maps to this existing shape

| Requirement | How it fits the existing `{url, alt}[]` contract |
|---|---|
| Select images directly from the device | New: a real `<input type="file">` that uploads, instead of a text field |
| Drag and drop | New: standard HTML5 drag/drop events feeding the same upload function |
| Image previews | Already solved: `SafeImageComponent` already renders any URL with its own placeholder/fallback; a local preview before upload finishes is a local `URL.createObjectURL()`, replaced by the real hosted URL once the upload succeeds |
| Replace and remove | Already solved at the data level: it's still just editing an array of `{url, alt}` entries, exactly what `ImageUrlFieldComponent` already does — only how a new entry is created changes |
| Multiple images where required | Already solved: `MAX_IMAGE_LINKS`/`MAX_IMAGES` already cap this at 8; unchanged |
| Validate format and size | New, but client-side only: reuse the exact convention already used by the AI photo tools (JPG/PNG/WEBP, 10 MB — see `core/ai/utils/media.ts`'s existing limits, already shown to companies as *"Choose a JPG, PNG or WEBP picture up to 10 MB"*) so the rule is consistent with what's already on screen elsewhere in this same page |
| Preserve existing product images | Already solved: existing `images` arrays (pasted URLs or, later, uploaded ones) keep working unchanged — nothing needs migrating, since `SafeImageComponent` only cares that a URL loads, not where it came from |
| Remove manual URL inputs from user-facing forms | The new component **replaces** `ImageUrlFieldComponent`'s usage in the two forms in scope; `ImageUrlFieldComponent` itself is left in the codebase, untouched, for now (see §6) |

---

## 3. The three services, compared

| | **Cloudinary** | **Firebase Storage** | **Supabase Storage** |
|---|---|---|---|
| New account needed | Yes (new, free, **no credit card**) | **No new account** — same Firebase project this app already uses for Auth | Yes (new, free) |
| Free tier (verified via current docs, December 2026) | 25 "credits"/month, shared across storage + bandwidth + transformations; **1 credit = 1,000 transformations, or 1 GB storage, or 1 GB bandwidth** — e.g. roughly 10 GB storage + 10 GB bandwidth + 5,000 transformations in one practical split | **As of February 3, 2026, Cloud Storage for Firebase no longer has a free tier at all** — it now requires the pay-as-you-go **Blaze** billing plan (a payment method must be attached to the project, even if usage stays at $0) | ~1 GB file storage, ~5 GB egress/month, free project **pauses automatically after about one week with no activity** (resumed manually from the dashboard) |
| New npm dependency | **None** — an unsigned upload is one plain `HttpClient` POST with `FormData`, no SDK required | None (the `firebase` package is already a dependency, `11.10.0`) — but see the blocker below | Yes — `@supabase/supabase-js` |
| Setup complexity | Low: create one "unsigned upload preset" in the Cloudinary dashboard (public cloud name + preset name, both safe to commit the same way the existing public Firebase config already is) | Low technically, **but requires enabling Blaze billing** on the project first | Medium: new project, write Row-Level-Security policies, new SDK, and this app has no existing Supabase Auth to tie those policies to |
| Security model | Unsigned-preset restrictions (allowed formats reliably enforced by the preset; **file-size limiting via the preset is inconsistent per Cloudinary's own docs**, so client-side size validation is the real safety net either way) | Firebase **Security Rules** tied to `request.auth` — in principle the best-integrated option, since this app already authenticates every user through Firebase Auth | RLS policies — would need a parallel auth bridge, since this app's real authentication is Firebase, not Supabase |
| Violates an existing, documented team decision? | No | **Yes** — `docs/ARCHITECTURE.md`'s own recorded agreement is *"Firebase Authentication only for login and registration. No other Firebase product."* Using Storage would directly contradict that, on top of now also requiring billing to be enabled | No |
| Built-in image handling | Automatic resizing/format conversion available (reduces client-side image-processing work) | None built in | None built in |

**Sources used for the current free-tier figures** (checked December 2026, since these terms change and I did not want to rely on stale training data): Cloudinary's own billing documentation (cloudinary.com/documentation/billing_and_plans, cloudinary.com/documentation/developer_onboarding_faq_free_plan — 25 credits/month, no credit card required); Firebase's pricing page and its storage-changes FAQ (firebase.google.com/pricing, firebase.google.com/docs/storage/faqs-storage-changes-announced-sept-2024 — Blaze now required for Cloud Storage); Supabase's own FAQ (supabase.com/kb/faqs/platform/free-project-pausing — free projects pause after about a week of inactivity) and its pricing page (supabase.com/pricing — ~0.5 GB database / ~1 GB file storage).

## 4. Recommendation: **Cloudinary**

In order of why, most decisive first:

1. **Firebase Storage is effectively disqualified**, independent of the team's own existing rule against using it: as of February 2026 it requires the paid Blaze plan to use at all (a payment method must be on file for the project), which is a materially bigger ask than "create one new free account" — and it would also mean formally reversing a decision the team already wrote down and agreed to. I'm not recommending the team revisit that decision given this new information; if anything, this confirms the original "Firebase: Auth only" boundary was the right call.
2. **Supabase's free tier is the smallest** (≈1 GB files) and, more importantly, **pauses the entire project after about a week with no activity** — a real problem for a student project that isn't touched every day. It would also need a brand-new SDK dependency and a parallel authentication story this app doesn't have.
3. **Cloudinary needs no new dependency at all** (a plain HTTP POST, matching `CONTRIBUTING.md`'s "do not add dependencies without asking" in the best possible way — there is nothing to ask about), needs no payment method, and its free tier is purpose-built for exactly this use case (image hosting with automatic format/size handling), which neither general-purpose BaaS product offers out of the box.

**Recommended: Cloudinary, using an unsigned upload preset for direct browser-to-Cloudinary uploads.** This keeps the app's architecture exactly as simple as it is today — no backend of its own is needed to sign upload requests, consistent with the rest of this Angular+MockAPI app having no server component.

## 5. Proposed architecture (not built — for approval)

Keeps the existing `ImageLink { url, alt }` contract everywhere; only how a new entry is *created* changes.

- **New, standalone component**: `shared/components/image-upload/image-upload.component.ts` (same pattern as the already-standalone `SafeImageComponent`/`ImageUrlFieldComponent` — a drop-in replacement with the same `[links]` / `(linksChange)` two-way contract `ImageUrlFieldComponent` already uses, so a consuming form's TypeScript needs **zero changes**, only its template swaps which component tag it uses).
  - Drag-and-drop zone + a visible "choose files" button (device picker).
  - Client-side validation first (format + 10 MB size, same limits already shown elsewhere in this app), before ever calling the network.
  - A local preview (`URL.createObjectURL()`) the instant a file is chosen, replaced by the real Cloudinary URL once the upload resolves; a clear per-image error state if an upload fails (never a silently missing image).
  - Remove/replace per image, reusing `SafeImageComponent` for the thumbnail exactly as `ImageUrlFieldComponent` already does.
- **New, pure-function-first service**: `core/services/image-upload.service.ts` — a thin wrapper around one `HttpClient.post()` to Cloudinary's upload endpoint with `FormData` (`file`, `upload_preset`), returning the hosted `secure_url`. Validation logic (format/size) stays in a separate, pure, unit-testable function (matching this codebase's existing style of keeping rules framework-free), e.g. `core/services/image-upload-rules.ts`.
- **New environment config** (`environments/environment.ts` / `environment.development.ts`), following the exact pattern already used for `faqUrl`/`disputesUrl` (empty string = "not set up yet", a page/service checks for that and degrades gracefully): `imageUpload: { cloudName: '', uploadPreset: '' }`. Both values are public, non-secret identifiers (same category as the Firebase config already committed in this repo) — safe to commit once the team has them, but **empty until the team approves and creates the account**, so nothing here can silently start trying to upload anywhere.
- **No new MockAPI field, no `Product`/`Package`/`Company` model change** — confirmed above, the stored shape is already just `{url, alt}[]`.

### Affected files, if and when this is approved and built

| File | Change |
|---|---|
| `shared/components/image-upload/image-upload.component.ts/.html/.css` (new) | The new component |
| `core/services/image-upload.service.ts` (new) | Cloudinary POST wrapper |
| `core/services/image-upload-rules.ts` (new) | Pure format/size validation, mirrors `image-links.ts`'s style |
| `environments/environment.ts`, `environment.development.ts` | Add the two empty config keys |
| `members/abdallah/products/manage/manage-products.component.html` | Swap the Add/Edit Product photo rows from `<app-image-url-field>` to the new component (same bound field, no TS change beyond the import) |
| `members/abdallah/products/package-editor.ts` / the package form's photo field | Same swap, for the Equipment Package's single `photoUrl` |
| `features/company/company.module.ts` | Import the new standalone component, same way `ImageUrlFieldComponent` is imported today |
| `docs/BUSINESS-RULES.md` (open decision 13), `docs/UX-GUIDELINES.md` (the "known gap" note from the Products/Categories/Inventory audit) | Updated to record the decision once approved |

**Explicitly not touched, so nothing is forced on anyone else:** `shared/components/image-url-field/image-url-field.component.ts` stays exactly as it is — it has no other consumer today, but if any other member's page ever wants it, it still works unchanged. Nobody's registration forms, company profile pages, or anything outside the stated scope (Add/Edit Product, Equipment Packages) would be touched.

### Dependencies

**None need installing for this plan.** Cloudinary's unsigned upload is a plain HTTP POST already expressible with Angular's built-in `HttpClient` — no SDK. This was a deciding factor in the recommendation, not an afterthought.

### What the team needs to do before any of this can be built (not done by me)

1. Approve Cloudinary as the service (or pick a different option from §3 — I can revisit this document if so).
2. **Create the free Cloudinary account** and **one unsigned upload preset** (cloud name + preset name) — an external account creation, explicitly left to you/the team, not done here.
3. Decide the preset's allowed formats and (if desired) a Cloudinary-side folder, in addition to the client-side checks this app will run regardless.

### Rough implementation plan, for a later approval to actually build it

1. Add the two environment keys (still empty) and the pure validation function — no network calls yet, fully unit-testable offline.
2. Build `ImageUploadService` + `ImageUploadComponent`, tested against a disposable test image, **not** against any live product or package record.
3. Swap Manage Products' Add/Edit Product photo field first (smallest blast radius, already this module's own file).
4. Swap the Equipment Package photo field.
5. Update `BUSINESS-RULES.md`/`UX-GUIDELINES.md` to mark this decided and done.
6. Leave `ImageUrlFieldComponent` in place, untouched, for any other member who wants it later.

---

## 6. Summary

| Question | Answer |
|---|---|
| Simplest reliable solution? | **Cloudinary** — no new dependency, no payment method, generous free tier, built for exactly this |
| Does it touch any shared model? | No — the stored shape (`{url, alt}[]`) is unchanged everywhere |
| Does it force other members to change anything? | No — only Manage Products' and the Package editor's own files change; `ImageUrlFieldComponent` and every other page keep working exactly as today |
| What's blocked until you approve? | Creating the Cloudinary account, installing nothing (none needed), writing any of the new files above, and touching the two in-scope forms |

Nothing in this document has been implemented. Waiting for your decision on the service (§4) before any of §5's files are created.
