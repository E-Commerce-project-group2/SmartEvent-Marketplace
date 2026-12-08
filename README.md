# SmartEvent-Marketplace

> Smart Event Planning & E-Commerce Marketplace. A team learning project built by seven members.

## Project overview

An online marketplace for the events sector. Companies that own equipment (tables, chairs, sound, lighting, screens, stages, decoration) sell or rent it. Service providers offer venues, catering, planning, decoration, photography, technical setup and transport. Customers browse, compare, buy, rent and book, and gather everything for one event in a single workspace. An admin approves company accounts and monitors the platform.

| Item | Decision |
|---|---|
| Repository | `SmartEvent-Marketplace` (one repository for the whole team) |
| Frontend | Angular |
| Data storage and CRUD | MockAPI, exactly 14 resources, two per member, including separate `comments` and `reviews` and an independent `contactMessages`. There is no standalone `payments` resource. Quotations and RFQ are postponed to the future phase |
| Authentication | Firebase Authentication, **only** for login and registration |
| Account roles | Four, as in the brief: **Customer**, **Company** (equipment owner), **Service provider**, **Admin**. Guest is an unauthenticated visitor, not an account role |
| Companies and service providers | They register separately, both need admin approval, and both have a business profile in `companies` |
| Scope | The 59 pages in the project brief, section 7, plus a few suggested support pages ([page coverage](docs/ARCHITECTURE.md#page-coverage)). Exactly 14 MockAPI resources |
| Payments | Mock payment only. No real gateway |
| AI features | **Postponed.** See "Future phase: AI integration". Not assigned |
| Visual identity | **Postponed.** Use the neutral shell from `SET-07`; no brand colors, logo or fonts yet |

## Source of truth

| What | Authority |
|---|---|
| Mandatory requirements | The official project brief |
| Team assignments, page ownership, the 14 resources and their owners | [TASKS.md](TASKS.md) and the documents linked from it |
| Technical choices marked **Proposed** | Suggestions only. They are not approved and not implemented until the team decides. See the [open decisions](docs/BUSINESS-RULES.md#still-open) |

## Documentation

The plan splits the whole project into phases ordered by technical dependencies, so that **every person owns separate files** and everybody can see what comes next. Each phase contains tasks for different members working in parallel.

| File | What it contains |
|---|---|
| [TASKS.md](TASKS.md) | The phases and every task: ID, owner, description, size |
| [CONTRIBUTING.md](CONTRIBUTING.md) | Team responsibilities, page ownership, mandatory ownership rules, Git workflow, final checklist |
| [AGENTS.md](AGENTS.md) | Instructions for AI coding tools (Claude Code, Codex and others) |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Technology, technical agreements, folder ownership, page coverage, phase order |
| [docs/API-CONTRACTS.md](docs/API-CONTRACTS.md) | The 14 MockAPI resources, data conventions, shared services, stubs |
| [docs/BUSINESS-RULES.md](docs/BUSINESS-RULES.md) | Business logic, MockAPI limitations, decisions and open questions, postponed AI features |
| [docs/BRIEF-COVERAGE.md](docs/BRIEF-COVERAGE.md) | Every mandatory requirement of the official brief and the tasks that cover it |

## Getting started

The Angular project is in [`Angular-Project/`](Angular-Project/). Its run steps are in [Angular-Project/README.md](Angular-Project/README.md). The full README with the sample-data steps and a demo walkthrough is task `REL-02`.
