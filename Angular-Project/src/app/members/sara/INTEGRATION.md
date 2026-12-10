# Sara's service contracts and integration

The sample records under [sample-data](sample-data/) are local fixtures. The live resources are `notifications` and `contactMessages` in the MockAPI project configured in `sara-mock-api.ts`.

## Notification catalogue

Call `NotificationService.notifyUser(userId, type, title, message, link, relatedRef?)` for one user. Call `notifyRole(role, type, title, message, link, relatedRef?)` for a role. Both return whether MockAPI stored the alert. A role alert's read state is tracked per user in their browser.

| Type | Title and message pattern | Link |
| --- | --- | --- |
| `event_collaborator_invited` | Event invitation · You were added to {event name}. | `/events/<eventId>` |
| `event_updated`, `event_cancelled` | Event updated or cancelled · {event name} was updated or cancelled. | `/events/<eventId>` |
| `event_upcoming` | Upcoming event · {event name} is scheduled for {date}. | `/events/<eventId>` |
| `company_approved`, `company_rejected`, `company_suspended`, `company_reactivated` | Company decision · {company name} and the outcome, with a reason when provided. | `/auth/pending` directs approved owners to their role's dashboard |
| `account_activated`, `account_suspended`, `account_reactivated` | Account decision · Account state and the reason when provided. | `/` or `/auth/login` |
| `account_review` | Company account waiting for review · {company name} has applied. | `/dashboard/admin/companies` |
| `low_stock` | Low stock · {product name} has {available quantity} available. | `/dashboard/company/inventory` |
| `rental_request`, `rental_status` | Rental request or update · {rental reference} and the current state. | `/dashboard/company/rentals` for the seller, `/rentals/order/<rentalId>` for the renter |
| `order_status` | Order update · {order reference} is {status}. | `/dashboard/company/orders` or `/cart/orders`, according to the recipient |
| `delivery_due`, `return_due`, `payment_due` | Delivery, return or payment due · {reference} and {due date}. | The recipient's rental or order page |
| `booking_request`, `booking_status` | Booking request or update · {booking reference} and the current state. | `/dashboard/service-provider/bookings` or `/services/my-bookings`, according to the recipient |
| `contact_message` | New contact message · {subject}. | `/dashboard/admin/contact` |

Use an existing destination and include the record reference as `relatedRef: { type, refId }` when available. Use the saved server response and await a successful business operation before sending a new alert.

The agreed Event Details scope removes the Team section and email-based collaborator invitations. The project brief covers Event Collaboration & Team Management in Section 8, AI-Powered Features, item 26. The shared `notifyCollaboratorAdded(userId, eventId, eventName)` method remains available for existing callers.

## Entry points and owner handoffs

- **Event rescheduling.** My Events calls `notifyEventChange` after successfully saving a changed date, start time or end time. It notifies the event owner and existing participants once each, excluding the person who made the edit. Upcoming event reminders cover the signed-in customer's accessible events for today and tomorrow while their notifications UI is active.
- **Nada and Starter owner.** The contact form binds `ENSEMBLE_CONTACT` to `ContactService` with `useExisting` (CNT-02). The admin inbox is at `/dashboard/admin/contact`. The public navigation and dashboard layout mount the compact notification bell for signed-in users. The admin notification center is at `/dashboard/admin/notifications`.
- **Dana.** The admin catalog and booking pages use `ServiceCatalogService` and `BookingService`. Admin booking records show the optional linked event ID. The provider booking page calls `notifyBookingStatus` after a successful status save. Dana's MockAPI client uses PUT for booking status changes.
- **Yaqeen.** Admin order and rental monitoring shows linked event IDs from both resources. The seller dashboard and company Financial Reports use recognized sales from the order service. The bell reads order delivery, rental handover and return dates for the signed-in customer or supplier. Payment reminders require a stored payment due date.
- **Reports.** The default transaction source groups recognized JOD revenue according to the month of payment. Fully refunded, cancelled and rejected records contribute no revenue. Rentals need an approved or fulfilled status. Their revenue is limited to both net mock payment after recorded refunds and the amount excluding the refundable deposit. The most-requested table counts eligible requested units by product ID and labels the scope if only purchase or rental data is available. Service and booking totals use Dana's platform and company lists. `REPORT_ACTIVITY` can supply authoritative projections. Missing sources appear as unavailable.
- **Public content.** About Us and Contact Us use their built-in copy, including the static FAQ on Contact Us. Contact form messages are sent to the admin inbox.

