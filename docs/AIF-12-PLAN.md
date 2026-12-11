# Implementation Plan: AIF-12 AI Package Builder

Status: **plan only**. Tariq approved starting the plan in chat on 2026-12-10. No code is written yet. [TASKS.md](../TASKS.md) and [BUSINESS-RULES.md](BUSINESS-RULES.md#postponed-ai-features) still list AIF-12 as postponed. The open questions below must be answered before Task 1.

## Overview

The customer tells the assistant, in Arabic or English, what their event needs. For example: "a wedding for 150 guests on 20 March in Amman, a venue, catering, 150 chairs, a stage, budget 6,000 JOD". The assistant answers with **one package card** that groups equipment lines and service lines. Each line shows its price, read from the real records just now. The card also shows the total against the event budget, and what is still missing.

The customer reviews the card, removes any line they don't want, and presses **Allow** once. Every line is then checked again and put in the cart, and the card reports each line as added or refused. The customer does the rest from the cart:
- **Equipment:** paid at checkout (mock payment).
- **Services:** sent as booking requests with the same checkoutId. They are paid after the provider accepts them (decision 10) and are added to the same master order (decision 29).

The assistant never pays, never creates an order, and never trusts a price, a stock figure or an id that comes from the model.

## What already exists (reuse, do not copy)

| Piece | File | What it gives |
|---|---|---|
| Equipment cart proposal | `core/integration/ai-cart-proposal.ts` (`checkCartProposal`, `AiCartService.propose/add`, `sameProposal`) | Real price, stock, rental window, blocked periods, availability (`availableQuantity`), and the check that the price shown is the price added |
| Service cart lines | `core/integration/service-cart.ts`, `service-cart.service.ts` (`serviceLineProblem`, `serviceEstimate`, `ServiceCartService.add`, `requestAll(checkoutId)`) | Service, venue and catering lines in `cart.services`, with the provider's availability check and an estimate. The provider confirms the final price |
| AI tools | `core/ai/tools/registry.ts` | `preview_cart_item`, `add_to_cart`, `create_booking_request` (one line each, Allow/No), `search_services`, `recommend_equipment`, `calculate_budget`, `get_event_suggestions` |
| Agent loop | `core/ai/services/ai-agent.service.ts` | Write tools pause for Allow/No. **At most 4 tool rounds** (`AI_CONFIG.limits.maxToolRounds`), which is why a package cannot be built from many single-line calls |
| Mixed checkout | `features/customer/cart/cart-checkout.service.ts`, `master-order.service.ts` | One checkoutId and one master order for equipment and service requests |
| Pricing and availability | `rental-estimate.ts` (`rentalCost`, `rentalDays`), `equipment-calendar.ts` (`rentableUnits`, pending-hold expiry) | The canonical rules that the AI and checkout already share |
| Event budget | `features/customer/events/models/event.model.ts` (`budget.total`), `core/integration/event-budget-ledger.ts` | Budget, paid, confirmed and quoted totals for an event |

## Architecture decisions (proposed)

1. **Two new tools, deterministic in TypeScript.**
   - `preview_package` (read only): the model passes only the customer's **needs**: event type, date, guests, city, budget, the event id if any, and a list of wanted items such as `{ kind: 'equipment' | 'venue' | 'catering' | 'service', what: string, quantity? }`. TypeScript searches the real catalog and picks candidates with fixed, testable rules: available, approved supplier, in the city, cheapest that fits the need. It prices every line through `checkCartProposal` and `serviceEstimate` and returns the package.
   - `add_package` (write, one Allow): re-runs the checks, compares each line with what was shown, and adds the lines through the existing `AiCartService.add` and `ServiceCartService.add`.

   This fits within the 4-round limit, and the model never computes a price.
2. **One confirmation per package, with the lines visible.** The Allow dialog lists every line. Lines are independent: MockAPI has no transactions. One refused line does not undo the others, and the result says so line by line. No line is ever reported as added unless the saved cart holds it.
3. **Services stay requests.** Service lines carry `estimatedTotalAtAdd` and the label "the provider confirms the final price". They are excluded from "pay now".
4. **The budget is advice, not a block.** The package shows:
   - pay now (equipment, including deposit and delivery)
   - estimated later (services)
   - the remaining budget, read from `buildBudgetLedger` for the linked event

   Going over the budget shows a warning and keeps the lines.
5. **Missing needs are reported, not invented.** If nothing fits a need, the card says "no available offer for X", together with the reason: no stock, dates blocked, or no provider in the city.
6. **Bilingual.** Every new message goes through `| tr` with `msg2.*` entries (Arabic and English), and `scripts/i18n-check.mjs` must pass.
7. **No new external resource, no new model, no backend.** The feature uses the same local Ollama model, MockAPI and mock payment.

## Ownership

| File | Owner | Action |
|---|---|---|
| `core/integration/ai-package.ts` (new: pure selection and pricing rules), `ai-package.spec.ts` | Tariq (integration layer) | New |
| `core/integration/ai-package.service.ts` (new: reads catalog/stock, calls `AiCartService` and `ServiceCartService`) | Tariq | New |
| `core/ai/tools/registry.ts`, `core/ai/services/ai.service.ts`, `core/ai/tests/*` | Tariq (AI module) | Edit |
| `core/i18n/message-dictionary.ts` | Tariq | Edit |
| Assistant chat page, card rendering (`features/ai/…`) | Tariq (AI pages) | Edit, for the package card |
| `services/cart.service.ts`, `models/cart.model.ts` | **Nada** | Read and call only. **No change planned.** If a change turns out to be needed, ask Nada first |
| `product.service.ts`, `search.service.ts` | **Abdallah** | Call only |
| `service-catalog.service.ts`, `booking-availability.service.ts` | **Dana** | Call only |
| `rental.service.ts`, `availability.service.ts` | **Yaqeen** | Call only |
| `event.service.ts`, event model | **Marwa** | Read only (budget, guests, date) |

Ownership note: `core/ai/` and `core/integration/` are not in the ARCHITECTURE ownership table. They were built in Tariq's tasks, so they are treated as Tariq's here. The Starter owner should confirm this in the table.

## Task list (proposed TASKS.md entries; TASKS.md is not edited yet)

### Phase 1: Foundation

#### AIF-12-01: Package rules (pure)
**Description:**
- Add `ai-package.ts`: types for `PackageNeeds`, `PackageLine` and `Package`.
- Add `choosePackage(needs, facts, today)`, which picks one offer per need from facts the service has already read. Facts are products with stock and reservations, services with availability, and company status.
- It prices lines with the canonical functions only, and gives totals: pay now, estimated later, and over budget.

**Acceptance criteria:**
- [ ] The same needs and facts always give the same package. No line uses a price or id that is not in the facts.
- [ ] Equipment totals equal `rentalCost` and checkout for the same lines. Service lines equal `serviceEstimate`.
- [ ] An unavailable, blocked, unapproved or out-of-city offer is never chosen. A need with no offer is listed as missing, with a reason.

**Verification:** `ai-package.spec.ts` in `run-integration-tests.mjs`, and `tsc -p tsconfig.app.json`.
**Dependencies:** none (after the open questions). **Files:** 2 new. **Scope:** S.

#### AIF-12-02: Package service (reads and adds)
**Description:** Add `AiPackageService`:
- `preview(userId, needs)` reads the real records and calls `choosePackage`.
- `add(userId, needs, shown)` checks the package again, refuses any line whose price or availability changed, and adds the rest one by one through `AiCartService.add` and `ServiceCartService.add`. It returns a per-line result.

**Acceptance criteria:**
- [ ] Customer only (same guard as the cart tools). Nothing is added for another role or another user.
- [ ] A line is "added" only if the saved cart holds it. A changed price is refused with a message and is not added.
- [ ] A failure on one line leaves the others as they were and is reported.

**Verification:** a spec using the real services with stubbed HTTP (as in `direct-rental-master-order.spec.ts`), plus `tsc`.
**Dependencies:** 01. **Files:** 2 new. **Scope:** M.

### Checkpoint 1
- [ ] Integration suite and `tsc` pass. Review the selection rules with Tariq before any AI wiring.

### Phase 2: Assistant

#### AIF-12-03: `preview_package` and `add_package` tools
**Description:** Register the two tools in `registry.ts`:
- `preview_package` is a customer-only read.
- `add_package` is a customer-only write with `needsConfirm`. Its Allow dialog lists the lines.

Update the tool descriptions so that a request for "everything for my event" uses the package tools, not single-line calls.

**Acceptance criteria:**
- [ ] The offline AI suite includes the cases below, and the existing cart and booking tool tests still pass:
  - the package tools are refused for non-customers
  - nothing is written without Allow
  - "No" adds nothing
  - the arguments never carry prices
- [ ] A package request fits within `maxToolRounds` (preview, then add).

**Verification:** `node src/app/core/ai/tests/run.mjs` (offline) and `tsc`.
**Dependencies:** 02. **Files:** `registry.ts`, `ai.service.ts`, the AI test specs. **Scope:** M.

#### AIF-12-04: Package card in the chat
**Description:** Render the package as one card:
- the lines grouped as Pay now and Requests (services)
- the totals and the remaining budget
- missing needs with reasons
- removable lines before Allow

After Allow, show the per-line result and a link to the cart.

**Acceptance criteria:**
- [ ] Arabic (RTL) and English. Every string is in the dictionaries, and the i18n check passes.
- [ ] Removing a line before Allow removes it from what `add_package` receives.
- [ ] No "paid" or "booked" wording. Services say that the provider confirms the price.

**Verification:**
- i18n check, `tsc` and `ng build`, with the initial bundle under the unchanged 1.05 MB budget.
- Browser check on the dev server with a test customer account.

**Dependencies:** 03. **Files:** AI chat page and card components, `message-dictionary.ts`. **Scope:** M.

### Checkpoint 2
- [ ] All offline suites, i18n, `tsc` and the build pass.

### Phase 3: End to end

#### AIF-12-05: Live check and documentation
**Description:**
- Run the live AI suite with real Ollama on 3 scripted requests, in Arabic and English:
  - a full package
  - a request over budget
  - a request with a missing need
- Update DFD-COVERAGE (C14/C10 rows), BUSINESS-RULES (move AIF-12 out of "postponed") and TASKS.md once it is approved.

**Acceptance criteria:**
- [ ] The live suite passes with no regressions in the existing live tests.
- [ ] Mixed checkout with a package cart:
  - the equipment is paid
  - the services are sent as requests with the same checkoutId
  - one master order is created
- [ ] The docs state the limits honestly: client-side checks, no MockAPI transactions, and service prices that are estimates.

**Verification:** `node src/app/core/ai/tests/run.mjs live`, the integration suite, and the build.
**Dependencies:** 04. **Scope:** S.

### Checkpoint: complete
- [ ] Every acceptance criterion above is met and verified, and Tariq has reviewed the result.
- [ ] Only then is it marked done in TASKS.md.

## Risks and mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| The local model passes wrong ids or invents prices | High | The model sends needs only. TypeScript chooses, prices and re-checks, and an unknown id gives "missing", not a guess |
| Stock or price changes between preview and Allow | Medium | `add` re-checks each line, refuses any changed line and reports it |
| A partial package (MockAPI has no transactions) | Medium | Per-line results. The cart shows what was really added, and nothing is reported as added unless it was saved |
| Service price differs from the estimate | Medium | Shown as "estimated, the provider confirms". Not part of "pay now" |
| The 4-round tool limit | Medium | Two package tools instead of N single-line calls |
| Editing other members' services | Medium | Call only. Any needed change goes to the owner first (Nada: cart; Dana: services) |
| Bundle size | Low | New code stays in the lazy AI module. Check `ng build` at each checkpoint |

## Open questions for Tariq

1. **Selection rule:** when several offers fit a need, should the package choose the **cheapest**, the **best rated**, or show **2–3 options per line** for the customer to pick from?
2. **Budget:** when the total is over budget, should the assistant only warn, or also suggest cheaper replacements automatically?
3. **One Allow or per line:** is one Allow for the whole package acceptable, given that lines can still be removed before Allow? Or do you want an Allow per line?
4. **Event link:** must a package always be linked to one of the customer's events (for the budget and requirements), or may it be used without an event?
5. **Team approval:** AIF-12 is listed as postponed "until the team approves". Is your approval enough, or should the team confirm before TASKS.md is updated and coding starts?
