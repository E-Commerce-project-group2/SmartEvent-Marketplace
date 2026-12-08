# Smart Event Planning & E-Commerce - Angular

Angular + TypeScript, External API, Firebase Authentication only. No custom backend/database/Firestore. No secrets in frontend code.

## Layers (dependencies point downward only)
features -> core (auth, data, analytics, ai) -> shared
- `core/ai/services/ai.service.ts` is the only AI entry point for pages. The other services are internal. Setup, features and limits: `src/app/core/ai/README.md`.
- Only `core/ai/services/ai-gateway.service.ts` talks to Ollama/ComfyUI (via `proxy.conf.json`).
- Only `core/data/api.service.ts` talks to the External API; `mappers.ts` is the only file that knows its raw shape.
- The AI reads catalog data only through `core/ai/services/ai-catalog.service.ts` (read-only). Never raw API data to the model.
- Add an AI feature = one entry in `core/ai/config/features.ts` + one form in `features/ai/forms/`.
- NgModules (`standalone: false`): each feature has one `*.module.ts` (declarations + routes); every module imports `SharedModule`.

## Team rules (avoid conflicts)
- Each person owns top-level folders; ask the owner before touching others.
- One branch per page: `feature/<area>-<page>`; small PRs; `git rebase main` daily.
- `core/data/models.ts` and `core/ai/models/` are frozen contracts: add fields only.
- Only the Lead edits `package.json`, `app.module.ts`, `app-routing.module.ts`.

| Owner | Folders |
|---|---|
| Lead | `core/auth`, `layouts`, `shared`, `app.module.ts`, `app-routing.module.ts`, `environments` |
| Data | `core/data`, `core/analytics`, `features/dashboard` |
| AI | `core/ai`, `features/ai`, `scripts`, `public/ai` |
| UI | `features/home, auth, companies, marketplace, rentals, services, venues, catering, events, cart, account` |

## Known limits (no backend)
Roles/permissions are enforced in the browser only; real enforcement needs the External API. User data (orders, bookings...) is stored locally per browser. The AI setup targets a local machine (Ollama/ComfyUI on localhost).

## Run locally (Angular 18, NgModules)
```bash
npm install
npm start          # ng serve -> http://localhost:4200 (proxy.conf.json is already wired)
npm run build
```
Requires Node 18.19+ or 20.11+ / 22. Ollama (`:11434`) and ComfyUI (`:8188`) must be running for AI features.
