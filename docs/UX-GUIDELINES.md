# Mandatory Global UI/UX Rules

**Status:** documented app-wide per the team's instruction (2026-12-11). **These rules apply to the whole platform and every member's pages, but this document only records them — it does not authorize any one person to change another member's files.** Implementation stays inside each owner's own modules; adopting these rules elsewhere needs that owner's own decision, same as any other cross-module change in this project.

Owner of this document: Abdallah (products/categories/inventory). Written at the team's request to have one place the rules live; not a unilateral redesign mandate for pages this module doesn't own.

## The rules

1. **Prioritize simplicity and ease of use.** When two designs do the same job, ship the one with fewer decisions for the user to make.
2. **Selection first, manual typing last.** Offer a dropdown, a picker, or a suggested list before a free-text field, wherever the valid values are known in advance (a category, a company, an existing product). Free text is for the cases a list genuinely can't cover (a description, a custom note).
3. **Newly created records appear first by default, while essential business sorting still applies.** A company's own new product should be easy to find right after adding it — but not at the cost of a sort order the business genuinely depends on (e.g., Advanced Search's price/rating/popularity sort still exists as explicit alternatives; "newest first" is the *default*, not the only option).
4. **Never expose internal technical ids to users.** A slug, a name, or a human-readable reference belongs in the UI; a raw numeric or UUID `id` belongs in a URL or a developer tool, not in a label a customer or company reads.
5. **Generate codes and default values automatically wherever possible.** Don't make a person invent an arbitrary value (a prefix, a count, a reference number) when the system already has enough context to propose one sensibly.
6. **All image inputs support local file uploads instead of manually typed image URLs,** with preview, replacement, and removal, reusing one shared image-upload mechanism and storage approach across the app — not a different ad hoc solution per page.
7. **Minimize unnecessary fields, buttons, badges, and steps.** A control earns its place by doing something a user actually needs; a purely decorative or redundant one should go.
8. **Consistent responsive design and Arabic RTL support** across every page, not just the ones built most recently.

## Rule 6, resolved for Products and Packages (2026-12-11)

This note originally said rule 6 could not be satisfied anywhere in this app, because "there is nothing to reuse for a real upload-and-store flow" beyond a pasted link or the AI tools' one-request-only file reads. **That claim was wrong — it just hadn't been found yet.** `core/auth/image-upload.ts` already compressed and stored registration photos (profile, logo, cover) as `data:image/jpeg;base64,…` addresses in MockAPI, before this note was written. Once found, the team decided to use the same approach for Products and Packages: see `docs/IMAGE-UPLOAD-INVESTIGATION.md` §7 for the measured MockAPI request-size ceiling (102,400 bytes), the real compressed-image sizes behind the chosen "3 photos, medium quality" target, and what was built — `core/services/image-compression.ts` and the reusable `shared/components/image-upload/image-upload.component.ts`, now used by Add/Edit Product and the Package form.

**What this resolves and what it doesn't:** rule 6 is now met for Abdallah's own modules (Products, Packages). It does not reach Company/Service Provider profile pages, the AI tools, or any other member's forms — those still use their own, pre-existing mechanisms (the registration one already did real uploads; others still use a pasted link). Whether another page adopts the same `ImageUploadComponent` is that page's own owner's call, same as any other cross-module change in this project; `ImageUrlFieldComponent` is left in place, unchanged, for anyone who still wants it.

## Where this has and hasn't been applied yet

This document exists to state the rule, not to claim it's been rolled out. As of 2026-12-11, within Abdallah's own modules: rules 1, 4, 7 and 8 are largely already the existing practice (see the Products/Categories/Inventory compliance audit for specifics); rules 2, 3 and 5 have known gaps (documented per-feature in that same audit's UX-rules review); rule 6 is now resolved for Products and Packages (see above) — not yet reviewed for any other page. No other member's pages were reviewed against these rules — that review, and any change, is each owner's own call.
