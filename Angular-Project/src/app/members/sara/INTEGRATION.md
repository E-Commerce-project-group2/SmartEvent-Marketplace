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
- **Dana and Yaqeen.** The admin operations page accepts the applicable `ADMIN_SERVICE_CATALOG`, `ADMIN_BOOKINGS` and `ADMIN_TRANSACTIONS` adapters. Map your existing service's records to the display rows in `admin-operations.component.ts`. The service catalog also needs its existing suspend and restore mutation wired to `setStatus`. After a booking transition succeeds, call `notifyBookingStatus(userId, bookingId, bookingName, status, link)`. For open payment, delivery and return obligations, provide `NOTIFICATION_DEADLINES.listFor(userId)` with the correct recipient, due date and record link. The notification UI checks dates for today and tomorrow when it refreshes.
- **Reports.** `ReportService.platform()` uses users, companies and products. The company and provider dashboards scope `company(companyId)` to their linked company. Provide `REPORT_ACTIVITY` with the owners' reporting projections for sales, rentals, services and bookings. For the most-requested products table, pass `requestedQuantity` on each purchase line and `requestedItems` on each rental. Count units from eligible requests and supply zero or an empty rental list for records excluded from demand. Include requests whose revenue is still zero. The table totals purchase and rental units by product ID. Recognized JOD revenue is grouped by month separately. Missing sources appear as unavailable.
- **Public content.** `/dashboard/admin/content` edits FAQ and page text via `ADMIN_CONTENT`. Its provider must read and persist the current snapshot, reject stale revisions and return the saved revision. The storage decision in Business Rules and integration in Nada's public pages are pending.

## Trigger audit

Account and company decisions call Sara's service after a successful data update. Event changes and collaborator invitations still need Marwa's call site. The current checkout and booking feature modules need the team-owned transaction services to provide due records and trigger booking status alerts. The reminder checks run while the notification UI is active. Quotation notifications remain part of the postponed quotation phase.
