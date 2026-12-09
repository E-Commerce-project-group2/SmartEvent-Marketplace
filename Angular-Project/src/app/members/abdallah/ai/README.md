# AI in Products & Inventory (Abdallah)

The five AI work packages of Revision 02 (page 3): `AI-PROD-01` Seller Assistant, `AI-PROD-02` Image Enhancer, `AI-PROD-03` Condition Checker, `AI-PROD-04` Dynamic Pricing, `AI-PROD-05` Intelligent Search. Approved on 9 Dec 2026 for these five tasks only; the global AI status and other members' assignments are unchanged.

## How it is built
- **One engine.** Everything goes through the shared `AiService` of `core/ai` (Ollama and ComfyUI on this computer, reached through the dev proxy). There is no second engine, backend or database, and `core/ai` and `features/ai` are not changed.
- **This folder** is Abdallah's layer on top: pure functions and small classes with unit tests. The pages only call them.
- **The real catalog.** The engine's own `AiCatalogService` reads another project's `products` with other field names and finds none of ours, so `ai-product-adapter.ts` feeds the engine from `ProductService`, `CategoryService` and `RentalService`.
- **Suggestions only.** Every AI answer is shown for review. It changes the product form only when the seller clicks **Use** on that one suggestion, through `applySuggestion`, which refuses a value that breaks the product rules. Nothing writes to MockAPI; the seller still presses Save product.
- **Never invented.** AI cannot suggest weight, sizes, stock, offer type, status, photos, or anything else outside the list in `ai-suggestions.ts`. A description that mentions a measurement the seller did not give is thrown away. Condition findings need a location and evidence. Prices come from calculation, not from a language model.
- **Manual first.** If AI is off, missing a model, or fails, the page says exactly why and works as before. `ai-availability.ts` turns the engine's health report into a one-line reason.

| File | What it holds |
|---|---|
| `ai-types.ts` | The part of `AiService` the pages use (tests pass a fake with the same shape) |
| `ai-availability.ts` | "Ollama is not running", "the model qwen3-vl:4b-instruct is not installed", "ComfyUI is not running" |
| `ai-product-adapter.ts` | Real `Product` and rentals to the engine's shapes; the comparable listings |
| `ai-suggestions.ts` | The allowed fields, `applySuggestion`, tag rules, the panel state class |
| `price-advice.ts` | AI-PROD-04 |
| `semantic-search.ts` | AI-PROD-05 |
| `seller-assistant.ts` | AI-PROD-01 |
| `condition-checker.ts` | AI-PROD-03 |
| `image-enhancer.ts`, `image-canvas.ts` | AI-PROD-02 |

## The five features
| Task | Where | What it does |
|---|---|---|
| `AI-PROD-04` Dynamic Pricing | Manage Products, "Offer and pricing", **Price advice** | Median daily price of at least 3 comparable listings (published, same real category), adjusted 8% by 90-day utilisation; weekly price keeps the comparables' median discount; sale price is their median. Fewer than 3 comparables: no suggestion. **No model is used**, so it works without AI servers. |
| `AI-PROD-05` Intelligent Search | Products listing, under the search box | **Search by meaning (AI)** ranks products with BGE-M3 (Arabic and English match each other); **Search by photo (AI)** has the vision model describe a photo, then ranks by that description. Guests can use it. Other filters still apply. On failure the normal search is shown with the reason. |
| `AI-PROD-01` Seller Assistant | Manage Products, top of the form, **Suggest with AI** | From a photo (vision model) or typed facts (text model): English and Arabic name and description, one of the 7 real categories (the schema only allows real ids) and tags. Lists what was seen and what the seller must fill in. |
| `AI-PROD-03` Condition Checker | Manage Products, under the condition note, **Check condition** | Visible damage from up to 4 photos. The seller ticks the real defects; only then are `condition` and `conditionNote` suggested. Never "new", never "damaged"; the note says it was AI-assisted and confirmed by the seller. Existing fields only; no schema change. |
| `AI-PROD-02` Image Enhancer | Manage Products, "Photos", **Enhance photo** | Brightness in the browser, then the engine's `product-enhance` workflow scales by 1.5 and sharpens. No generated content, so the product and its damage look as they are. **Download only**: photos on a product are links and MockAPI stores no files, so the seller hosts the file and pastes the link (`IMG-01`, open decision 13). |

## What was verified, and how
**Mocked** means the real application code ran (the real `AiService`, gateway, schema validation and repair, my modules and the pages) while the answers of Ollama and ComfyUI were supplied by the test page. **Real** means the real model or data answered.

| Check | Result | Kind |
|---|---|---|
| Unit tests of every module (foundation 22, pricing 12, search 13, seller 11, condition 11, enhancer 8) | pass | Fake `AiService` |
| Price advice in Manage Products with the live catalog (35 products, company 1) | 4 comparables, median 12 JOD, weekly 66.024, sale 145; Use fills the fields; 0 writes | **Real data**, no model needed |
| Search by meaning and by photo in the listing | ranking, match percentages, "AI saw", filters, fallback when Ollama is down, missing vision model message | Mocked Ollama (concept-vector embeddings) |
| Seller Assistant in the form | text model and vision model paths, Use per field, invented measurement dropped, bad output retried then refused, unavailable messages, manual save unchanged | Mocked Ollama chat |
| Condition Checker | findings with evidence, confirm step, grade and note applied | Mocked Ollama chat |
| Image Enhancer | upload, `product-enhance` workflow submitted, before and after, download link; lighting-only fallback when ComfyUI is off | Mocked ComfyUI (the "after" picture in the screenshot is synthetic noise) |
| **BGE-M3 ranking of the 35 real products** | "كراسي للأعراس" gives Banquet Chair first; "tent for outdoor event" gives only the Outdoor Event Tent; "fireworks and cake" gives nothing; photography in Arabic gives Photo Booth. Relevant scores 0.55 to 0.75, unrelated 0.35 to 0.50, which set the two cut-offs (`MIN_MATCH` 0.5, `RELATIVE_BAND` 0.12) | **Real model** (CPU), called directly, not through `AiService` |
| `qwen3.5:9b`, `qwen3-vl:4b-instruct`, ComfyUI and SDXL | **not verified** | not installed on this computer |
| A signed-in company on real Firebase | **not verified** | postponed to the final stage |

