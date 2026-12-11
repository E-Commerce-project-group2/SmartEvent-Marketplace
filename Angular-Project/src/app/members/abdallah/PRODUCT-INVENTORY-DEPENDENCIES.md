# Products & Inventory review follow-ups

This file records dependencies from the approved Products & Inventory audit. It does not authorize changes to another owner's files or to live MockAPI data.

| Issue | Owner | Exact dependency and proposed resolution |
|---|---|---|
| BL-02, BL-03 | Yaqeen (orders), Abdallah (stock), team | Paid orders currently wait for company confirmation before sale stock is reduced. Inventory now highlights waiting units beyond stock, and seller stock corrections reject a stale starting count. Yaqeen should agree the payment and reservation sequence with the team and pass stable request IDs to `StockService` on confirmation. MockAPI still cannot provide atomic writes; a server would be needed for a guarantee. |
| UX-01 | Starter owner (shared product card), Abdallah (listing) | The product image is inert and only its name opens Details. Add a clear Details affordance to the shared card after the Starter owner agrees; do not copy the shared card. |
| UX-02, INT-04 | Yaqeen (rental availability and checkout), Abdallah (Details and listing) | Listing reloads reservations when a date is selected and Details rechecks them before adding to cart. Checkout is the final check. Agree a single wording and source for current availability; never describe a catalog view as a reserved unit. |
| INT-01 | Starter owner/Tariq (navbar), Yaqeen (rentals route) | `/rentals` exists but the customer menu omits My Rentals. Add the link through the navigation owner. |
| INT-02 | Sara (notification bell), Starter owner (navbar) | Review bell size, contrast, unread badge and keyboard focus together in the shared shell. |
| BL-01, INT-03 | Yaqeen (payment), team/instructor | Pending rental requests currently carry a paid mock payment. Decide which approval requests should be paid after acceptance. Stripe/PayPal conflicts with the documented mock-only scope and needs a separate approved contract and backend plan. No payment code was changed here. |
| IMG-01 | Starter owner (shared image control), Abdallah (product form) | Product photos remain external links. A file upload needs an approved storage host and a shared component. The product form now uses the common URL and duplicate check. |
| Migration | Team, Tareq (company contract), Abdallah (products) | The single-mode rule remains Sale or Rental, never Both. Existing company/product records with Both are still live. Apply the separately prepared migration only after its own approval; this work does not edit those records. |

Verification still requiring team facilities: a real signed-in company workflow, real signed-in customer checkout and rental approval, a phone-width browser session, and screen reader use. Local fixture tests and public catalog browser checks do not replace these checks.
