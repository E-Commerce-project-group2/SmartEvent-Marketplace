# Proposals that need team approval (Abdallah)

Nothing in this file is implemented against shared contracts or live MockAPI data. Each proposal says what exists today, the options, a recommendation, who must approve, and what is already prepared. Source: *Updated Team Work Packages, revision 02* (9 Dec 2026): `INV-05` QR Tracking ("equipment identifiers"), `INV-06` Condition Records ("document the condition before and after a rental"), `PROD-12` Equipment Packages (open decision 29: where packages are stored). Decision 6 of that document says QR and similar packages are **expansion proposals that need team approval**, not confirmed requirements, and [BUSINESS-RULES](../../../../../docs/BUSINESS-RULES.md) lists unit tracking as postponed (`AIF-23`).

## INV-05: QR tracking (equipment identifiers)

### What exists today
- A product is a **listing with counters**: `stock.forSale` and `stock.forRent` are numbers. There is no record of an individual chair, so nothing can be scanned and matched to one unit.
- A rental stores `productId`, `quantity`, dates and a `returnCheck`. It does not say *which* units went out.
- The app has no QR or barcode library, and `package.json` belongs to the Starter owner.

### Options
| | Idea | Data change | Verdict |
|---|---|---|---|
| A | One QR per **product**, pointing to its page | None | Cheap, but it identifies a listing, not equipment. It cannot track anything. |
| B | A record per **unit** inside `products` (`units: [{ code, status, condition }]`) | Large. 10 chairs = 10 entries in one record | The stock counters would have to be derived from the units, which contradicts decisions 9 and 24. MockAPI replaces arrays whole on PUT, so two people editing units can overwrite each other. Not recommended. |
| C | **Codes handed out on a rental**: the product holds a code range, the rental records which codes it took | One small block on `products`, one array on `rentals` | Keeps the counters. Tracks the units that matter (the ones out with customers). **Recommended.** |