Screenshots (phone width; the Browser pane is narrow) are in `verification/`.

## Real-model verification (9 Dec 2026, second pass)

This pass ran the real dev server and the **real Ollama**, with the MockAPI hosts answered by an in-memory copy of the live data (nothing reached MockAPI; sign-in was injected, not a Firebase login). The two chat models the engine asks for are not installed, so the engine was pointed at a **separate CPU-only Ollama** (port 11435, a hard-linked copy of the model store, so the user's own Ollama and models were not touched) where `qwen3-vl:4b-instruct` and `qwen3.5:9b` are **aliases of `gemma3:4b`**. BGE-M3 is the real model. So the pipeline ran with real model output, **but not with the models the project specifies**.

| Feature | What ran | Result | Counts as |
|---|---|---|---|
| `AI-PROD-05` search by meaning | real BGE-M3 (CPU), Arabic query "كراسي للأعراس" through the listing | 4 results, Banquet Chair first, then sofa, dining table, wedding arch | **Real** (BGE-M3 is the specified model) |
| `AI-PROD-05` search by photo | a real chair photo, gemma3:4b vision, then BGE-M3 | "AI saw: a row of red banquet chairs…", Banquet Chair first, 60 s on CPU | **Real pipeline, stand-in vision model** |
| `AI-PROD-01` Seller Assistant | the same photo, gemma3:4b vision and text | English and Arabic name and description, the right category, tags; **Use** filled the name field; the model wrongly called the frame "gold" (the seller reviews it) | **Real pipeline, stand-in model** |
| `AI-PROD-03` Condition Checker | the same photo | 5 low-severity findings with evidence for the seller to tick (a small model over-reports on a clean photo; nothing is applied until confirmed) | **Real pipeline, stand-in model** |
| `AI-PROD-04` Dynamic Pricing | 35 real products, no model | the review list now names the 5 comparable listings with their prices; median 12 JOD/day, weekly 66.024, sale 145 | **Real data** |
| `AI-PROD-02` Image Enhancer | real photo | the lighting step ran in the browser; the sharpen-and-enlarge step was skipped with "ComfyUI is not reachable" | **Partly real**: ComfyUI is not installed, so the main step is **not verified** |

Not verified at all: `qwen3.5:9b`, `qwen3-vl:4b-instruct`, ComfyUI with SDXL, and a real Firebase sign-in. Inference was CPU only (the GPU has 2 GB and Ollama's CUDA build crashes on it); answers took 12 s to about 3 minutes.

## Findings about this computer (needed before the final live check)
1. **Models missing.** Ollama has `bge-m3`, `embeddinggemma`, `qwen2.5:0.5b`, `gemma4:12b` and `gemma3:4b`. The engine requires `qwen3.5:9b` and `qwen3-vl:4b-instruct` (about 6 GB and 3 GB).
2. **ComfyUI is not installed** at `Desktop\EventAI\ComfyUI_windows_portable` (the engine README's path), so nothing listens on port 8188.
3. **Ollama crashes on the GPU for embeddings.** `POST /api/embed` returns `500 llama-server process has terminated … CUDA error`. The same call with `options.num_gpu = 0` (CPU) works. The engine's gateway does not pass `num_gpu`, so Search by meaning would show "AI could not finish" and fall back to the normal search on this machine until the CUDA problem is fixed (graphics driver or Ollama update, or running Ollama on CPU). This is a machine problem, not a code problem.

## Final live verification (when you approve it)
1. `ollama pull qwen3.5:9b` and `ollama pull qwen3-vl:4b-instruct`; install and start ComfyUI per `core/ai/README.md`; fix or work around the CUDA error.
2. `npm start`, sign in as `company1@smartevent.test` (and use the public listing as a guest).
3. Repeat the browser checks of this table with real answers: Suggest with AI (text, then a photo), Check condition (a real photo of a damaged item), Enhance photo, Search by meaning and by photo. Keep MockAPI writes blocked.
4. Re-check the two search cut-offs with the vision-model descriptions; they were measured on text queries.

## Deployment limits (development demo only)
- Ollama and ComfyUI run on the developer's computer and are reached through `proxy.conf.json` of the **dev server**. A deployed site cannot reach them without a server in between, so AI features show "AI is not running on this computer" there and every page keeps working. This is the same limit as the engine's README.
- Guests can use Search by meaning and by photo. On the dev server that exposes the local models to anyone who can open the page. Before any deployment this needs a server-side gateway with rate limits.
- Text typed into AI fields is cleaned of secrets by `AiService.security` and passed as untrusted data; photos stay in the browser and go only to the local models; nothing is stored.
- Role checks in the browser are not protection (the project's known MockAPI limit).
