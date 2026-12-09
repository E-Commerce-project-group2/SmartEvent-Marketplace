# AI engine (Central AI, Phase 07)

Local only: Ollama and ComfyUI on this machine, reached through the Angular dev proxy. Pages are under `/ai` and need a signed-in user. **Pages and other members' code call `AiService` only** (`services/ai.service.ts`); the capability list with methods, models and caller duties is `config/capabilities.ts` (also `ai.capabilities`).

## Approved models (no others)
| Job | Model | Used by |
|---|---|---|
| reasoning, structured JSON, agent and function calling | `qwen3.5:9b` | `chat()`, `structured()` |
| vision | `qwen3-vl:4b-instruct` | `eyes.*`, `vision()` |
| embeddings, semantic search, RAG | `bge-m3:latest` | `rag.search()`, `rag.rank()` |
| image generation and transformation | SDXL 1.0 (`sd_xl_base_1.0.safetensors`) through ComfyUI | `generate()`, `picture()` |

A missing model is reported by name; it is never replaced by another one.

## Start
1. Ollama with the three models above.
2. ComfyUI (portable install, has `sd_xl_base_1.0.safetensors`), from `Desktop\EventAI\ComfyUI_windows_portable`:
   `.\python_embeded\python.exe -s ComfyUI\main.py --windows-standalone-build --listen 127.0.0.1 --port 8188 --disable-auto-launch`
3. From `Angular-Project`: `npm start`. Restart it after any change to `proxy.conf.json`.

After editing `public/ai/knowledge/*.md`: `node scripts/build-embeddings.mjs`.

## How each requirement is met
- **Gateway (AI-CORE-01)**: `ai-gateway.service.ts` is the only code that talks to Ollama and ComfyUI. Timeouts come from `config/ai.config.ts` (`limits`), every call accepts an `AbortSignal`, streaming through `onToken`, `status()`/`health()` report installed models, loaded models, ComfyUI and the queue length. A busy queue (`maxQueuedJobs`) refuses new jobs instead of growing. No keys or secrets exist anywhere; the browser reaches only the dev proxy.
- **Agent and tools (AI-CORE-02)**: the model chooses among an allow-listed tool set (`tools/registry.ts`). Before a tool runs: role and `ai:use` (and `capability` / `requiresCompany` when a tool declares them) → strict schema check (unknown arguments are rejected) → the tool's own business rule `check()` → for confirmed/write tools a fresh authorization check, the user's confirmation, and a second authorization check. A `write` tool is only reported as done when its result carries `confirmed: true` from the application service; otherwise the answer gets an explicit "NOT completed" note. **No write tool exists yet** (cart, booking, events, RFQ are `unavailable` stubs). Requests to approve accounts, change roles or skip payment/approval are refused in code before any model is asked (`AiSecurityService.forbiddenIntent`).
- **RAG (AI-CORE-03)**: precomputed BGE-M3 vectors for `public/ai/knowledge`, a bounded cache for everything else. A section can be limited to roles with `<!-- audience: admin, company -->`. Support never answers without a grounded search; with no match it is told so and must not guess. Instruction-like sentences in retrieved text are removed before the model sees it.
- **Vision (AI-CORE-04)**: `eyes.product / condition / venue / eventPlanning / searchQuery` return typed reports with `observed` (visible facts), `estimated` (guesses with basis and confidence), `cannotJudge`, and a disclaimer added by code. Images are checked (real JPEG/PNG/WEBP data, size, count) before any model call. Identity or face checks and "is it safe/certified" tasks are refused.
- **Image generation (AI-CORE-05)**: `generate()` runs the workflows in `public/ai/workflows` on ComfyUI. The result has `generated: true`, a `label` and `basedOnUpload`; show the label and call `releaseImage()` when the picture is gone. Cancelling removes the job from the ComfyUI queue or interrupts it, even in the moment it moves from waiting to running. Progress is the status text (queued/generating and seconds); ComfyUI step percentages would need a websocket proxy and are not available.
- **Memory (AI-CORE-06)**: conversation and `rememberTask()` notes are kept per account **and** company in `sessionStorage` (this tab only), as role and text only, scrubbed of tokens, passwords and card numbers and bounded. They are deleted on sign-out, account change or company change; private vectors are dropped with them.
- **Security (AI-CORE-07)**: see `docs/AUTHORIZATION.md` (Central AI context). Retrieved text, tool results and files are wrapped as data and stripped of instruction-like sentences; secrets are removed from answers.
- **Validation (AI-CORE-08)**: schemas in `validators/schema.ts` (types, enums, ranges, lengths; strict for tool arguments), one repair attempt for malformed model JSON, then an explicit error. Prices, totals, dates and geometry are computed in `utils/maths.ts`. Money amounts in an answer that appear in no tool result and in nothing the user or system wrote are listed in `unverifiedAmounts` and flagged in the text (`validators/grounding.ts`).

