# Contributing

Read this before you touch any file. The task list is in [TASKS.md](TASKS.md); how the code is organized is in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Approved team responsibilities

These assignments are approved. Do not change or redistribute them.

| Member | Responsibility | MockAPI resources |
|---|---|---|
| Tareq | Authentication, Accounts, Companies & Biometrics | `users`, `companies` |
| Abdallah | Products, Categories & Inventory | `products`, `categories` |
| Yaqeen | Orders, Rentals & Payments | `orders`, `rentals` |
| Dana | Services, Venues, Catering & Bookings | `services`, `bookings` |
| Marwa | Event Management & Comments (the `comments` resource and `CommentService`) | `events`, `comments` |
| Nada | Home Page and public informational pages (About Us, Contact Us, FAQ), Cart, Wishlist, Reviews, Comments & Reactions | `carts`, `reviews` |
| Sara | Administration, Dashboards, Notifications, `ContactService`, admin contact inbox & admin content management | `notifications`, `contactMessages` |

The **Starter owner** is the team member who prepares the starter project (Phase 0). The name is not recorded in these documents and the Phase 0 tasks are not assigned to anyone else without approval.

## Approved page ownership

**Status: approved.** Every page of the brief has exactly one owner. Page numbers are those of the brief (section 7); the full list with task IDs is [page coverage](docs/ARCHITECTURE.md#page-coverage).

| Member | Pages |
|---|---|
| Tareq | 4, 5, 36, 37, 38, 39, 50 |
| Abdallah | 6, 7, 8, 10, 42, 44 |
| Yaqeen | 11 to 15, 31 to 35, 43, 48, 49 |
| Dana | 16 to 25, 45 to 47 |
| Marwa | 26 to 29 |
| Nada | 1, 2, 3, 9, 30, 40 |
| Sara | 41, 51 to 59 |

The owners of the resources behind a page keep their models, services and API operations. For example Nada's Contact Us (3) consumes `ContactService` from Sara, Sara's Manage Users (52) and Manage Companies (53) consume `UserService` and `CompanyService` from Tareq, Sara's Manage Categories (56) consumes `CategoryService` from Abdallah, Yaqeen's Financial Reports (49) consumes `ReportService` from Sara, and Nada's comment threads and reactions consume `CommentService` from Marwa. Nobody duplicates a service. Nada owns every public informational page and all Home Page sections and content (Home, About Us, Contact Us with FAQ). Nada's Contact Us page calls Sara's `ContactService` and never copies it. Suggested extra pages (numbers 60 and above, [page coverage](docs/ARCHITECTURE.md#page-coverage)) belong to the owner of the related feature. Shared layout ownership is unchanged: the Starter owner keeps the public layout and Sara keeps the company and admin layouts.

## Mandatory ownership rules

> ### Read this before you touch any file
> 1. **Every member owns their assigned folders and features** ([folder ownership](docs/ARCHITECTURE.md#folder-and-file-ownership)).
> 2. **No member may modify, delete, rename or restructure another member's files** without explicit approval from the owner.
> 3. **Shared files and API contracts must not be changed without coordination.** Ask the owner first, in the pull request or in chat.
> 4. **AI coding tools (Claude Code, Codex and any other) follow exactly the same rules.** An AI tool working for you may only edit what you own. Tell it so at the start of every session.
> 5. **Every member works on their own primary feature branch**, `feature/<name>` ([Git workflow](CONTRIBUTING.md#git-workflow)). Extra task-specific branches only with team coordination.
> 6. **Changes go in through Pull Requests.** No direct pushes to `dev` or `main`.
> 7. **Do not duplicate shared services or interfaces.** If one exists, call it. If it is missing, ask its owner ([shared services](docs/API-CONTRACTS.md#shared-services-and-their-owners)).
> 8. **Never overwrite another member's work.** Pull before you start, never force-push a shared branch.
> 9. **Do not change another member's MockAPI resource structure without approval.** Adding, renaming or removing a field is a change to a contract that others read.

## Git workflow

| Step | Rule |
|---|---|
| Main branches | `main` is stable. `dev` is where finished work meets. Never commit to either directly |
| Your branch | One primary branch per member, created in `SET-01`: `feature/tareq`, `feature/abdallah`, `feature/yaqeen`, `feature/dana`, `feature/marwa`, `feature/nada`, `feature/sara`. You work on yours and on no one else's |
| Task IDs | Every commit message and every pull request title starts with the task ID: `[AUTH-04] Add role redirect after login` |
| Pull request | From your branch into `dev`, for one finished task or a small group of related tasks. Say what changed, which files, and how you tested it |
| Optional task branches | A short-lived branch such as `feature/<name>-<ID>` is allowed only after the team and the owners of the touched files agree. Delete it after merge |
| Review | At least one teammate reviews. If the PR touches a file you do not own, its owner must approve |
| Shared files | A change to a shared file, a shared service or a resource structure goes in its **own small PR** and is announced to the team first |
| Staying current | `git pull` `dev` into your branch before you start and before you open a PR. Resolve conflicts in your own files only; ask the owner about anyone else's |
| Forbidden | Force-push to `dev` or `main`, rewriting shared history, deleting another member's branch, committing secrets or `.env` files |
| After merge | Keep your primary branch and keep working on it. Mark the finished task: strike it through and add "(done)" |
| AI tools | Claude Code, Codex and others work on your branch under your name, follow the [mandatory ownership rules](CONTRIBUTING.md#mandatory-ownership-rules), and never touch files you do not own |

Pushing, merging and creating branches is done by the team. These documents only describe the rules.

## Final integration checklist

Tick each item only after it has been verified on the `dev` branch with the sample data.

- [ ] The production build finishes with zero errors and zero warnings.
- [ ] Lint and unit tests pass, including pricing and availability tests.
- [ ] All 59 pages in [page coverage](docs/ARCHITECTURE.md#page-coverage) open, for the roles allowed to see them, and show a clear message for everyone else.
- [ ] Access Denied, Not Found and Waiting for Approval screens work.
- [ ] A customer can register, sign in, browse, compare, search, add to cart and wishlist, check out, pay (mock), and see orders, rentals and bookings.
- [ ] A company or service provider can register, wait, get approved, add its products or services, handle rental, order and booking requests, and read its reports.
- [ ] The admin can approve and suspend companies, manage users, categories, products, services, orders, rentals and bookings, and read reports.
- [ ] Two customers cannot rent the same stock on overlapping dates. Booking conflicts for venues and services are blocked.
- [ ] Rental cost matches the brief example (10 x 2 JOD x 3 days = 60 JOD) and every total in orders, rentals and bookings adds up.
- [ ] Every form validates dates, email, quantity and required fields, and every failed request shows a readable message.
- [ ] Events link to orders, rentals and bookings; budgets, schedules, tasks and collaboration work.
- [ ] Reviews, ratings, comments, replies and reactions work, and averages update.
- [ ] Notifications and reminders arrive for the agreed events; the contact form reaches the admin inbox.
- [ ] Face ID and Fingerprint ID work as decided in `BIO-01`, or the recorded fallback is in place.
- [ ] Layouts work on phone, tablet and desktop; navigation has no dead links.
- [ ] No hard-coded API URLs, no secrets, no card numbers stored.
- [ ] All 14 MockAPI resources have sample data and match their documented structure.
- [ ] No member's files were changed by someone else without the owner's approval.
- [ ] Only the four account roles of the brief exist (Customer, Company, Service provider, Admin). Guest is handled as "not logged in". Companies and service providers wait for approval and then see the dashboard pages of their role.
- [ ] No raw fingerprint, facial image, biometric template or sensitive enrolment data is stored in MockAPI.
- [ ] The [limitations section](docs/BUSINESS-RULES.md#known-limitations-of-mockapi-educational-validation-only) documents the limits of client-side inventory, availability, booking and authorization checks, and the README links to it.
- [ ] All member-specific pages and components sit inside the agreed member folders (layout: open decision 27); shared services, interfaces, components and configuration are only in the central folders and are not duplicated.
- [ ] Every stub in the [documented stubs](docs/API-CONTRACTS.md#documented-stubs-cross-phase) has been replaced or its postponement is recorded.
- [ ] Every task above is struck through with "(done)" only after its verification.
