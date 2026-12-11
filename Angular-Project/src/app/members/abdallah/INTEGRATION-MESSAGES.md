# Integration messages and patches (10 Dec 2026)

Two ready-to-apply patch files are in [`patches/`](patches/). **I did not apply either one**: they change other owners' files. Both were built and checked in a separate scratch copy of the repository: they type-check, the production build passes and the i18n check passes. Each one applies cleanly to the current tree.

```powershell
# from the repository root, as the file's owner
git apply --check Angular-Project/src/app/members/abdallah/patches/<file>.patch   # dry run, changes nothing
git apply Angular-Project/src/app/members/abdallah/patches/<file>.patch
```

## To Yaqeen: record the condition and the unit codes at hand-over (`INV-06`, `INV-05`)
File: `patches/yaqeen-inv05-inv06.patch` (3 of your files: `rental.service.ts`, `company-manage-rentals.component.ts`, `company-manage-rentals.component.html`; +80 / -2 lines).

> Hi Yaqeen. Today `returnCheck.conditionBefore` is always empty and nothing writes `unitCodes`, so the damage assessment has no baseline and QR unit history is always "no recorded movement". The patch makes "Mark as delivered / picked up" ask for the condition at hand-over (pre-filled from the product, no schema change: it uses the existing `returnCheck.conditionBefore`) and, only for products that have unit codes, the codes that go out (pre-filled with the first free ones from `freeUnitCodes()`; a code that another overlapping rental holds is refused). On return, the details show the baseline and a hint when the returned condition is worse. The damage-charge rule and your `RENT-11` settlement are not touched, and neither is the `?demo=1` code.
> **Needs the team's approval:** only the optional `unitCodes` array on `rentals` (the condition part needs none). If it is not approved, drop the `unitCodes` lines; the condition part works alone.

## To the Starter owner: shared image components (`IMG-01`)
File: `patches/starter-img01-shared-image-components.patch` (moves 2 files with `git mv`, edits `company.module.ts`, `marketplace.module.ts` and my Manage Products page; +12 / -20 lines).

> Hi. IMG-01 asks for an image-URL form field in `shared/`. The decision is in `DECISIONS.md` section 4: photos are external links with a placeholder when the link is empty or broken. The patch moves `SafeImageComponent` (already used on Product Details, Compare and the package page) and `ImageUrlFieldComponent` (the editable list of photo links with preview and the shared validation) into `shared/components/`, imports the field in `CompanyModule`, and makes Manage Products use it instead of its inline photo rows. Both components are standalone and use only design-system variables and the existing translation pipes. Apply it as one change: the Manage Products page needs the `CompanyModule` import. Other owners (Tariq's company gallery, Dana's service photos) can adopt the same field later.

## To Tariq: three small notes (no patch needed unless you want the shared rule changed)
- **Delivery slug.** My helper now uses the live slug `delivery`; nothing of yours changed. Delivery stays `kind: 'service'`.
- **Overdue units.** Product Details, packages, the date filter and Compare now keep a unit that is out past its end date (no recorded return) unavailable on every later date (`core/services/overdue-hold.ts`). Your `equipment-calendar.ts` still frees it for dates after today (`holdWindow` sets `to` to tomorrow for an overdue rental), so the cart and checkout can still sell it. If you want one rule everywhere, change that line in `holdWindow` to hold until `9999-12-31` and re-check `equipment-calendar.spec.ts` and `pending-hold-expiry.spec.ts`; I did not touch your file.
- **AI products.** The adapter now gives the engine its own category words. Any other source of AI products must do the same (CROSS-TEAM-ISSUES.md item 20).

## Order of application (if the owners agree)
1. Starter owner: IMG-01 patch (independent of everything else).
2. Yaqeen: INV-06 / INV-05 patch (the condition part first; the `unitCodes` part after the team approves the field).