## Tests
- `node src/app/core/ai/tests/run.mjs`: **simulated** tests, no servers needed (maths, validation, security, tools, agent rules, gateway with scripted servers, cancellation, memory isolation, image workflow with a scripted ComfyUI). Tests in `core.spec.ts` are named `[simulated]`.
- `node src/app/core/ai/tests/run.mjs live`: the same plus **live** tests on the real Ollama and ComfyUI (`[live]` tests and every feature with a test-only catalog). Outputs go to `node_modules/.cache/ai-test-output`.
- `node src/app/core/ai/tests/bench.mjs <label>`: real timings (results in `node_modules/.cache/ai-bench`). `AI_BENCH_SET="unloadOnModelSwitch=false,comfy.freeAfterEachImage=true"` tries a setting without editing code.

The live run replaces the browser canvas and the signed-in user, so it does not test the pages, the face/video frame extraction or the browser dev proxy. Simulated tests prove the engine's checks, not what a real model says.

## Measured performance (RTX 3070 Laptop 8 GB, this machine, two runs each)
Old policy = ComfyUI freed after every image, no unload on model switch.

| Step | Old policy | Now |
|---|---|---|
| Qwen3-VL call right after a Qwen3.5 call | 10.9 s / 10.3 s | 4.1 s / 4.1 s |
| Qwen3.5 call right after a vision call | 5.7 s / 5.5 s | 5.0 s / 4.9 s |
| Second image in a row (1024x768, 18 steps) | 10.6 s / 10.7 s | 9.1 s / 9.1 s |
| First image after a language model | 10.6 s | 10.6 s |
| Qwen3.5 cold load / warm tiny answer / JSON answer | 4.7-4.9 s / 82 ms / 430 ms | same |
| BGE-M3 cold load / warm embedding | 2.3 s / 25 ms | same |

What changed and why: before a chat needs a *different* approved model, the loaded chat models are unloaded explicitly (`unloadOnModelSwitch`); the 4B vision model and the 9B model cannot share 8 GB, and waiting for Ollama to evict on its own was the slow part. ComfyUI keeps SDXL loaded between images and is freed only when a language model needs the card (`comfy.freeAfterEachImage: false`). Tried and **rejected**: unloading BGE-M3 right after each embedding (`keepAlive.embedding: 0`) made every support answer 1.6 s slower (0.94 s → 2.6 s) for a 1.2 GB saving. Streaming (`onToken`) does not shorten the total time; a short answer showed its first text after 198 ms and finished after 1.0 s. VRAM while chatting with search is about 7.6 GB of 8.2 GB, so a larger `numCtx` or a second resident model is not safe. These numbers are from one machine on one day.

Other: one GPU job at a time (`GpuQueue`), identical questions reuse their cached vector, the vector cache is capped, identical tool calls in one step run once, and forbidden requests never reach a model.

## Layout
`config` (models, limits, feature list, capabilities), `services` (pages use `ai.service.ts` only), `tools`, `prompts`, `validators`, `utils` (all prices, dates and geometry are calculated here, not by the model). Forms: `features/ai/forms` (owned with the AI pages; not part of Phase 07).

## Needs data the External API does not have yet
MockAPI has only `users` and `companies`. Until `products`, `services`, `rentals` and `orders` exist, features 04, 07, 08, 12 and 19 stop with an explanation, and the others give advice without real listings or order status.

## Not available
- The assistant cannot add to cart, book, create events or request quotes; it says so (no write tool exists).
- PDF files (paste the text or upload page photos).
- Background removal and ControlNet (no model installed).
- A deployed site: browsers there cannot reach local Ollama/ComfyUI without a server in between. A server in between would also have to authenticate users, which this project does not have (no custom backend).
- **Server-side security.** Role, capability, company and confirmation checks run in the browser, and MockAPI has no access control, so anyone with the page can call the same endpoints directly. These checks stop mistakes, accidental misuse and a model being talked into things; they do not stop a determined user. See `docs/AUTHORIZATION.md`.
- Per-step image progress, and automatic recognition of invented product names inside free text (cards and tool data are real records; free text is checked only for money amounts).
