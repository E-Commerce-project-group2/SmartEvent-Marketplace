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

## Known gap, reported here rather than worked around

Rule 6 (local file uploads, reusing one shared mechanism) cannot be satisfied anywhere in this app today, for any page, equipment packages included. Confirmed by inspecting the whole codebase: every image input in the app — Products, Packages, Company profiles, the AI photo tools — is one of two kinds, and neither is a real upload:
- A **URL text field** (`shared/components/image-url-field/`): the person pastes a link to an image already hosted somewhere else. No file ever leaves their browser.
- A **local-only file picker** (used only by the AI tools — Seller Assistant, Image Enhancer, Condition Checker): the browser reads the file into memory to send to the AI model for *that one request*, then discards it. It was never meant to, and cannot, produce a persistent image URL for a product, package, or profile.

This isn't an oversight in one page — it's the project's own recorded foundational decision (`docs/BUSINESS-RULES.md`, open decision 13: *"Where are photos stored, given MockAPI stores text only? → External image URLs or fixed demo images"*), because MockAPI itself only stores text, not files, and the project has no file-hosting service of its own. **There is nothing to "reuse" for a real upload-and-store flow — building rule 6 for real would mean standing up actual image storage (and someone to own it, most likely the Starter owner, since it touches `IMG-01` and every member's image fields, not just Abdallah's).** That is a team-level infrastructure decision, not a one-page UI swap, so per the instruction to stop and report rather than build a one-off alternative, this has not been implemented anywhere, including for Equipment Packages. See the Products/Categories/Inventory compliance audit, Part 7, for the specific decision needed before Equipment Packages' photo field can be changed.

## Where this has and hasn't been applied yet

This document exists to state the rule, not to claim it's been rolled out. As of 2026-12-11, within Abdallah's own modules: rules 1, 4, 7 and 8 are largely already the existing practice (see the Products/Categories/Inventory compliance audit for specifics); rules 2, 3 and 5 have known gaps (documented per-feature in that same audit's UX-rules review); rule 6 is blocked platform-wide for the reason above. No other member's pages were reviewed against these rules — that review, and any change, is each owner's own call.
