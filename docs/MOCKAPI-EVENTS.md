# Events MockAPI contract

Marwa owns the `events` resource under `EVT-01`. This contract describes the records currently returned by [the events endpoint](https://6b184cd7024dcaf4a4c13d1d.mockapi.io/api/events).

| Field | Type and values |
|---|---|
| `id` | String assigned by MockAPI. |
| `userId` | String reference to the user who owns the event. |
| `name`, `description` | Strings. |
| `type` | `Wedding`, `Conference`, `Exhibition`, `Birthday` or `Other`. |
| `date` | String in YYYY-MM-DD format. |
| `startTime`, `endTime` | Strings in HH:mm format. |
| `attendees` | Number. |
| `venue` | Object with `mode` (`booked`, `own` or `undecided`), `bookingId` (string or null), `address` (string) and optional `photoUrl` (string). |
| `budget` | Object with numeric `total`, `currency` set to `JOD` and an `allocations` array of string `category` and numeric `planned` values. |
| `requirements` | Array of entries with string `id`, `label`, `category`, `notes`, numeric `quantity` and `status` (`open`, `linked` or `done`). Optional `linked` is null or an object with `type` (`rental`, `order` or `booking`) and string `refId`. |
| `schedule` | Array of entries with string `id`, `start` and `end` (HH:mm), `title`, `speaker` and `kind` (`session`, `break` or `other`). |
| `tasks` | Array of tasks with string `id`, `title`, `assigneeUserId` (event owner or team member), `dueDate` (YYYY-MM-DD) and `status` (`open` or `done`). |
| `team` | Array of entries with string `userId` and `role` (`owner`, `editor` or `viewer`). |
| `status` | `planning`, `confirmed`, `completed` or `cancelled`. |
| `createdAt` | ISO date-time string. |

Orders, rentals and bookings use `eventId` to link to an event. Actual spending is calculated from those records.

The sample IDs are `1`, `2` and `3`. They share the demo `userId` of `2`.