### Recommendation (option C)
- `products.tracking` (optional, mine): `{ prefix: 'CH', first: 1, count: 20 }`. Unit codes are derived (`CH-0001` to `CH-0020`); no per-unit records are stored. The count may not exceed `quantity`.
- `rentals.unitCodes` (optional, **Yaqeen's resource**): the codes handed over at delivery, same length as `quantity`. Overlapping rentals cannot be given the same code, which Yaqeen's delivery action can check.
- QR content: the code text only, for example `SE-<companyId>-<productId>-CH-0007`. No personal data and no price.
- Scanning: the browser's `BarcodeDetector` where it exists, with a typed-code fallback. Generating a QR image needs a small library.

### Approvals and dependencies
| Who | What |
|---|---|
| Team | Approve the feature (it is a proposal) and option C. |
| Starter owner | A QR library in `package.json`, or approval to draw QR codes without one. |
| Yaqeen | `rentals.unitCodes` and the delivery and return screens that would record and scan them. |
| Abdallah (after approval) | `products.tracking`, code generation and printing in Manage Products, a pure `unit-codes.ts` with tests. |

Risks: MockAPI cannot guarantee two companies never pick the same prefix (the code includes `companyId` and `productId`, so it stays unique); hand-over without a camera must still work (typed codes).

### Prepared now
Nothing to ship. The design above is the preparation; no code depends on it.

## INV-06: condition records (before and after a rental)

### What exists today
- `products.condition` is `new | like_new | good | fair` with a free-text `conditionNote` (mine).
- `rentals.returnCheck` is `{ conditionBefore, conditionAfter, damageCharge, notes, settlement }` (**Yaqeen's**). The company fills `conditionAfter` when it marks a rental returned, from `Like new | Good | Fair | Damaged`.
- `conditionBefore` is created as an empty string and is **never filled by the app**. Some live rentals have a value, but nothing in the app writes it, so it must have been typed directly into MockAPI.
- Three spellings meet: `like_new` (products and live rentals), `Like new` (the return form) and `Damaged` (the return form only; products cannot be damaged).
- There is no photo, no author and no time on the condition itself, and no way to see a product's condition history.

### Gaps
1. The condition at hand-over is not recorded, so a damage charge has nothing to compare with.
2. Two vocabularies, so a before and an after cannot be compared reliably.
3. After a damaged return the product keeps its old `condition`, so the next customer sees stale information.

### Proposal
1. **One vocabulary.** `core/services/condition.ts` (prepared, tested): `normalizeCondition` reads every spelling above, `conditionChange(before, after)` returns `same | worse | better | unknown`, `conditionLabel` gives the display text. It adds no field and is mine to ship now.
2. **Record the condition at hand-over (needs Yaqeen).** When the company marks a rental `delivered`, the form shows the product's current `condition` as the default and the company confirms or changes it. It is saved in the field that already exists, `returnCheck.conditionBefore`, so **no schema change** is needed. Optional later: `deliveryCheck { condition, notes, at, byUserId }`.
3. **Compare on return.** The return screen shows the before next to the after (`conditionChange`) and flags "worse" so the company can decide on a damage charge. The charge rule stays Yaqeen's (`RENT-11`).
4. **Keep the listing honest (mine, needs approval).** After a return that is *worse*, offer a one-click "Update the product's condition" in Manage Products. `condition` and `conditionNote` already exist. A product is never set to `damaged`; a damaged unit is taken out of stock with a stock correction instead.
5. **Photos (later, needs IMG-01).** Photo links follow the same external-URL rule as product images (open decision 13). Not proposed for now.

### Approvals and dependencies
| Who | What |
|---|---|
| Yaqeen | Step 2 and 3: the delivery action, the return screen, and using `conditionChange`. His files, his decision. |
| Team | Approve that `conditionBefore` is filled by the app at hand-over. |
| Abdallah | Step 1 (done, pure) and step 4 once approved. |

### Prepared now
`core/services/condition.ts` and `tests/condition.spec.ts`. They change nothing in the running app until Yaqeen's screens call them.

## PROD-12: equipment packages

### What exists today
- Services have their own `packages` inside `services` (Dana, `SERV-09`). Equipment has none.
- Open decision 29 asks where a package that combines products is stored, and has no answer. There are exactly 14 resources.
- A cart line, an order and a rental each point to **one** product, and the checkout prices, reserves and reduces stock **per product**.

### What is prepared and tested now (no storage needed)
`members/abdallah/products/package-rules.ts` is a pure engine. A package is a list of `{ productId, quantity }` of one company.
- **Validation** (`packageProblems`): 2 to 20 different products, whole quantities, all of the same company, all published and active.
- **Price, sale** (`checkPackageBuy`): the sum of the components. **Price, rental** (`checkPackageRent`): `rentalCost` per component, which is exactly what the cart checkout charges (each component keeps its own weekly rate, delivery fee and deposit).
- **Availability:** the number of whole packages every component can still supply. Sale stock, rental stock, the rentals on the dates and the lines already in the cart all count, through the same `checkBuy` and `checkRent` that Product Details uses. The strictest component decides the dates, and an error names the component.
- **Cargo** (`packageCargo`): `cargoForLines` over the components times the count. One component without weight or size makes the package a manual assessment.
- **Cart** (`packageCartLines`): one ordinary line per component, with the same line ids and prices as a single product, so the cart, its checks and the checkout need **no change**.
- 17 tests, including that a package's rental cost equals renting its components one by one.

Price, availability and stock are **calculated, never stored**, so a package can never be out of step with its products.

### Where to store the definition (needs the team)
| | Option | Verdict |
|---|---|---|
| 1 | A record in `products` with `isPackage: true` and `package: { items: [{ productId, quantity }] }`, name, description, images, category and a status. `ProductService.list / listByCompany / getById` return only ordinary products unless asked; a new `listPackages(companyId?)` returns packages. | **Recommended.** Keeps 14 resources and my ownership. The products URL is used only inside `ProductService`, so no other page sees a package by accident. |
| 2 | `services.packages` (Dana) | No: that is for services, and it is her resource. |
| 3 | A 15th resource `packages` | Cleanest, but it breaks "exactly 14 resources" and needs the team and the Starter owner. The fallback if option 1 is refused. |
| 4 | `companies.packages` (Tariq) | No: mixes two owners and bloats the company record. |

The record stores no price, stock or rating. Status reuses the product values (`draft`, `published`, `suspended`, `archived`).

### Behaviour after approval
- **Manage packages** in Manage Products: choose products from the company's own list and a quantity for each, name it, publish. The price and availability preview comes from the engine.
- **Listing and details:** a package card says "Package, N items". Details show the components, the sale price or the rental price for the chosen dates, how many packages are free, and the cargo. Add to cart adds the component lines.
- **A component changes:** if a component is archived (PROD-10), suspended or deleted, the package shows as unavailable and is hidden from customers, and the archive dialog lists the packages it breaks. A product that is in a package counts as a reference, so it cannot be hard-deleted.
- **Orders and rentals** appear per component, as they do today. No change for Yaqeen.

### Not included, and why
- **No package discount.** The checkout (Yaqeen) and cart (Nada) price each component on its own, so a discount shown on the package would not be charged. A discount needs a package id on the cart line (Nada's model) and a repricing step in the checkout (Yaqeen). It is the one thing that needs their code.
- **No grouping in the cart.** Components show as separate lines. Grouping by package needs an optional `packageId` on `CartLine` (Nada).
- **Equipment plus services** (decision 29's combined package) is a different, larger question for the team.

### Approvals and dependencies
| Who | What |
|---|---|
| Team | Option 1 (or 3) for storage; decision 29 for equipment-only packages. |
| Sara | Her admin product page lists through `ProductService.list`, so packages would not appear there. Moderation of packages needs a decision. |
| Yaqeen, Nada | Only if a discount or cart grouping is wanted. |
| Abdallah (after approval) | `ProductService.listPackages`, the record shape, Manage packages, the card and details, the archive and delete interplay. |

## Exact patches for other owners' files (not applied; full-scope pass, 9 Dec 2026)

**Superseded by real patch files:** [INTEGRATION-MESSAGES.md](INTEGRATION-MESSAGES.md) and `patches/*.patch` (built and checked in a scratch copy: type-check, production build and i18n check pass). The snippets below are kept for reference.

Each patch is small and is written so its owner can paste it. Nothing here is applied by Abdallah.

### Yaqeen, `INV-06` (condition at hand-over) and `INV-05` (unit codes)

`features/customer/rentals/rental.service.ts`, `updateCompanyStatus`: take the condition (and the unit codes) when the company marks a rental `delivered`, and store them in the fields that already exist or are proposed.

```ts
// signature: add two optional parameters at the end
async updateCompanyStatus(id, companyId, actorId, status, demo, condition?, notes?, damageCharge = 0, unitCodes?: string[]) {
  ...
  if (status === 'delivered') {
    // INV-06: the condition at hand-over, in the existing field (no schema change)
    update.returnCheck = { conditionBefore: condition ?? '', conditionAfter: '', damageCharge: 0, notes: '', ...(rental.returnCheck?.settlement ? { settlement: rental.returnCheck.settlement } : {}) };
    // INV-05 (optional, needs the team's approval of rentals.unitCodes)
    if (unitCodes?.length) (update as { unitCodes?: string[] }).unitCodes = unitCodes;
    // the codes to offer in the form: freeUnitCodes(product.tracking, rentalsOfProduct, productId, startDate, endDate, quantity, todayInAmman(), bufferOfProduct(product)).codes
    // (core/services/unit-codes.ts; it skips codes held by overlapping rentals under the same hold rule as availability)
  }
```
The Manage Rentals form pre-fills the select with `conditionLabel(normalizeCondition(product.condition))` from `core/services/condition.ts`, and on return shows `conditionChange(before, after)` ("worse" flags a possible damage charge). Inventory already reads `returnCheck.conditionAfter` to offer the listing update.

### Yaqeen, `PROD-01` (availability periods in the checkout)

`features/customer/rentals/availability.service.ts`, `availableUnits`, after the existing `rentalDateError` line:

```ts
import { periodError } from '../../../core/services/availability-periods';
...
if (periodError(product.availability, startDate, endDate)) return 0;
```
and `rental-estimate.ts` / `RentalService.getRentalProduct` need nothing else. Until then the pages of Products & Inventory refuse a rental that breaks the periods, but his checkout does not.

### Starter owner, `IMG-01`

Move `members/abdallah/images/safe-image.component.ts` and `image-url-field.component.ts` into `shared/` (they are standalone and use only design-system variables). In `features/company/company.module.ts` add `ImageUrlFieldComponent` to `imports`, so Manage Products can replace its inline photo rows with `<app-image-url-field [(links)]="draft.images">`.

### Dana and Tariq, `SRCH-02`, `SRCH-03`

```ts
// in their own module
providers: [{ provide: SEARCH_PROVIDERS, multi: true, useClass: ServiceSearchProvider }]
// ServiceSearchProvider implements SearchProvider { kind: 'service'; search(request: SearchRequest): Promise<SearchHit[]> }
```
`SearchService.searchAll()` then returns products and theirs together, sorted by price, rating or popularity.
