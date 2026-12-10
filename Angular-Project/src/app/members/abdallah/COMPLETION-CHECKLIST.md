# Abdallah: final completion checklist (10 Dec 2026)

**Meaning of the marks.** ✅ built, merged-main compatible and covered by the focused tests, the production build and (where it has a screen) a browser check against in-memory fixtures. 🟡 complete on my side, waiting on an approval or on another owner. ⛔ genuinely incomplete or unverified.
Nothing was run signed in on a real account. `TASKS.md` is **not** marked: `AGENTS.md` says a task is struck through only when it is built, tested and verified, and the real sign-in check was never done.

Guest-flow verification run (this pass): Products & Inventory 315/315, auth 231/231, integration 194/194, booking 29/29, Dana 7/7, AI 75/75, i18n OK, tsc clean, build passes.

Previous verification run (commit `a587aaa`): Products & Inventory 291/291, integration 194/194, auth 225/225, booking availability 29/29, Dana delivery 7/7, AI offline 75/75, i18n check OK, `tsc` clean (app and specs), production build passes with no warning.

## Original TASKS.md
| Task | Mark | Evidence | Open point |
|---|---|---|---|
| `CAT-01` categories, `CategoryService` | ✅ | `core/services/category.service.ts`, admin page uses create/update/deactivate | - |
| `PROD-01` products contract, stock pools, rental terms, availability periods | ✅ (decision 28 approved by Tariq only) | `product-record.ts`; round-trip test saves and reads back every field the task lists; late fee and early-return policy are now editable | 🟡 team confirmation of decision 28 |
| `IMG-01` image handling | 🟡 | decision (external links + placeholder), one link rule, `SafeImageComponent` on 4 pages, `ImageUrlFieldComponent` built | Starter owner applies `patches/starter-img01-shared-image-components.patch` |
| `PROD-02` search contract | ✅ | `product-search.ts`, `search.service.ts` | - |
| `PROD-03` listing | ✅ | filters incl. event date, pagination, packages, link to Advanced Search; stock rule unified | - |
| `PROD-04` details | ✅ | buy and rent panels, comments slot, periods, overdue units unavailable | comments need Marwa's thread data (registered by Tariq) |
| `PROD-05` compare | ✅ | up to 3 products, dates, availability, cost, weight | - |
| `PROD-06` manage products | ✅ | add, edit with stale-update guard, archive, restore, safe delete, packages tab, AI panels | inline photo rows until the IMG-01 patch is applied |
| `PROD-07` admin status API | ✅ | `ProductService.setStatus` | - |
| `PROD-08` item picker | ✅ | `members/abdallah/products/picker` | - |
| `PROD-09` statistics feed | ✅ | `product-stats.ts` | - |
| `SRCH-01` advanced search | ✅ on my side | `searchAll` (products, services of approved companies, companies) and the search section; verified in the browser | Dana and Tariq may register `SEARCH_PROVIDERS` |
| `INV-01` inventory page | ✅ | counts follow the shared hold rule; verified in the browser | - |
| `INV-02` `StockService` | ✅ | re-reads before writing, refuses below zero and below active rentals, apply-once ids | order code should pass a request id (CROSS-TEAM-ISSUES #9) |
| `INV-03` low-stock alerts | ✅ | `lowStockAlerts`, notification on the owner | - |
| `INT-03` catalog end to end | ✅ | hidden non-approved companies in listing, search and details; browser check | - |
| `QA-02` validation and states | ✅ | every page I own has loading, error and empty states (audited); form rules tested | four new labels use the English fallback in Arabic (item 4 below) |
| `QA-09` responsive and links | ✅ | six pages and four dialogs checked at 375 and 768 px with no horizontal overflow | - |

## Revision 02 and the follow-ups
| Task | Mark | Evidence | Open point |
|---|---|---|---|
| `CAT-03` Delivery category | ✅ | live row id 15 (`kind: 'service'`, slug `delivery`); my helper uses the same slug; a test ties my slug to the auth, company and delivery lookups and to the sample row | - |
| `PROD-10` archive | ✅ | archive, restore, safe delete rules and tests | Yaqeen's approval should accept archived products (CROSS-TEAM) |
| `PROD-11` cargo | ✅ | weight and size per unit, shipment totals | companies must enter real values |
| `PROD-12` equipment packages | ✅ (decision 29 approved by Tariq) | storage, Packages tab, package page, listing, price and availability from the engine, cargo, component warning; Tariq's customization builds on it | 🟡 team confirmation of the stored shape; no package discount (not in scope); Sara decides moderation |
| `INV-04` sale and rental conflicts | ✅ | pools stay separate; floor and conflict list on the shared hold rule; overdue units stay held | - |
| `INV-05` QR and unit tracking | 🟡 | `products.tracking`, derived codes, QR labels, lookup, `freeUnitCodes()`; **144 of 144 codes decoded exactly by an independent decoder** (`verification/qr-decode-check.mjs`) | Yaqeen records `unitCodes` (patch ready); team approval of `tracking` and `rentals.unitCodes`; no camera or phone scan was run |
| `INV-06` condition records | 🟡 | one vocabulary; Inventory offers the listing update after a worse return | Yaqeen records `conditionBefore` (same patch) |
| `O13` stale-update guard | ✅ | `stale-update.ts`, tested | - |
| `O19` stock adjustment history | 🟡 | `products.stockAdjustments`, reason, apply-once id, history dialog | team approval of the field |
| `O07/O11` named comparables | ✅ | price advice lists the comparable listings | - |
| `AI-PROD-01` to `-05` | 🟡 | all five built; category mapping fixed this pass | ⛔ verified only with a stand-in model (`gemma3:4b` aliased); the specified models and ComfyUI are not installed |
| `ProductService.updateRating` | ✅ | wired by `reviewLinksFactory` | unverified reviews count in the average (Nada) |

## Guest shopping flow (added 10 Dec 2026)
| Item | Mark | Evidence | Open point |
|---|---|---|---|
| Guest browse, details, buy or rent, add to cart | ✅ | details and package pages; no MockAPI write | - |
| Guest cart view, quantity, remove, refresh, navbar count | ✅ | `CartService` guest API, cart page, navbar; browser run | - |
| Checkout needs a customer; return address kept through login, register, enrollment | ✅ (🟡 real sign in) | `roleGuard(['customer'])`, `returnUrl` tests, browser run | real Firebase sign in and registration not run |
| Merge into customer carts only, combined quantities, separate rental lines, nothing dropped | ✅ | `cart-merge.ts`, 11 service tests, browser run | - |
| Checkout revalidation incl. supplier approval | ✅ | `CartCheckoutService.quote`, 8 tests | - |

Details: `GUEST-SHOPPING-FLOW.md`.

## Genuinely incomplete or unverified
1. **No real signed-in verification** of any flow (Firebase login and registration were never done, including the guest flow's sign-in and register steps).
2. **AI:** `qwen3.5:9b`, `qwen3-vl:4b-instruct`, ComfyUI and SDXL were never run; the enhancer's enlarge-and-sharpen step is untested.
3. **QR:** a camera or phone scan was not run (the pane has no `BarcodeDetector`). Decoding by libquirc is verified.
4. **Arabic:** the four labels I added this pass for the late fee and the early-return policy use the English fallback (`| tr`), so they show in English in Arabic mode until Tariq adds dictionary entries; the same applies to the hand-over labels in Yaqeen's patch. Everything else I built is translated.
5. **Approvals** by the team (not only Tariq): decisions 28 and 29, `stockAdjustments`, `tracking`, `rentals.unitCodes`.
6. **Not done on purpose:** rental stock is not decremented (availability is calculated); no package discount; no new resources.
