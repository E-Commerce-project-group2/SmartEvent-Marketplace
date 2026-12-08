# Instructions for AI coding tools

These instructions apply to Claude Code, Codex and every other AI coding tool used on this repository. The tool works **for one member, on that member's branch**, and follows the same rules as the member. A tool has no extra rights.

## Before you edit anything

1. Ask the member who they are and which task ID they are working on. Find it in [TASKS.md](TASKS.md).
2. Find the owner of every file you are about to change in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md#folder-and-file-ownership).
3. If a file belongs to someone else, **stop and tell the member**. Do not edit, delete, rename, move or reformat it without the owner's explicit approval.

The binding rules are in [CONTRIBUTING.md](CONTRIBUTING.md#mandatory-ownership-rules). They apply to you exactly as written.

## What you must do

- Work only on the member's primary branch `feature/<name>` and put the task ID in every commit message, for example `[AUTH-04] Add role redirect after login`. See the [Git workflow](CONTRIBUTING.md#git-workflow).
- Call the shared services that already exist. Never write a second copy of a service, an interface or a component. The owners are listed in [API-CONTRACTS.md](docs/API-CONTRACTS.md#shared-services-and-their-owners).
- Keep the code simple and readable for a beginner. Prefer a clear small function over an abstraction. Do not add dependencies without asking.
- Respect the data contracts in [API-CONTRACTS.md](docs/API-CONTRACTS.md). Do not add, rename or remove a field of another member's MockAPI resource.
- Use the business rules in [BUSINESS-RULES.md](docs/BUSINESS-RULES.md) and keep the documented limitations in mind. Client-side guards and validation are not real server-side security, and you must never describe them as if they were.

## What you must never do

- Never push, merge, rebase onto `main` or `dev`, force-push, or delete a branch. The team does that.
- Never commit secrets, API keys, `.env` files, MockAPI URLs of other members, Firebase credentials or real personal data. Do not invent URLs, usernames or credentials.
- Never store raw fingerprints, facial images, biometric templates or other sensitive biometric data in MockAPI.
- Never add a real payment gateway. Payments are mock only.
- Never build the postponed AI features or the final visual identity. See [postponed AI features](docs/BUSINESS-RULES.md#postponed-ai-features).
- Never mark a task as done in [TASKS.md](TASKS.md) unless the work was built, tested and verified. A placeholder or an empty file is not a finished task.

## When in doubt

Ask the member. If the answer touches another member's files or a shared contract, the member asks the owner. Stopping to ask is always correct.