## Trigger audit

Account and company decisions call the notification service after saving. Provider booking decisions and order and rental status flows also call it. The supplier RFQ flow sends a notice after a new or revised quote is saved. Delivery and return reminders read order and rental dates while the notification UI is active.

The event timing flow passed a browser check against a local API fixture. A saved date change notified the event owner and viewer once each, excluded the editor, and opened the event from the bell. A failed save and a save with unchanged timing produced no alerts.

## INT-08 report verification

The admin report matched eleven independently calculated figures from a read-only MockAPI sample: users, customers, companies, products, orders, rentals, sales, rental revenue, units currently rented, services and bookings. All orders and rentals in that sample were covered by the existing customer and company lookups. The audit used an isolated admin test session and blocked API writes.

**Admin inventory review and report export (AD22, AD44).** Manage products links to a read-only stock review that compares current products against the existing admin order and rental feeds with Abdallah's conflict rules. Unavailable records are reported before any findings are shown. Reports & Analytics shows monthly revenue and detailed records with filters. Company Financial Reports lets the signed-in equipment company select revenue, orders, rentals, products, stock movements, bookings, services, quote requests, delivery contracts, shipments or refunds, then filter the records by date, status when applicable and search. Exports use the current rows and applied filters. The AI report displays source figures alongside findings, follow-up actions and data limitations. Its Excel and PDF exports put the analysis first and include every current data row. The standard export also includes the analysis when available. Only aggregate figures and safe period summaries are sent to the model.

**Service provider reports (SP18, DASH-04).** Providers use the same filters, analysis and downloads. Service suppliers can view monthly booked values, bookings, their listings, quote requests, delivery contracts and shipments linked to their bookings. Delivery providers can view their own shipments, contracts, fleet, quote requests and mock settlements. The provider category comes from the existing authorization service. Amounts in the monthly booking report represent recorded booking prices.

**Review moderation (AD19).** The sidebar groups `/dashboard/admin/reviews` under Moderation. The page uses Nada's `ReviewService.byUser` to read published and hidden reviews for accounts still in the customer directory, and `setVisibility` to hide or restore a review. Public score refresh depends on the shared `ENSEMBLE_REVIEW_LINKS` provider. The AI helper uses only rating metadata and redacted notes typed by the admin.

**Provider category dashboard (DASH-05).** Manage categories links to `/dashboard/admin/provider-categories`. Counts use the company’s current assigned category and the existing service bookings feed. Unassigned accounts are listed separately. The Delivery option follows the shared catalogue and shows its setup state until the category has an active record. Contracted shipment totals still depend on the delivery feed.

**Category deletion (CAT-02).** Manage Categories calls Abdallah's `CategoryService.checkDependencies` to show which records reference the category. When the check passes, the admin can confirm permanent deletion. `deleteCategory` checks the records again before sending DELETE. Categories with references can be deactivated from the same dialog. Failed checks block deletion.

**Transaction oversight.** Orders and rentals links to master orders, delivery and risks.

**Checkout links (AD25).** Manage orders and rentals shows the stored checkout ID and supports an exact filter to view child sales and rentals from a checkout. Comparison with master-order totals requires a master-order read method authorized for admins.

## Local admin AI review

The **AI status** shortcut on the admin dashboard checks installed Ollama models and the optional ComfyUI checkpoint. It shows the last check time and directs admins to manual review when required models are unavailable.

On the admin dashboard and report screens, open **AI review** for a review of the loaded figures. On admin record pages it reviews the selected record, or up to 24 filtered records for category comparisons and transaction or booking risks. Contact triage uses a redacted excerpt entered by the admin. Equipment, service, venue and rental reviews can use an optional evidence photo without people or private information.

The existing Angular dev proxy sends requests to local Ollama. Install `qwen3.5:9b` for text, `bge-m3:latest` for public policy retrieval, and `qwen3-vl:4b-instruct` for uploaded photos. The admin tools do not require SDXL or ComfyUI. Model findings show their cited record and the input fields for manual comparison. The existing admin workflows handle decisions and API writes.

Available evidence supports dashboard and report summaries, account and application checks, listing and category review, monitoring of orders, rentals and bookings, photo review, and contact triage. The Atlas also proposes delivery contracts, shipment and dispute records, allocation and refund oversight, and centralized AI audit and policy approval. These require corresponding owner APIs or shared contracts.
