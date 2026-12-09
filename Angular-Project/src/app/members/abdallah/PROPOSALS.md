# Proposals that need team approval (Abdallah)

Nothing in this file is implemented against shared contracts or live MockAPI data. Each proposal says what exists today, the options, a recommendation, who must approve, and what is already prepared. Source: *Updated Team Work Packages, revision 02* (9 Dec 2026): `INV-05` QR Tracking ("equipment identifiers"), `INV-06` Condition Records ("document the condition before and after a rental"), `PROD-12` Equipment Packages. Decision 6 of that document says QR and similar packages are **expansion proposals that need team approval**, not confirmed requirements, and [BUSINESS-RULES](../../../../../docs/BUSINESS-RULES.md) lists unit tracking as postponed (`AIF-23`).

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
