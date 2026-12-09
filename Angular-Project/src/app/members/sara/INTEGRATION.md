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
- **Nada and Starter owner.** The contact form can bind its existing `ENSEMBLE_CONTACT` token with `useExisting: ContactService` in its owning scope. The standalone `NotificationCenterComponent` can be imported into the public layout for signed-in customers, with `compact` enabled for the bell. Dashboard users already have the bell in the dashboard layout. The admin inbox and center are at `/dashboard/admin/contact` and `/dashboard/admin/notifications`.
- **Dana.** The service catalog and booking admin pages use `ADMIN_SERVICE_CATALOG` and `ADMIN_BOOKINGS`. Map the owner services to the display rows in `admin-operations.component.ts`. The service catalog also needs its existing suspend and restore mutation wired to `setStatus`. After a booking transition succeeds, call `notifyBookingStatus(userId, bookingId, bookingName, status, link)`.
- **Yaqeen.** Admin order and rental monitoring now uses `OrderService.getByCustomer` for the platform's customer accounts and `RentalService.getByCompany` for its companies. Company reports read their rentals through the company lookup. A company-scoped order/revenue method is still needed for seller sales. Delivery and return reminders use the existing planned dates. For customer reminders, embed the notification UI in the public layout. Payment reminders need a payment due date from the owner. The notification UI checks today and tomorrow on refresh.
- **Reports.** The default transaction source groups recognized JOD revenue according to the month of payment. Fully refunded, cancelled and rejected records contribute no revenue. Rentals need an approved or fulfilled status. Their revenue is limited to both net mock payment after recorded refunds and the amount excluding the refundable deposit. The most-requested table counts eligible requested units by product ID and labels the scope if only purchase or rental data is available. `REPORT_ACTIVITY` can supply authoritative financial projections, company sales and Dana's service and booking counts. Missing sources appear as unavailable.
- **Public content.** `/dashboard/admin/content` edits FAQ and page text via `ADMIN_CONTENT`. Its provider must read and persist the current snapshot, reject stale revisions and return the saved revision. The storage decision in Business Rules and integration in Nada's public pages are pending.

## Trigger audit

Account and company decisions call Sara's service after a successful data update. Event changes and collaborator invitations still need Marwa's call site. Booking status alerts still need Dana's call site. Delivery and return reminders read order and rental dates while the notification UI is active. Quotation notifications remain part of the postponed quotation phase.
