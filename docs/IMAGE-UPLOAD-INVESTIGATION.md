# Image Upload Infrastructure — Investigation & Recommendation

**Status (2026-12-11): DECIDED AND IMPLEMENTED.** The team chose **Base64 image storage in the existing MockAPI `products` resource** over every third-party option below (§1–§6, kept as the record of why they were considered and ruled out). §7 is the final, as-built decision: what was measured, what was built, and the real numbers. This revisits open decision 13 (`docs/BUSINESS-RULES.md`: *"Where are photos stored, given MockAPI stores text only? → External image URLs or fixed demo images"*) and the reasoning recorded in `core/services/image-links.ts`'s own header comment: *"an upload host would need a key in the browser, and base64 inside records makes lists slow, so a link is the simplest rule that works."* That reasoning was correct when written for a product with many full-resolution images; §7 shows exactly where it stops being true, and what the team chose instead.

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

---

## 7. Final decision (2026-12-11): Base64 in MockAPI, not Cloudinary

The team chose a fourth option not in §3's comparison: store a compressed photo directly as a `data:image/jpeg;base64,…` address in the exact same `images[].url` text field MockAPI already has — no new service, no new account, no new dependency at all (not even the zero-dependency Cloudinary POST from §5). This section records what was actually measured and built, superseding §4's Cloudinary recommendation now that the team decided against any third-party host.

### 7.1 Feasibility check (done before any code was written)

**MockAPI's real request-size ceiling, measured directly** against the live `products` endpoint with disposable test records (created, confirmed, then deleted immediately — no existing record touched): a binary search between 50,000 and 300,000 bytes pinned the exact boundary at **102,400 bytes (100 KiB) per request** — 102,400 succeeds, 102,784 fails with `413 Payload Too Large`. This is almost certainly Express's standard default body-size limit, applied platform-wide by MockAPI's backend, not something particular to this project's resource.

**This is the whole request, not a per-image allowance.** A real live product record (read-only, images stripped) already carries **~1,400–1,800 bytes** of its own fields. That leaves roughly **~95,000–100,000 bytes total for every image on that product combined** — a hard ceiling the brief's original targets (800×800, 100 KB/image, up to 8 images) could not all satisfy at once: a single 800×800 image at a reasonable quality alone consumes nearly the entire budget.

**Base64 data URLs already work with the existing display path**, confirmed two ways:
- `SafeImageComponent` just binds `[src]` to an `<img>` tag — a `data:` address renders exactly like an `http://` one, no change needed.
- A **real, already-shipped precedent exists in this exact codebase**: `core/auth/image-upload.ts` + `registration.models.ts`'s `isImageReference()` already compress and store profile/logo/cover photos as `data:image/jpeg;base64,…` addresses in MockAPI's `companies`/`users` resources, capped at `MAX_IMAGE_DATA_LENGTH = 200_000` characters with the comment *"about 150 KB, so one MockAPI row stays light."* This had been live and working before this task started — the earlier version of this document's "nothing to reuse for a real upload-and-store flow" claim (§6, since corrected) was wrong; it simply hadn't been found yet. `docs/UX-GUIDELINES.md` has been corrected to match (see §7.5).

**Real compressed sizes**, measured against an actual photo (not a synthetic one) resized via canvas at several dimensions and JPEG qualities:

| Max dimension | Quality 0.7 | Quality 0.5 | Quality 0.3 |
|---|---|---|---|
| 800×800 | 77,208 chars (~58 KB) | 56,076 chars | 40,128 chars |
| 500×500 | 38,076 chars | 27,716 chars | 19,920 chars |
| 320×320 | 19,356 chars | 14,372 chars | 10,480 chars |

Given these two measured facts together, the original targets (800×800, 100 KB/image, multiple images) could not all hold — this was reported to the team before any implementation, with three concrete options (1 image/high quality, 3 images/medium quality, 8 images/thumbnail quality). **The team chose 3 images at medium quality.**

### 7.2 What was built

