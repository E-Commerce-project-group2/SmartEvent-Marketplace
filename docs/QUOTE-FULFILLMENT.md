# Quote requests: fulfillable offers (shared payload)

Owner: Tariq (`core/integration`). Agree this with Yaqeen (orders, rentals), Dana (bookings) and Marwa (customer quotes page). All checks run in the browser only; MockAPI cannot enforce who owns a listing or reserve a slot.

## Rules

1. Every offered line has a `kind`: `purchase`, `rental` (equipment) or `service`. A quote sent without it is **text-only (legacy)**: it stays readable, the total still shows, but it cannot be **accepted** (a revision can still be requested).
2. The supplier links a listing it owns: `productId` (+ `offerMode` `sale` or `rent`) for equipment, `serviceId` (+ `packageId` when the service has packages) for a service. The package must belong to that service.
3. Rental lines carry `rentalPeriod { startDate, endDate }` (end after start, within the product's min/max days, units free). A service quote carries one `fulfillment` object in Dana's booking contract.
4. Stock (`forSale` / `forRent`), published status, blocked dates, opening hours, guest capacity and existing bookings are checked when the supplier sends the quote.
5. A sent version is never edited. Changing anything is a new `version`. What the customer accepts is exactly that version.
6. **Delivery fee:** one optional `deliveryFee` (JOD) per quote, added once to the total. It is not per line.
7. **Deposit:** one optional `deposit` (JOD), only with a rental line. It is refundable, **not part of the total and not counted in the budget**; Yaqeen's rental flow holds and returns it.
8. **Mixed offers:** purchase, rental and service lines may be in one quote. At most **one service line** (one `fulfillment`). A second service needs its own request.
9. **Legacy offer already accepted:** the supplier may send a new version; sending it reopens the request (`status: open`, `acceptedQuoteId: null`) and notifies the customer, who accepts the new version. Payment must not start from the legacy version.

## Shape (additive; old quotes still validate)

```ts
SupplierQuote.items[]  += { kind?, productId?, offerMode?: 'sale'|'rent', rentalPeriod?, serviceId?, packageId? }
SupplierQuote          += { fulfillment?: { serviceId, packageId, eventType, schedule:{date,startTime,endTime}, guests, location:{address,city}, notes? },
                            deliveryFee?: number, deposit?: number }
BookingRecord          += { rfqId?: string, acceptedQuoteId?: string }   // set on a booking made from an accepted quote
```

Total = sum of line `subtotal` + `deliveryFee` (`quoteCommitment` / `quoteTotal`).

## One example per type (the lines of `items[]`; rest of the quote is `id, rfqId, companyId, version, currency: "JOD", terms, validUntil, createdAt, revisionRequest: null`)

Purchase:
```json
{ "itemId": "chairs", "name": "Chairs", "offeredQuantity": 100, "unit": "item", "unitPrice": 2, "subtotal": 200, "kind": "purchase", "productId": "p1", "offerMode": "sale" }
```
Rental (with `"deliveryFee": 15, "deposit": 50` on the quote; total 55, deposit held separately):
```json
{ "itemId": "tables", "name": "Tables", "offeredQuantity": 10, "unit": "item", "unitPrice": 4, "subtotal": 40, "kind": "rental", "productId": "p1", "offerMode": "rent", "rentalPeriod": { "startDate": "2027-04-01", "endDate": "2027-04-03" } }
```
Service (with the quote-level `fulfillment`):
```json
{ "itemId": "photo", "name": "Photographer", "offeredQuantity": 1, "unit": "service", "unitPrice": 300, "subtotal": 300, "kind": "service", "serviceId": "s1", "packageId": "pk1" }
```
```json
"fulfillment": { "serviceId": "s1", "packageId": "pk1", "eventType": "Wedding", "schedule": { "date": "2027-04-01", "startTime": "18:00", "endTime": "22:00" }, "guests": 120, "location": { "address": "Rainbow St 5", "city": "Amman" }, "notes": "Arrive 1h early" }
```
Mixed: the three lines above in one quote with `"deliveryFee": 10, "deposit": 20` (total 550).

## Hand-off

- **Marwa (customer quotes page):** `QuoteRequestService.respond(..., null)` now refuses a text-only quote with a clear message; use `QuoteRequestService.acceptProblem(quote)` to disable/explain the Accept button. Revision requests are unchanged.
- **Yaqeen / Dana (what Continue creates):** `bookingDraftFromQuote(request, quote, service)` in `core/integration/quote-fulfillment.ts` builds the booking request from the accepted quote (price = quote total, `rfqId` + `acceptedQuoteId` set, `paymentRequired: true`). Equipment lines map to rentals/orders with the same `productId`, `rentalPeriod` and prices; the deposit is the rental deposit.
- **Budget ledger** (`event-budget-ledger.ts`): an accepted quote is a commitment (`quoted`) until a booking with the same `rfqId` **and** `acceptedQuoteId` exists; then the quote leaves the totals (listed under `quoteHistory`) and the booking counts as estimated, confirmed and finally paid (once). A cancelled linked booking is not counted and the quote does not return. Both ids are needed: one alone never matches. Rebuilt from saved records on every load, so refresh gives the same numbers.

## Not verified

- No quote was written to the live MockAPI by this change; the examples above are payloads only.
- Customer Continue wiring, the live payment, provider confirmation and real MockAPI behaviour are not exercised here (unit tests with fakes only: `quote-fulfillment.spec.ts`).

## Budget ledger: orders and rentals made from accepted quotes

Matching: an order, rental or booking is linked to an accepted quote only when its `rfqId` **and** `acceptedQuoteId` both equal the quote's. One id, or a record for another quote, never hides a quote.

| State | Where it shows |
|---|---|
| Quote accepted, no linked order/rental/booking | Accepted quotations (commitment) |
| Linked order paid | Paid, once. The quote moves to history |
| Linked rental requested (`pending`) | Pending requests (estimated), not paid |
| Linked rental approved, unpaid | Confirmed (committed, outstanding) |
| Linked rental paid | Paid = payment minus refunds minus the held deposit; the deposit shows under "Refundable rental deposit held" |
| Deposit returned at the return settlement | Held goes to 0, spending does not change (the refund lowers the payment and the held deposit by the same amount) |
| Late fee or damage kept from the deposit | Stays in spending |
| Cancelled and refunded | Net of the saved refund records; the quote does not come back as a commitment |

Each kind of quote line is covered by its own kind of transaction (purchase by an order, rental by a rental, service by a booking). A part nobody represents yet stays a commitment, so a mixed quote is counted once. The delivery fee follows the first line. A text-only quote (no line kinds) is covered by any linked transaction.

Reported case: purchase 24 + rental 24 with a 7 deposit, both paid, now shows Paid 48, deposit held 7, no quotation left (test `RFQ-L4`).

Note for the owner of `event-links.service.ts` (Marwa): it still adds the full rental payment, deposit included, as the rental's spend. `rentalMoney(rental).spent` in `event-budget-ledger.ts` gives the figure without the deposit.
