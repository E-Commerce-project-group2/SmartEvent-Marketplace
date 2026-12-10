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

## Entry points and owner handoffs

- **Marwa.** Call `notifyCollaboratorAdded(user.id, event.id, event.name)` once from the success callback for adding a new member. Role changes and unsuccessful saves skip the call. If an agreed event update or cancellation needs an alert, `notifyEventChange(userId, event.id, event.name, 'updated' | 'cancelled')` uses the same event link. Upcoming event reminders cover the signed-in customer's accessible events for today and tomorrow while their notifications UI is active. MockAPI has no atomic insert-if-missing operation, so concurrent browsers can still race.
- **Nada and Starter owner.** The contact form binds `ENSEMBLE_CONTACT` to `ContactService` with `useExisting` (CNT-02). The admin inbox is at `/dashboard/admin/contact`. The standalone `NotificationCenterComponent` still needs mounting in the public layout for signed-in customers, with `compact` enabled for the bell. Dashboard users already have the bell in their layout. The admin notification center is at `/dashboard/admin/notifications`.
- **Dana.** The admin catalog and booking pages use `ServiceCatalogService` and `BookingService`. Admin booking records show the optional linked event ID. The admin catalog uses a scoped client that sends status updates as PUT. Dana's provider booking page now calls `notifyBookingStatus` after a successful status save. The booking endpoint's browser preflight advertises PUT but the owner service still uses PATCH for status updates. That call needs the supported method for the live flow.
- **Yaqeen.** Admin order and rental monitoring uses `OrderService.getByCustomer` and `RentalService.getByCompany` and shows linked event IDs from both. The seller dashboard and company Financial Reports both use `OrderService.companySalesReport` for sales. The company bell uses the existing due dates for order delivery, rental handover and returns. Customer reminders need the notification UI in the public layout. Payment reminders need a payment due date.
- **Reports.** The default transaction source groups recognized JOD revenue according to the month of payment. Fully refunded, cancelled and rejected records contribute no revenue. Rentals need an approved or fulfilled status. Their revenue is limited to both net mock payment after recorded refunds and the amount excluding the refundable deposit. The most-requested table counts eligible requested units by product ID and labels the scope if only purchase or rental data is available. Service and booking totals use Dana's platform and company lists. `REPORT_ACTIVITY` can supply authoritative projections. Missing sources appear as unavailable.
- **Public content.** About Us and Contact Us use their built-in copy, including the static FAQ on Contact Us. Contact form messages are sent to the admin inbox.

## Trigger audit

Account and company decisions call Sara's service after a successful data update. Dana's booking status page and Yaqeen's order and rental flows now call the service. Event changes and collaborator invitations still need Marwa's call site. Delivery and return reminders read order and rental dates while the notification UI is active. Quotation notifications remain part of the postponed quotation phase.

## INT-08 report verification

The admin report matched eleven independently calculated figures from a read-only MockAPI sample: users, customers, companies, products, orders, rentals, sales, rental revenue, units currently rented, services and bookings. All orders and rentals in that sample were covered by the existing customer and company lookups. The audit used an isolated admin test session and blocked API writes.

**Admin inventory review and report export (AD22, AD44).** Manage products links to a read-only stock review that compares current products against the existing admin order and rental feeds with Abdallah's conflict rules. Unavailable records are reported before any findings are shown. AI review can explain the computed findings. Reports and analytics exports the current report with its applied filters to Excel or PDF. CSV is also available.

**Review moderation (AD19).** The sidebar groups `/dashboard/admin/reviews` under Moderation. The page uses Nada's `ReviewService.byUser` to read published and hidden reviews for accounts still in the customer directory, and `setVisibility` to hide or restore a review. Public score refresh depends on the shared `ENSEMBLE_REVIEW_LINKS` provider. The AI helper uses only rating metadata and redacted notes typed by the admin.

**Provider category dashboard (DASH-05).** Manage categories links to `/dashboard/admin/provider-categories`. Counts use the company’s current assigned category and the existing service bookings feed. Unassigned accounts are listed separately. The Delivery option follows the shared catalogue and shows its setup state until the category has an active record. Contracted shipment totals still depend on the delivery feed.

**Category deletion (CAT-02).** The brief calls for deleting unreferenced categories. The current CategoryService contract supports add, edit, deactivate and reactivate. A guarded delete requires agreement with Abdallah on checking dependent categories, products, services and provider profiles before removing a category.

**Transaction oversight.** Orders and rentals links to master orders, delivery, money review, disputes and risks. The disputes page shows its setup state until the shared disputes endpoint is configured.

**Checkout links (AD25).** Manage orders and rentals shows the stored checkout ID and supports an exact filter to view child sales and rentals from a checkout. Comparison with master-order totals requires a master-order read method authorized for admins.

## Local admin AI review

The **AI status** shortcut on the admin dashboard checks installed Ollama models and the optional ComfyUI checkpoint. It shows the last check time and directs admins to manual review when required models are unavailable.

On the admin dashboard and report screens, open **AI review** for a review of the loaded figures. On admin record pages it reviews the selected record, or up to 24 filtered records for category comparisons and transaction or booking risks. Contact triage uses a redacted excerpt entered by the admin. Equipment, service, venue and rental reviews can use an optional evidence photo without people or private information.

The existing Angular dev proxy sends requests to local Ollama. Install `qwen3.5:9b` for text, `bge-m3:latest` for public policy retrieval, and `qwen3-vl:4b-instruct` for uploaded photos. The admin tools do not require SDXL or ComfyUI. Model findings show their cited record and the input fields for manual comparison. The existing admin workflows handle decisions and API writes.

Available evidence supports dashboard and report summaries, account and application checks, listing and category review, monitoring of orders, rentals and bookings, photo review, and contact triage. The Atlas also proposes delivery contracts, shipment and dispute records, allocation and refund oversight, and centralized AI audit and policy approval. These require corresponding owner APIs or shared contracts.
