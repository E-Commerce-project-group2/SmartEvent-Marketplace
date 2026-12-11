# QR / Unit-Code Integration — Handoff to Yaqeen

**From:** Abdallah (`products`, `PROD-01`/`PROD-06`/`INV-05`)
**Status:** Proposal and specification only. **Nothing in this document has been implemented.** No file listed below has been edited by Abdallah. This is the "exact patch" already drafted in `members/abdallah/PROPOSALS.md` (`INV-05`), pulled into its own document so it's easy to hand off and track on its own.
**Why this exists:** the team decided (2026-12-11) to keep the QR equipment-tracking feature — it's explicitly mentioned as an optional capability in the original brief's AI feature #23. The identification/generation/printing/lookup half is already built and tested on Abdallah's side. The other half — recording which physical units actually went out on a rental, and came back — lives in your `rentals` resource and your delivery/return screens, and hasn't been built yet.

---

## 1. What already exists (Abdallah's side — no action needed from you here)

- `products.tracking` (optional field, already live): `{ prefix: 'CH', first: 1, count: 20 }`. A product's unit codes are derived, never stored individually: `CH-0001` … `CH-0020`.
- `core/services/unit-codes.ts`: `unitCode()`, `unitCodes()`, `qrText()` (encodes `SE-<companyId>-<productId>-<code>`), `parseQrText()`, `isUnitOf()`, `lookupUnit()`, `labelsHtml()` (printable label sheet), and the function that matters most to you — **`freeUnitCodes()`** (see §2).
- `core/services/qr-code.ts`: a real QR encoder (no external library), used to render the label sheet.
- Manage Products: a company can give a product a code range and print labels.
- Inventory page: a lookup field ("type or scan a code to see which unit it is") and a per-unit history view.

None of this writes to `rentals`. It only reads `products.tracking` and, where it exists, `rentals[].unitCodes` — which is why the Inventory page currently says, honestly: *"Which rental holds a unit is shown when the rental records its codes at hand-over, which is not done yet."*

## 2. What's missing — the one thing this handoff asks for

**A new optional field: `rentals.unitCodes: string[]`** — the specific unit codes handed over for that rental, same length as `quantity`. That's the only schema change. Nothing on `products` changes, nothing on `orders` changes (this proposal is rental-only, matching how `freeUnitCodes()` is already scoped).

### `freeUnitCodes()` — the function you'd call

Already written, tested, and exported from `core/services/unit-codes.ts`. Signature:

```ts
function freeUnitCodes(
  tracking: Tracking | null | undefined,       // product.tracking
  rentals: readonly RentalWithCodes[],          // every rental of this product (any status)
  productId: string,
  start: string, end: string,                   // the rental period being handed over
  quantity: number,
  today: string,
  bufferDays = 0,                                // product's prep buffer, from equipment-calendar.ts
): { codes: string[]; shortBy: number; untracked: number }
```

It returns the first `quantity` codes that aren't already held by another overlapping rental that recorded codes. It already knows how to skip codes held by rentals whose window (including your buffer/transit/overdue logic) overlaps the requested period — you don't need to re-derive any of that.

### Where to call it — your two integration points

**(a) Handover** (wherever you mark a rental `delivered`/picked up — currently `RentalService.updateCompanyStatus` in `features/customer/rentals/rental.service.ts`):

1. Before writing the status change, call `freeUnitCodes(product.tracking, allRentalsOfThisProduct, productId, rental.period.startDate, rental.period.endDate, rental.quantity, todayInAmman(), bufferOfProduct(product))`.
2. Show the returned `codes` to the company (which physical units are going out) — or accept an explicit list from the delivery form if you want the company to confirm/adjust which codes.
3. Write the chosen codes to `rental.unitCodes` as part of the same status-change write.
4. If `shortBy > 0` (not enough free codes) or `untracked > 0` (some overlapping rentals never recorded their codes), that's informational, not necessarily blocking — your call how strict to be. The product may simply have more physical units than labelled ones.

A ready-to-paste signature change was already drafted (unused, not applied) in `members/abdallah/PROPOSALS.md`:

```ts
// signature: add one optional parameter at the end of updateCompanyStatus
async updateCompanyStatus(id, companyId, actorId, status, demo, condition?, notes?, damageCharge = 0, unitCodes?: string[]) {
  ...
  if (status === 'delivered') {
    if (unitCodes?.length) (update as { unitCodes?: string[] }).unitCodes = unitCodes;
  }
}
```

**(b) Return** — when a rental is marked returned/overdue-resolved, there's no new requirement from the QR side: the codes stay on the rental record as history (that's what makes `unit-history.ts`'s per-unit movement trail work — "every rental that recorded its code, oldest first"). You don't need to clear or re-validate anything at return; the codes simply stop being "taken" once the rental's status is no longer in `['approved', 'delivered', 'overdue']` (already how `lookupUnit()` and `freeUnitCodes()` both filter — see the status list in `unit-codes.ts`).

## 3. Expected behavior once this is wired up

- The Inventory page's "Unit codes and QR labels" lookup will start showing a real `activeRentalId` for a scanned/typed code, instead of always `null`.
- `freeUnitCodes()`'s double-handout protection goes from "always reports every code as free" (today, since no rental has ever had `unitCodes`) to actually excluding codes that are out with another customer on an overlapping period.
- `unit-history.ts`'s per-unit movement trail starts showing real rentals instead of an empty list.
- No existing behavior changes for a rental that never records `unitCodes` — the field is optional everywhere it's read, by design, exactly like `products.tracking` is optional. A company that never sets up unit codes for a product sees no difference at all.

## 4. What this handoff explicitly does *not* ask for

- No change to `orders` — this is scoped to `rentals` only, matching how the original proposal was written.
- No change to any existing `rentals` field or status value.
- No change to the delivery/shipment module (`members/dana/delivery/`, `core/integration/delivery-cycle.ts`) — unit codes are about which physical chair/table went out with a customer's rental, not about which shipment leg carried it. If you think these should connect, that's a separate conversation with Dana/Tariq, not part of this handoff.
- No change to Abdallah's own files is needed from you to make this work — `freeUnitCodes()`, `lookupUnit()`, and `unit-history.ts` already read `rentals[].unitCodes` optionally and will "just work" the moment you start writing it.

## 5. Sign-off needed before you build this

Per the team's own rule (`docs/BUSINESS-RULES.md`, "Known limitations of MockAPI"), adding a field to another member's resource (`rentals`) is a contract change and needs your approval as its owner, plus the team recording it as decided (today it's still listed as a *proposal* in `members/abdallah/PROPOSALS.md`, not an approved item). This document is that proposal, handed to you directly — nothing will be built or changed until you say so.