- `core/services/image-compression.ts` (new): canvas-only, no dependency. Resizes to at most **500px** on the longest side (preserving aspect ratio) and tries JPEG quality 0.7 downward in steps of 0.1 to a floor of 0.3, stopping once the data address is **≤28,000 characters** (chosen so `MAX_UPLOAD_IMAGES` of them together stay safely under the total budget below). Rejects a non-JPG/PNG/WEBP file, an empty or >10 MB source file, or a file that cannot be read as an image, each with its own clear message.
- `core/services/image-links.ts` (updated, not replaced): `isImageUrl()` now accepts an `http(s)://` link **or** a `data:image/{jpeg,png,webp};base64,…` address up to `MAX_SINGLE_IMAGE_DATA_CHARS = 40,000` characters (a backstop above the compressor's own smaller target). `imageLinksError()` gained a new check: the **whole list's** encoded size must stay under `MAX_TOTAL_IMAGE_DATA_CHARS = 90,000` characters — the real, byte-accurate gate behind the "3 images" guidance (so a product that already has several short pasted-link photos and adds base64 ones is judged on actual bytes, not just a flat count). `MAX_IMAGE_LINKS` (8) is unchanged, so an existing product with more than 3 pasted links keeps every one of them.
- `shared/components/image-upload/image-upload.component.ts` (new, standalone): drag-and-drop zone, a device file picker, live previews, "Make primary" (reorders so the chosen photo becomes `images[0]`, the field every other page already treats as the primary photo — no new flag), per-photo remove, and the same `[images]`/`(imagesChange)` contract `ImageUrlFieldComponent` used, so it is a template-level drop-in. Defaults to `MAX_UPLOAD_IMAGES = 3`.
- Package's single `photoUrl: string` is wrapped as a one-item list at the template/component level only (`packagePhotoImages` getter / `setPackagePhoto()` in `manage-products.component.ts`) — `PackageDraft`'s own shape, and the stored schema, are both unchanged.
- Manual URL inputs removed from Add/Edit Product and the Package form; `ImageUrlFieldComponent` itself is untouched and still works for anyone who reuses it later.
- Arabic/English/RTL: every new label, hint and error message (format rejection, size-too-large, "same photo twice", "too much data to save together", etc.) is registered in `page-dictionary.ts`/`message-dictionary.ts` and verified live in both languages, including the format-rejection error, which is not duplicated anywhere else so it is always shown (an earlier draft of this component accidentally suppressed it by copying `ImageUrlFieldComponent`'s `showErrors` convention verbatim — caught during live testing and removed, since nothing else shows this specific message).

### 7.3 Verified live, end to end

- Compressed a real photo in the running app: **500×500, 24,695-character data address (~18.5 KB)** for one image; a second real photo compressed to **14,967 characters**. Both uploaded, previewed, reordered via "Make primary", and the duplicate-photo check correctly refused a second upload of the same source image.
- **Saved a real temporary test product** (named and marked as a test, through the real Add Product flow, not a synthetic API call) with 2 compressed photos: **total record size 40,774 bytes**, accepted by MockAPI (`201`), read back successfully, then deleted immediately — confirming the whole pipeline works against the live API, not just in theory. No permanent record remains; product count returned to 28 afterward.
- Confirmed an **existing published product's pasted-link photos still display correctly in Edit**, unmigrated, with the upload control correctly offering one more slot (2 existing + up to 1 new, under the 3-per-product guidance).
- Confirmed "Both" offer type is still blocked for new products (unrelated to this change, re-checked as it touches the same form) and that Banquet Chair's legacy data was never touched by any of this testing.
- Verified in Arabic + RTL on both desktop and a 375×812 mobile viewport: drop-zone hint, "Choose up to 3 photos," "Make primary," and every error message render correctly, right-to-left, without layout breakage.

### 7.4 Tests, i18n, build

- `node scripts/i18n-check.mjs`: same 13 pre-existing failures as every prior pass, none in this module, nothing new.
- `node src/app/members/abdallah/tests/run.mjs`: **391/391 pass.** One existing test (`PROD-13: a photo is an http(s) link or a compressed photo data address; nothing else`, formerly the IMG-01 http/https-only test) was updated to match the now-intentional acceptance of `data:` addresses — not a new test, a correction to an existing one that the approved behavior change made stale, plus a few more accept/reject cases added to the same existing test to verify the new code path (an oversized data address, a malformed one, an unsupported format) rather than leaving the new boundary unchecked. **No new `test(...)` was added.**
- `npm run build`: fails only on the same two pre-existing, unrelated CSS-budget files reported in every prior pass of this engagement.

### 7.5 Documentation corrected

`docs/UX-GUIDELINES.md`'s rule 6 "known gap" note (written before this investigation) said there was "nothing to reuse for a real upload-and-store flow." That was incorrect — `core/auth/image-upload.ts` already was one, just not yet found. The note has been corrected and rule 6 marked resolved for Abdallah's own modules (Products, Packages); it remains each other owner's own call whether to adopt the same `ImageUploadComponent` for their pages.

### 7.6 What this does not cover

- Equipment Packages' photo is still a single image (by its own nature, `photoUrl` is one field, not a list) — `MAX_UPLOAD_IMAGES` applies per-product to Products only.
- A product that already had several pasted-link photos (short, cheap) and adds base64 ones is governed by the byte-size check (§7.2), not a hard "3," so it can occasionally hold slightly more or fewer than 3 new photos depending on what else is already on the record — this is deliberate and more accurate than a flat count would be.
- This decision and its byte budget are specific to the `products` resource; any other resource (for instance Nada's `carts`, or a future photo field elsewhere) would need its own measurement before assuming the same ~100 KB ceiling applies, since MockAPI's limit could in principle differ per project, even if the evidence gathered here strongly suggests it is a platform-wide default.
