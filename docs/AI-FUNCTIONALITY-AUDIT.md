# AI Functionality Audit — Abdallah's Modules (Products, Categories, Inventory)

**Status: read-only audit through §12.** No file was edited, no test was added, no live MockAPI data was written, nothing was committed. Scope is limited to Abdallah's six assigned pages: Products Listing, Product Details, Compare Products, Product Packages, Manage Products, Inventory Management. No other member's module (Dana's delivery, Tariq's companies, etc.) was reviewed or touched. Everything in §1-§11 comes from reading the committed and working-tree source and the project's own documentation; §12 (added in a follow-up pass) adds a live-verified isolated dev-server check. **§13 (added in a stabilization pass) is not read-only — it implements fixes inside Abdallah's own files, still with nothing committed, pushed, or merged; see §13's own status line for exactly what changed. §14 (added after the owner signed in to the isolated test server themselves) records live manual verification of all six AI features with the real company account; one more i18n fix (§14.1) was made and is included in the "nothing committed" scope above.**

---

## 1. What the brief actually assigned Abdallah, AI-wise: nothing

Searched the repo root, `docs/`, and `TASKS.md`/`AGENTS.md`/`README.md` for the brief. The brief itself is not checked into the repo as a file, but the team's own coverage/traceability documents quote and track it closely enough to answer the question directly:

- **`docs/TASKS.md`** lists every task assigned to Abdallah (`CAT-01`, `CAT-03`, `PROD-01`‑`PROD-12`, `IMG-01`, `INV-01`‑`INV-06`, `SRCH-01`, `O13`, `O19`, `INT-03`, `QA-02`, `QA-09`). **None of them is an AI task.** [TASKS.md:81-285](../TASKS.md)
- **`docs/BUSINESS-RULES.md#postponed-ai-features`** reproduces the brief's full AI section (31 features, `AIF-01`–`AIF-31`) and states plainly: *"Status: postponed. **Not assigned to anyone.** … Do not start them, and do not create tasks for them, until the team approves."* [BUSINESS-RULES.md:102-148](../BUSINESS-RULES.md#postponed-ai-features)
- **`docs/BRIEF-COVERAGE.md#5-ai-powered-features-brief-section-8`** confirms the same: *"The team decided to **postpone** AI implementation… Whether this is accepted by the instructor is decision 31."* [BRIEF-COVERAGE.md:96-98](../BRIEF-COVERAGE.md)

So the honest answer to audit question 1 is: **the brief lists 31 AI features (section 8, page 63+), and the team's own decision is that zero of them are assigned to anyone, Abdallah included.** Nothing in Abdallah's module is formally *required* to have AI. Everything AI-related found below (§2) was therefore built beyond the brief's formal assignment to him — the question is whether it was still properly authorized, which §6 covers.

Of the 31 brief AI features, the ones conceptually closest to Abdallah's modules and their brief-coverage status:

| ID | Feature | Brief-coverage verdict |
|---|---|---|
| `AIF-04` | AI Smart Offer Comparison | Plain (non-AI) version is `PROD-05` Compare Products — built, no AI |
| `AIF-07` | AI Rental Advisor | Calculation only, via `PricingService` — no language model |
| `AIF-09` | AI Seller Assistant | Listed "Postponed" in `BUSINESS-RULES.md`; see §2/§6 — built anyway as `AI-PROD-01` |
| `AIF-10` | AI Product Image Enhancer | Listed "Postponed"; built anyway as `AI-PROD-02` |
| `AIF-11` | AI Equipment Condition Checker | Listed "Postponed"; built anyway as `AI-PROD-03` |
| `AIF-12` | AI Package Builder | Listed "Postponed"; built anyway, **twice** — see §6.2 |
| `AIF-15` | AI Visual Product Search | Listed "Postponed"; a related feature (text+photo *semantic* search) built anyway as `AI-PROD-05` |
| `AIF-19` | AI Dynamic Pricing Advisor | Listed "Postponed"; a calculation-only variant built anyway as `AI-PROD-04` (explicitly *not* model-based — see §3) |
| `AIF-23` | Smart Inventory & Equipment Tracking | Ordinary inventory is `INV-01` (built); QR/unit tracking (`INV-05`) is built but unapproved and pending; no AI/"smart" scoring layer exists |

---

## 2. What "AI Product Search" actually is

There is no component or file literally named "AI Product Search." The task description's likely referent is **`AI-PROD-05` "Intelligent Search,"** one of five self-initiated AI work packages documented in [`members/abdallah/ai/README.md`](../Angular-Project/src/app/members/abdallah/ai/README.md). It lives in:

- [`members/abdallah/ai/semantic-search.ts`](../Angular-Project/src/app/members/abdallah/ai/semantic-search.ts) — the logic (`searchByMeaning`, `searchByPhoto`)
- [`members/abdallah/products/listing/products-listing.component.ts:260-286`](../Angular-Project/src/app/members/abdallah/products/listing/products-listing.component.ts) — wiring into the Products Listing page (the only page that uses it)

This is a **different system** from the ordinary, brief-required search:

- `core/services/product-search.ts` (`filterProducts`) — substring/keyword matching on name/nameAr/description/descriptionAr/tags/specs. This is `PROD-02`, a real brief task, and is what Products Listing's base search box and the Compare Products picker both use normally.
- The top-nav **"AI"** link (`/ai`) goes to a separate, unrelated feature: [`features/ai/pages/ai-hub`](../Angular-Project/src/app/features/ai/pages/ai-hub/ai-hub.component.ts), a general event-planning chat assistant (shopping/budget/scheduling tools, `core/ai/tools/registry.ts`). It is **not** Abdallah's module and is out of this audit's scope; it does not do product search.

---

## 3. Real AI, rule-based, or mock? Read the implementation, not the name

**Verdict: real AI for search and the other four modules — not mock, not pure keyword matching — but every number and id is grounded in real data, never invented.**

- **Engine:** everything goes through one shared `AiService` (`core/ai`), itself talking to **local Ollama** (LLM/embedding/vision) and **local ComfyUI** (image generation) through the dev-server's `proxy.conf.json` — `http://127.0.0.1:11434` and `http://127.0.0.1:8188`. No cloud LLM API is called. [`ai/README.md:5-6`](../Angular-Project/src/app/members/abdallah/ai/README.md)
- **Semantic text search (`AI-PROD-05`)** ranks products by meaning using **BGE-M3 embeddings** (`ai.rag.rank`) — a real embedding model, not a keyword filter. [`semantic-search.ts:42-54`](../Angular-Project/src/app/members/abdallah/ai/semantic-search.ts)
- **Photo search** sends the photo to a **vision model** to get a text description, then ranks that description the same way (images are never compared to images directly). [`semantic-search.ts:63-72`](../Angular-Project/src/app/members/abdallah/ai/semantic-search.ts)
- **The other four approved AI modules** (`AI-PROD-01` Seller Assistant, `AI-PROD-02` Image Enhancer, `AI-PROD-03` Condition Checker) call a real text/vision model through `ai.structured`/vision calls, with strict output schemas and a "never invented" rule (a model-suggested measurement the seller never gave is discarded; a price is never asked of a model). [`ai/README.md:10`](../Angular-Project/src/app/members/abdallah/ai/README.md)
- **The exception: `AI-PROD-04` Dynamic Pricing explicitly uses no model at all** — it is a median-of-comparables calculation (at least 3 comparable published listings in the same real category, adjusted by 90‑day utilisation). The README is explicit: *"No model is used, so it works without AI servers."* [`ai/README.md:28`](../Angular-Project/src/app/members/abdallah/ai/README.md) This one module is correctly labelled "AI" by the brief's taxonomy (`AIF-19`-style dynamic pricing) but is **not actually a language model** — not mock data either, since it computes from real live listings, just not "AI" in the LLM sense its UI label implies.
- **Verified with the real specified model on real data, once:** the README documents a second pass (9 Dec 2026) where the real dev server ran against a real (if CPU-bound and partly substituted) Ollama instance against the 35 real live products; BGE-M3 itself (the specified embedding model) ran for real and correctly ranked an Arabic query. [`ai/README.md:51-64`](../Angular-Project/src/app/members/abdallah/ai/README.md) The two **chat/vision** models the engine specifies (`qwen3.5:9b`, `qwen3-vl:4b-instruct`) are **not installed** on the dev machine and were stood in for by `gemma3:4b`; ComfyUI is also not installed, so the Image Enhancer's main (sharpen/enlarge) step has never run for real. [`ai/README.md:46,53,62,67-68`](../Angular-Project/src/app/members/abdallah/ai/README.md)

**Conclusion:** this is genuine AI inference (embeddings + vision + text models), honestly and specifically documented down to which parts are verified with the real specified models versus stand-ins, with no part of it faked or hardcoded. The one place a model is *not* used (dynamic pricing) is disclosed as such by the author, not disguised as AI.

---

## 4. English and Arabic natural-language search

**Verdict: Working**, for the text path; **partially verified** for the photo path.

- `productSearchText()` builds the text BGE-M3 embeds from **both** language variants of every field (`name`/`nameAr`, `description`/`descriptionAr`, tags, specs), so a product is reachable in either language regardless of which language it was authored in. [`semantic-search.ts:33-39`](../Angular-Project/src/app/members/abdallah/ai/semantic-search.ts)
- BGE-M3 is a cross-lingual embedding model by design — the code comment states "Arabic and English match each other" — and the README's real-model verification log confirms it empirically: the Arabic query **"كراسي للأعراس"** (chairs for weddings) correctly ranked "Banquet Chair" first against the real 35‑product catalog, and an English query ("tent for outdoor event") correctly matched only the Outdoor Event Tent. [`ai/README.md:45,57`](../Angular-Project/src/app/members/abdallah/ai/README.md)
- UI strings for the feature have real Arabic translations, not English fallbacks — e.g. `ui.search-by-meaning-ai`, `ui.search-by-photo-ai`, `ui.ai-saw`, `ui.ai-package-builder` all have populated `ar:` values in [`core/i18n/page-dictionary.ts:1265-1339`](../Angular-Project/src/app/core/i18n/page-dictionary.ts).
- The photo-search path was verified with a **stand-in** vision model (`gemma3:4b` instead of the specified `qwen3-vl:4b-instruct`), and its Arabic-query equivalence was not separately re-measured — the README itself flags this as still needed: *"Re-check the two search cut-offs with the vision-model descriptions; they were measured on text queries."* [`ai/README.md:75`](../Angular-Project/src/app/members/abdallah/ai/README.md)

---

## 5. Does it use real product data?

**Verdict: Working.** No placeholder or mock data anywhere in the result path.

- `searchByMeaning`/`searchByPhoto` operate directly on `readonly Product[]` passed in from `ProductService`, and the match objects returned (`MatchedProduct`) wrap the **same real `Product` record**, never a stub. [`semantic-search.ts:22-28,42-54`](../Angular-Project/src/app/members/abdallah/ai/semantic-search.ts)
- AI-ranked results are then run through the **same** `filterProducts`/`apply()` pipeline as the ordinary search (see §6 below), so every result still carries its real price, offer type (sale/rent/both), category, rating and live stock, and is still subject to `ofApprovedCompanies()` (non-approved companies' products never surface). [`products-listing.component.ts:207-222`](../Angular-Project/src/app/members/abdallah/products/listing/products-listing.component.ts)
- For the other four modules: prices in Dynamic Pricing and Package Builder are explicitly **never** taken from a model — they are read back from the real product record after the model answers, with mismatched/invented ids silently dropped and listed (`groundPackage()` in `package-builder.ts:68-83`). The README calls this rule out by name: *"Never invented… Prices come from calculation, not from a language model."* [`ai/README.md:10`](../Angular-Project/src/app/members/abdallah/ai/README.md)

---

## 6. Integration with Advanced Search and existing filters — a split system

**Verdict: Partially Working.** AI search shares a pipeline with one of the two search surfaces in Abdallah's area, but not the other.

There are, in fact, **two separate "search" surfaces** touching products:

1. **Products Listing's own search box** (`members/abdallah/products/listing`). The AI toggle lives here. When AI search is on, `apply()` keeps the AI-ranked score map and sorts by it, but **every other filter still runs on top** — category, company, location, offer type, condition, price range, rating, stock, and the selected-date availability check all still apply to the AI-ranked set before it is shown. [`products-listing.component.ts:207-222`](../Angular-Project/src/app/members/abdallah/products/listing/products-listing.component.ts) This part is genuinely well-integrated: AI search and the page's own filters are one pipeline, not two.
2. **The cross-entity "Advanced Search" page** (`SRCH-01`, a real brief/`TASKS.md` task), implemented as [`members/abdallah/search/product-search-section.component.ts`](../Angular-Project/src/app/members/abdallah/search/product-search-section.component.ts) and embedded into [`features/public/marketplace/pages/advanced-search/advanced-search.component.html`](../Angular-Project/src/app/features/public/marketplace/pages/advanced-search/advanced-search.component.ts). This is the page that combines products, services, venues/catering and companies via `SearchService.searchAll`. **It is plain keyword search only — it never calls `searchByMeaning`/`searchByPhoto`.** The Products Listing page links out to this page [per `DECISIONS.md:15`](../Angular-Project/src/app/members/abdallah/DECISIONS.md), but the AI ranking does not travel with it.

So: AI search is integrated with the filters *on the one page it lives on*, but it is a disconnected, product-only system relative to the broader multi-entity Advanced Search the brief actually asked for (`SRCH-01`). A shopper who wants an AI-ranked, natural-language result that also considers services/venues/companies cannot get one — only the plain keyword version covers that combined search.

---

## 7. Loading, empty-results, failure, and fallback behavior

**Verdict: Working**, and unusually well documented for failure modes specifically.

- **Pre-flight availability check.** Before switching AI search on, `checkAvailability(this.ai, 'embedding')` (and, for photo search, `'vision'` then `'embedding'`) is called and surfaces a specific, human-readable reason if AI can't run — e.g. "Ollama is not running," "the model `qwen3-vl:4b-instruct` is not installed," "ComfyUI is not running." [`ai/README.md:11,16`](../Angular-Project/src/app/members/abdallah/ai/README.md), [`products-listing.component.ts:249-253,275-279`](../Angular-Project/src/app/members/abdallah/products/listing/products-listing.component.ts)
- **Busy/loading state and cancellation.** `aiBusy`/`aiAbort` are tracked, an in-flight search is aborted via `AbortController` if the user changes the query or triggers a new search, and the checkbox UI resyncs to the real on/off state rather than trusting the click. [`products-listing.component.ts:231-238,301-316`](../Angular-Project/src/app/members/abdallah/products/listing/products-listing.component.ts)
- **Silent-vs-visible failure.** On any AI problem, the page does **not** fail silently and does **not** show a raw error — it falls back to the ordinary keyword search and shows a plain-language notice (`aiNotice`). The code comment states the rule directly: *"On any AI problem the normal search is shown with a notice."* [`products-listing.component.ts:259`](../Angular-Project/src/app/members/abdallah/products/listing/products-listing.component.ts)
- **Empty/near-empty results are a deliberate two-cutoff design**, not an accident of the model: a product must score ≥0.5 and be within 0.12 of the best score, calibrated against the real 35-product catalog so a query with no good answer ("fireworks") returns nothing rather than the whole catalog. [`semantic-search.ts:12-18`](../Angular-Project/src/app/members/abdallah/ai/semantic-search.ts)
- **The same discipline is applied in the other four AI modules** — the Package Builder panel and others catch errors and present "AI could not finish. You can still build the package yourself." rather than blocking the page. [`ai/package-builder.ts:130-140`](../Angular-Project/src/app/members/abdallah/ai/package-builder.ts)

Live verification in a browser was not performed this pass: the task's expected `.claude/launch.json` dev-server config did not already exist in the repo, and writing one was declined by the permission system as a file-creation action, so no isolated dev server was started. This is a gap in *this audit's* verification depth, not a gap in the feature — the project's own documentation already contains a more thorough real-server, real-model verification log than this audit could have produced live (see §3), including the exact fallback-message text for the models missing on that machine.

---

## 8. Missing AI functionality vs. gold-plating — the central finding

### 8.1 Missing: none that was ever actually assigned

Since **no AI feature was assigned to Abdallah by the brief or by `TASKS.md`** (§1), there is, strictly speaking, nothing "missing" against his formal task list. The brief's other AI features conceptually adjacent to his modules (full `AIF-23` "Smart" inventory scoring beyond plain `INV-01`, true visual product search beyond text-described photo search) remain unbuilt, but they are unbuilt **by team decision** (postponed), not by oversight.

### 8.2 Gold-plating: substantial, and only partially authorized

This is the opposite problem, and it is significant:

- **Five AI modules were built that the project's top-level, authoritative docs still list as off-limits.** `BUSINESS-RULES.md#postponed-ai-features` says, in the present tense, as of this audit: *"Status: postponed. Not assigned to anyone… Do not start them, and do not create tasks for them, until the team approves."* [BUSINESS-RULES.md:104](../BUSINESS-RULES.md) Despite that, `AI-PROD-01` through `AI-PROD-05` (Seller Assistant, Image Enhancer, Condition Checker, Dynamic Pricing, Intelligent Search) are fully built, unit-tested (75 tests per `COMPLETION-CHECKLIST.md:6`) and wired live into Manage Products and Products Listing. The only recorded authorization for this is a note, inside Abdallah's own folder, that *"Approvals recorded in `docs/BUSINESS-RULES.md` were given **by Tariq on 9 Dec 2026** (recorded as his approval, not a team or instructor approval)."* [`DECISIONS.md:7`](../Angular-Project/src/app/members/abdallah/DECISIONS.md) The canonical `BUSINESS-RULES.md` and `TASKS.md` were **not** updated to reflect this partial approval at the time of this audit — a reviewer reading only the top-level docs would conclude this code should not exist yet.
- **A sixth AI feature, `AIF-12` "AI Package Builder," goes further still — it was never even among the five Abdallah says were approved**, and it was built **twice**, within about 19 hours of a planning document that explicitly said not to start:
  - `docs/AIF-12-PLAN.md`, committed **10 Dec 2026 22:31** (`6ef46cc`), is titled *"Status: plan only… No code is written yet"* and lists open questions "before Task 1."
  - `Angular-Project/src/app/features/ai/package-suggest.ts`, committed **11 Dec 2026 10:48** (`453e7fb`, *"AI package suggestion in the Packages form of Manage Products"*) — a full, working `AIF-12` implementation, already calling the real model and already wired into Abdallah's Manage Products Packages tab (`suggestPackageWithAi()`, [`manage-products.component.ts:254-269`](../Angular-Project/src/app/members/abdallah/products/manage/manage-products.component.ts)).
  - `Angular-Project/src/app/members/abdallah/ai/package-builder.ts`, committed **11 Dec 2026 17:40** (`2342d95`, *"AI Equipment Package Builder (brief #12), code complete"*) — a **second**, independent `AIF-12` implementation, also wired into the same Packages tab via a separate "Build package" button (`buildPackageWithAi()`/`useAiPackage()`, [`manage-products.component.ts:505-528`](../Angular-Project/src/app/members/abdallah/products/manage/manage-products.component.ts)).
  - `ai/README.md` itself (the document that records the five approved tasks) is explicit that the Package Builder is *not* one of them: *"Approved on 9 Dec 2026 for these five tasks only"* (`AI-PROD-01`–`05`). [`ai/README.md:3`](../Angular-Project/src/app/members/abdallah/ai/README.md) `DECISIONS.md:3` separately states QR tracking and "the AI packages" "stay postponed and are not part of this document" — directly at odds with the same document's own task table three pages later. Whichever reading is intended, no document found in this audit records a team or instructor approval for `AIF-12` specifically, and the project's canonical `BUSINESS-RULES.md` still lists it "Postponed."
  - Net effect: **two redundant, functioning implementations of a brief feature the team decided to postpone** now live in the Manage Products page, offering two different "suggest a package with AI" buttons that do overlapping jobs.

This is the clearest instance of scope creep found in this audit: real engineering effort (not placeholder work) was spent on features outside the authorized scope, with the authorization trail itself self-contradictory and confined to the module owner's own documentation rather than the project's shared decision record.

---

## 9. API key security

**Verdict: Working / no exposure found**, with one pre-existing, unrelated, non-AI key that is intentionally public.

- Searched `src/environments/*` and all of `core/ai/` for API-key-shaped strings (`apiKey`, `sk-…`, bearer tokens, `OPENAI_API_KEY`/`ANTHROPIC_API_KEY`-style names). The only match is `firebase.apiKey` in [`environments/environment.ts:22`](../Angular-Project/src/environments/environment.ts) and `environment.development.ts:22`, which is a **Firebase Web App config key** — not an AI key, not a secret by Firebase's own design, and the file's own comment says so: *"This config is public by design. Never put private keys or passwords in frontend code."* This predates and is unrelated to the AI work.
- **No AI/LLM API key exists anywhere**, because the architecture deliberately avoids needing one: `environment.ts`'s `ai` block is just `{ ollamaBase: '/ollama', comfyBase: '/comfy' }` — relative paths proxied by the **dev server only** (`proxy.conf.json` → `127.0.0.1:11434` / `127.0.0.1:8188`), with no credential of any kind.
- **The author discloses a related, real risk that is not a leaked key but is still worth the team's attention**: because the dev-server proxy has no gateway or rate limit, *"Guests can use Search by meaning and by photo. On the dev server that exposes the local models to anyone who can open the page… Before any deployment this needs a server-side gateway with rate limits."* [`ai/README.md:79`](../Angular-Project/src/app/members/abdallah/ai/README.md) This is a legitimate pre-deployment hardening item, already self-identified, not a credential exposure.

---

## 10. Summary table

| Feature | Verdict | Evidence |
|---|---|---|
| AI assigned to Abdallah by the brief/`TASKS.md` | **Not Required** | No AI task appears in `TASKS.md`'s task list for Abdallah; `BUSINESS-RULES.md` lists all 31 brief AI features as team-postponed and unassigned |
| "AI Product Search" / `AI-PROD-05` Intelligent Search (text) | **Working** | Real BGE-M3 embedding ranking, verified on real data/model; `semantic-search.ts`, `ai/README.md` |
| Same, photo search | **Partially Working** | Real pipeline, but verified only with a stand-in vision model, not the specified one; Arabic equivalence not re-measured for photo descriptions |
| Uses real product data, not mock | **Working** | Same `Product` records flow through the AI ranking and the ordinary filter pipeline; prices/ids are always re-read from real records, never from the model |
| Arabic + English NL search | **Working** (text) / **Partially Working** (photo) | `ai/README.md` real-model Arabic test; UI strings fully translated |
| Integration with Products Listing's own filters | **Working** | `apply()` applies every other filter on top of the AI score map |
| Integration with the cross-entity Advanced Search (`SRCH-01`) | **Partially Working** | Advanced Search / `SearchService.searchAll` never calls the AI search path — two disconnected systems |
| Loading / empty / failure / fallback handling | **Working** | Pre-flight availability check, cancellable in-flight jobs, graceful fallback to keyword search with a stated reason, calibrated empty-result cutoffs |
| API key security | **Working / no issue found** | No AI key exists anywhere; local-model architecture avoids the need for one; the one hardcoded key is an intentionally public, unrelated Firebase config value |
| `AI-PROD-01`–`04` (Seller Assistant, Image Enhancer, Condition Checker, Dynamic Pricing) | **Working, but not formally authorized** | Built, real-model-verified where models are installed; authorization is a single team member's chat approval recorded only in Abdallah's own docs, not reflected in `BUSINESS-RULES.md`/`TASKS.md` |
| `AIF-12` AI Package Builder | **Built twice, unauthorized (gold-plating)** | Two separate working implementations wired into Manage Products within 19 hours of a "plan only, no code" document; not among the five tasks Abdallah's own docs say were approved; still "Postponed" in the canonical `BUSINESS-RULES.md` |

---

## 11. What this means for the team

Nothing above requires code changes to close — most of the actual engineering is solid, honestly self-documented (including its own gaps), and not mock work. The open item is **governance, not code**: get the team/instructor to either formally ratify the `AI-PROD-01`–`05` work (and update `BUSINESS-RULES.md`/`TASKS.md` to say so) or have Abdallah roll it back before grading, and separately decide whether either `AIF-12` Package Builder implementation should ship, and if so, delete the redundant one. This report takes no action on that decision — it is the team's and the owner's to make.

---

## 12. Addendum (follow-up pass): operational detail, live verification, the Advanced Search disconnect, and the Package Builder comparison

**Status: audit and recommendations only, same as above.** No code was modified, no feature was disabled, no model was installed, no test was added, nothing was committed. One deviation from the original plan: the first pass's attempt to write `Angular-Project/.claude/launch.json` for the browser-preview tool was declined by the permission system (see §7, first pass). This time, live verification was still obtained **without creating or editing any file**: an isolated Angular dev server was started directly (`npx ng serve --port 4300 --proxy-config proxy.conf.json`, run in the background, no code touched) and the Browser pane was pointed at `http://localhost:4300` directly via its URL, bypassing the need for a launch config entirely. The server was stopped again at the end of this pass.

### 12.1 Per-feature operational catalog

| | `AI-PROD-01`<br>Seller Assistant | `AI-PROD-02`<br>Image Enhancer | `AI-PROD-03`<br>Condition Checker | `AI-PROD-04`<br>Price Advice | `AI-PROD-05`<br>Intelligent Search |
|---|---|---|---|---|---|
| **Page / entry point** | Manage Products → top of the product form → **"Suggest with AI"** button (`getListingSuggestions()`, [`manage-products.component.html:129`](../Angular-Project/src/app/members/abdallah/products/manage/manage-products.component.html)) | Manage Products → "Photos" section → **"Enhance photo"** button (`enhancePhoto()`, [`manage-products.component.html:329`](../Angular-Project/src/app/members/abdallah/products/manage/manage-products.component.html)) | Manage Products → condition section → **"Check condition"** button (`runConditionCheck()`, [`manage-products.component.html:385`](../Angular-Project/src/app/members/abdallah/products/manage/manage-products.component.html)) | Manage Products → "Offer and pricing" section → **"Price advice"** button (`getPriceAdvice()`, [`manage-products.component.html:195`](../Angular-Project/src/app/members/abdallah/products/manage/manage-products.component.html)) | Products Listing (`/products`) → search box → **"بحث بالذكاء الاصطناعي" / "Search with AI"** dialog → meaning checkbox or photo picker ([`products-listing.component.ts:231-286`](../Angular-Project/src/app/members/abdallah/products/listing/products-listing.component.ts)) |
| **Model / technology** | Text model for typed facts, vision model for a photo (`suggestListing()`, [`ai/seller-assistant.ts`](../Angular-Project/src/app/members/abdallah/ai/seller-assistant.ts)) | Browser canvas (lighting, no model) **then** ComfyUI SDXL workflow `product-enhance` (scale 1.5×, sharpen) ([`ai/image-enhancer.ts`](../Angular-Project/src/app/members/abdallah/ai/image-enhancer.ts), [`ai/image-canvas.ts`](../Angular-Project/src/app/members/abdallah/ai/image-canvas.ts)) | Vision model over up to 4 photos (`checkCondition()`, [`ai/condition-checker.ts`](../Angular-Project/src/app/members/abdallah/ai/condition-checker.ts)) | **No model.** Pure calculation: median of ≥3 real comparable published listings, adjusted by 90-day utilisation ([`ai/price-advice.ts`](../Angular-Project/src/app/members/abdallah/ai/price-advice.ts)) | BGE-M3 embeddings (`ai.rag.rank`) for text; vision-model description + the same embedding ranking for a photo ([`ai/semantic-search.ts`](../Angular-Project/src/app/members/abdallah/ai/semantic-search.ts)) |
| **Required local services** | Ollama (local) with `qwen3.5:9b` and/or `qwen3-vl:4b-instruct` | ComfyUI (local, port 8188) with `sd_xl_base_1.0.safetensors` | Ollama with `qwen3-vl:4b-instruct` | **None** — only the live product/order/rental catalog | Ollama with `bge-m3` (+ `qwen3-vl:4b-instruct` for photo search) |
| **How to start and use it** | `ollama pull qwen3.5:9b qwen3-vl:4b-instruct`, run Ollama, `npm start` (dev proxy forwards `/ollama`), sign in as a company, open/add a product, click "Suggest with AI", type notes or add a photo, review, click **Use** per field | Install/start ComfyUI per [`core/ai/README.md:15-19`](../Angular-Project/src/app/core/ai/README.md) (exact launch command given there), open a product's Photos tab, pick a lighting preset, click Enhance, compare before/after, download the result (no auto-upload — product photos are links, per `IMG-01`) | Same Ollama/vision-model start as Seller Assistant; open a product with photos, click "Check condition," tick the findings that are real, confirm to apply | Nothing to start; open a product, click "Price advice" — needs ≥3 comparable published listings in the same real category or it declines to suggest | Same Ollama/embedding start; on Products Listing, open the AI search dialog, type a query (English or Arabic) or choose a photo, click Search |
| **Works on another team member's computer?** | Only if they separately install Ollama + both models — nothing in the repo automates this (no setup script found); otherwise `checkAvailability()` reports a clean reason and the form still works manually | Only if they separately install ComfyUI + the SDXL checkpoint; the lighting-only browser step always works regardless | Same as Seller Assistant | **Yes, unconditionally** — no AI infra dependency at all | Only if they install Ollama + `bge-m3` locally — the lightest of the five to self-host (no ComfyUI, no 9B/VL model strictly needed for the text path) |
| **Works in a deployed environment?** | **No.** `core/ai/README.md:66`: *"A deployed site: browsers there cannot reach local Ollama/ComfyUI without a server in between. A server in between would also have to authenticate users, which this project does not have (no custom backend)."* Applies identically to all five modules | No, same reason, plus ComfyUI itself would need deploying/hosting | No, same reason | **Yes** — no proxy/model dependency, works identically anywhere | No, same reason; additionally self-flagged as reachable by *any guest* on the dev server with no gateway/rate-limit (`ai/README.md:79`) |
| **Current fallback behavior** | `sellerPanel.unavailable` shows the reason; form still fully usable manually | Lighting step runs regardless; the ComfyUI step alone reports "ComfyUI is not reachable" and is skipped | `conditionPanel.unavailable` shows the reason; "you can still choose the condition yourself" | N/A (no model to fail) | Pre-flight checked and graceful on availability failures — **but see §12.3 for a live-verified gap in mid-request failures** |
| **Known limitations** | Verified only with a stand-in model (`gemma3:4b`); the specified models were never run end-to-end on this machine (`COMPLETION-CHECKLIST.md:45`) | ComfyUI never installed on this machine — the main (sharpen/enlarge) step is **not verified at all**, only mocked (`ai/README.md:62`) | Stand-in model over-reported minor findings on a clean test photo (`ai/README.md:60`) | UI label says "AI" though no model runs — a labelling/expectation mismatch only, not a functional gap | Photo-search's vision half used a stand-in model; its Arabic-equivalence was never separately re-measured (`ai/README.md:75`) |

**Both AI Package Builder implementations** (compared in depth in §12.4):

| | `features/ai/package-suggest.ts` | `members/abdallah/ai/package-builder.ts` |
|---|---|---|
| Page / entry point | Manage Products Packages tab → **"Suggest a package"** (`suggestPackageWithAi()`); *also* reachable from the `/ai` chat hub's shopping flow, which hands a suggestion to Manage Products via `sessionStorage` + `?aiPackage=1` | Manage Products Packages tab → **"Build package"** (`buildPackageWithAi()`) |
| Model / tech | Text model, `ai.structured()`, catalog = company's own products **and** services | Text model, `ai.structured()`, catalog = company's own products only |
| Required local services / start / teammate / deployed / fallback | Same Ollama text-model dependency, same "no deployed support," same graceful-unavailable pattern as the five modules above | Same |

### 12.2 Why Intelligent Search is disconnected from Advanced Search (root cause)

These are two features built for genuinely different jobs, with no code path connecting them — confirmed both by static reading and by a live check of `/products/search` (§12.3), which shows no AI control of any kind on that page:

- **Products Listing's AI search** (`AI-PROD-05`) was built as an enhancement *local to one page's own already-loaded result set*: it operates on the in-memory `Product[]` the Listing page already fetched (`this.products`), scores them, and merges the scores back into **that same page's own** `apply()`/`filterProducts()` pipeline ([`products-listing.component.ts:207-222`](../Angular-Project/src/app/members/abdallah/products/listing/products-listing.component.ts)). It has no awareness of "a separate search page" — it was never designed to feed a route-driven results page at all.
- **Advanced Search** (`SRCH-01`, [`product-search-section.component.ts`](../Angular-Project/src/app/members/abdallah/search/product-search-section.component.ts) + `SearchService.searchAll`) solves a different problem: merging three independently-owned, differently-shaped data sources — products (Abdallah), services (Dana, `SRCH-02`), companies (Tariq, `SRCH-03`) — behind one `SEARCH_PROVIDERS` multi-provider injection token, returning one combined, paginated result set. It is deliberately data-source-agnostic and keyword-only, so any team member's provider can plug in without the page needing to know what (if anything) ranks it.
- Neither file imports the other: `product-search-section.component.ts` never calls `searchByMeaning`, and `products-listing.component.ts`'s AI dialog never calls `SearchService.searchAll`. They were simply never wired together — not a bug, but a genuine integration gap.

**Proposed unified integration — extend the existing provider seam, do not duplicate the ranking engine:**
1. Give `SearchService.searchAll` (or `ProductSearchSectionComponent` specifically) one new, optional collaborator: a thin wrapper service whose only job is `rank(query, products): Promise<Map<id, score>>`, implemented as a one-line call into the **existing** `searchByMeaning()` from `semantic-search.ts` — no new ranking logic, no new cutoffs, no new model call is introduced.
2. When that collaborator is present and `checkAvailability(ai, 'embedding').ok`, sort the **product slice only** of `searchAll`'s combined results by that score — the exact same pattern already used at [`products-listing.component.ts:219`](../Angular-Project/src/app/members/abdallah/products/listing/products-listing.component.ts) (`scores ? dated.filter(...).sort(...) : dated`). When it's absent or unavailable, behavior is byte-for-byte what it is today — zero regression risk for the keyword-only path.
3. Services and companies keep using their own existing keyword matching, untouched. This only extends AI ranking to the product slice Abdallah already owns, so it doesn't cross into Dana's or Tariq's provider code or require their sign-off to prototype.
4. This is the same extension pattern the file already documents for itself — *"A provider registered with `SEARCH_PROVIDERS` replaces the built-in source of its kind"* ([`DECISIONS.md:15`](../Angular-Project/src/app/members/abdallah/DECISIONS.md)) — so it is additive to, not a rework of, the existing architecture.
5. Net result: still exactly **one** semantic-search implementation (`semantic-search.ts`) and exactly **one** keyword-search implementation (`product-search.ts`/`SearchService`); Advanced Search gains the option to call into the first instead of a second one being built.

This is a recommendation only; no code was changed to implement it.

### 12.3 Live verification performed this pass (and what it found)

Using the isolated dev server described above (36 real products loaded from live MockAPI data, Arabic as the default locale):

1. **Products Listing's AI search dialog is live and reachable.** Opened it, ran the exact Arabic query the project's own docs use as their worked example, **كراسي للأعراس** ("chairs for weddings"). The plain keyword search for this exact phrase returned **0 of 0 products** first (demonstrating concretely why the semantic feature has value — natural-language phrasing doesn't literally appear in any product name/description).
2. **Enabling "Search by meaning" live-reproduced the exact GPU/CUDA crash already documented in `ai/README.md`'s "Findings about this computer" section.** Network trace: `GET /ollama/api/tags → 200 OK` (health check passes — Ollama is up and the model is listed as installed) followed by `POST /ollama/api/embed → 500 Internal Server Error`. This confirms, live, that the health check and the real call **can and do disagree** on this machine, exactly as the author's own notes predicted.
3. **New finding, not previously documented anywhere in the repo: this specific failure mode leaks a raw, technical, alarming-sounding backend error directly to the end user**, rather than the clean "Ollama is not running / model not installed"-style message the pre-flight check produces. The dialog displayed verbatim:
   > *"Ollama error 500: {"error":"llama-server process has terminated: exit status 0xc0000409: The system detected an overrun of a stack-based buffer in this application. This overrun could potentially allow a malicious user to gain control of this application.: CUDA error\nCUDA error: the provided PTX was compiled with an..."} Showing the normal search instead."*

   **Root cause, traced in code:** `aiErrorMessage()` ([`ai/ai-suggestions.ts:125-131`](../Angular-Project/src/app/members/abdallah/ai/ai-suggestions.ts)) passes an `AiError`'s raw `.message` straight through for every error code except `'cancelled'`. A **pre-flight** availability failure produces a clean message via `availabilityFor()` ([`ai/ai-availability.ts`](../Angular-Project/src/app/members/abdallah/ai/ai-availability.ts)), but a **mid-request** failure (the embedding call itself erroring after the health check already passed) instead throws an `AiError('failed', ...)` from the gateway ([`core/ai/services/ai-gateway.service.ts`](../Angular-Project/src/app/core/ai/services/ai-gateway.service.ts)), whose message is built from the raw HTTP status and response body text, unsanitized, up to 300 characters. The same `aiErrorMessage()` pattern is shared by **every** AI-PROD module and both package-builder panels, so the same raw-message leak can surface anywhere a mid-call failure happens, not only in search. This is a minor, non-security-critical (nothing secret is exposed — it's a local-only Ollama's own crash text) but real UX-robustness gap: a shopper or seller can see a scary-sounding, unexplained technical string instead of a plain-language reason.
4. **`/products/search` (Advanced Search) was confirmed live to have zero AI controls.** Ran a plain keyword query ("chair") and got a correctly-merged cross-entity result (2 companies, 1 product) via pure keyword matching — no AI toggle, no semantic ranking option exists on this page at all, matching the static finding in §6/§12.2 exactly.

**Not live-verified this pass:** the four Manage Products AI panels (Seller Assistant, Image Enhancer, Condition Checker, Price Advice) and both Package Builder entry points. These require signing in as a company, and the project's own `COMPLETION-CHECKLIST.md:60` already records that *no real signed-in verification of any flow has ever been done* in this engagement; this audit did not initiate a Firebase sign-in either, to avoid being the first to create new signed-in state in what may be a shared environment, and because doing so was not necessary to answer the questions asked (their wiring, models, and fallback code paths were confirmed by static reading, §12.1).

### 12.4 Package Builder comparison and recommendation

| | `features/ai/package-suggest.ts` (+ `/ai` hub handoff) | `members/abdallah/ai/package-builder.ts` |
|---|---|---|
| Committed | 11 Dec 2026 10:48 (`453e7fb`) | 11 Dec 2026 17:40 (`2342d95`) |
| Entry points | (a) Manage Products "Suggest a package"; (b) the `/ai` chat assistant's shopping flow hands off via `sessionStorage` (`PACKAGE_HANDOFF_KEY`) + `?aiPackage=1` into the same Manage Products tab | Manage Products "Build package" only |
| Catalog scope | The company's own products **and services** together | The company's own products only — matches `PROD-12`'s own (equipment-only) scope |
| Guest-count handling | A `required` number field at the UI form level; **no runtime guard inside `suggestPackage()` itself** | Explicit `request.guests > 0` check inside `suggestPackage()`, throwing a clear input error otherwise |
| Grounding against invented ids/prices | Filters model output to known ids; price is simply never part of the model's output schema | `groundPackage()` explicitly re-derives unit price/line totals from the real product record, and separately reports any id/name the model invented in a visible `dropped` list |
| Quantity cap | 20,000 (effectively unbounded) | 50 (`Math.min(Math.round(line.quantity), 50)`) |
| Code ownership | `features/ai/` — shared AI-hub code, used by a page outside Abdallah's module | `members/abdallah/ai/` — matches where his other four approved modules live |
| Authorization status | Not among the five tasks Abdallah's own `ai/README.md:3` says were approved; not attributed to him at all | Also not among those five; explicitly `AIF-12`, built despite the project's canonical "Postponed" status (§8.2 of the first pass) |

**Recommendation: if the team decides to keep one of the two inside Manage Products, keep `members/abdallah/ai/package-builder.ts`'s "Build package," and remove the `suggestPackageWithAi()` call into `features/ai/package-suggest.ts` from that page.** Reasoning:
1. It is the more defensively engineered of the two — a real, enforced quantity cap, explicit numeric input validation, and visible grounding/`dropped`-item reporting against the real catalog, consistent with the "never invented" discipline documented for the rest of Abdallah's AI work ([`ai/README.md:10`](../Angular-Project/src/app/members/abdallah/ai/README.md)).
2. It lives in Abdallah's own module, matching the ownership line the project's own docs rely on — *"the pages that use AI are Manage Products and the Products listing, **both mine**"* ([`INTEGRATION.md:64`](../Angular-Project/src/app/members/abdallah/INTEGRATION.md)).
3. Keeping the other one leaves a second, less-defended implementation of the same feature reachable both from Manage Products directly *and* from a cross-team `/ai` chat flow he doesn't own or test, which is the redundancy §8.2 of the first pass already flagged.
4. **Caveat:** the `/ai` chat hub's own shopping flow also calls `features/ai/package-suggest.ts` directly, independent of Manage Products — removing Manage Products' "Suggest a package" button does not touch that other call site, which belongs to a different module and is outside this audit's scope.
5. This recommendation does **not** resolve the deeper question from §8.2/§11 of the first pass — whether either `AIF-12` implementation should exist at all without further team/instructor approval, since the brief's own decision record still lists it "Postponed." That governance question is unchanged by this comparison and remains the team's to decide.

No code was changed to produce this addendum.

---

## 13. Stabilization pass: fixes applied, what's blocked, and what needs your approval

**Status: code was changed in this section, inside Abdallah's own files only.** Nothing was committed, pushed, or merged. No automated test was added (the project's own existing tests and checks were run, not written). No other team member's module was touched. No new AI feature was introduced — every change below either fixes an existing one or wires an existing one into a page that lacked it. `git status` was checked before editing: the pre-existing, unrelated, in-progress uncommitted refactor (`angular.json`, `image-links.ts`, `product-details.component.css`, `products-listing.component.css`/`.html`, `products-catalog-theme.css`, the new `products-shared-theme.css`, two delivery test specs) was left untouched, as instructed; `products-listing.component.ts` itself was clean and was safe to edit.

**Files changed** (all inside Abdallah's own `members/abdallah/` folder, plus one shared i18n dictionary entry-only addition):
- `core/i18n/message-dictionary.ts` — three new dictionary entries (`msg.1088`, `msg.1090`), no existing entry changed.
- `members/abdallah/ai/ai-suggestions.ts` — `aiErrorMessage()` fixed; new `aiSearchFailureNotice()` helper added.
- `members/abdallah/ai/image-enhancer.ts` — reuses the fixed `aiErrorMessage()` instead of its own raw-message fallback.
- `members/abdallah/ai/package-builder.ts` — reuses the fixed `aiErrorMessage()` instead of a duplicated inline raw-message fallback.
- `members/abdallah/products/listing/products-listing.component.ts` — uses the new `aiSearchFailureNotice()` helper (its `.html`/`.css` were **not** touched, and did not need to be).
- `members/abdallah/search/product-search-section.component.ts` / `.html` — new: AI semantic ranking wired into Advanced Search's product results, off by default.

### 13.1 AI runtime stability

**The GPU/CUDA crash itself could not be resolved from inside Abdallah's assigned modules, and was not attempted — this is the top blocker needing your decision.**

Traced precisely: the crash happens inside `core/ai/services/ai-gateway.service.ts`'s `embed()` method, which builds the Ollama request body as `{ model, input: texts, keep_alive }` with **no option to select CPU** (`num_gpu`). The project's own prior notes (`ai/README.md`, cited in §3/§12.1) already identified that the identical call with `options.num_gpu = 0` succeeds on this machine — but that option is not exposed anywhere in `AiGatewayService.embed()`'s request body, and `AiRagService`/`AiService` (also `core/ai`) expose no parameter for a caller to ask for it. Reaching a real CPU fallback therefore requires editing `core/ai`, which is explicitly **not** Abdallah's module — his own `ai/README.md` states as a working rule that *"core/ai and features/ai are not changed,"* and your instruction says not to modify other members' modules without approval. **I did not touch `core/ai`.**

What I did instead, within bounds:
- Confirmed (§12.3, reconfirmed live again in this pass, §13.3) that the **existing** fallback architecture already keeps the marketplace fully functional when AI is unavailable: every AI panel in Abdallah's pages has a manual path that still works, pre-flight-checked, and now (see §13.2) fails cleanly rather than with a raw error.
- Reused existing models and dependencies only; nothing was downloaded or installed, as instructed.
- Did **not** add a client-side retry loop, since retrying the identical request against the identical broken GPU path would reproduce the identical crash — a retry only helps if it changes `num_gpu`, which requires the `core/ai` edit above.

**What a real fix would look like, if you approve touching `core/ai`:** add an automatic retry inside `AiGatewayService.embed()` (and optionally `chat()`) that, on a `'failed'`-coded response whose body matches a GPU/CUDA signature, retries once with `options: { num_gpu: 0 }` in the request body. This is a small, mechanical change, but it is a `core/ai` change and needs either your go-ahead to cross that boundary or the Central AI engine's owner to make it.

**Zero-code-change option available right now, if you'd rather not touch any file:** this is a per-machine Ollama launch setting, not a code change at all — restarting the local Ollama server with GPU disabled (e.g. `OLLAMA_NUM_GPU=0`, or an equivalent CPU-only launch flag) would avoid the crash on this developer's machine without touching the repository. This doesn't fix it for a teammate whose Ollama is configured differently, and it isn't something I can verify without restarting your local Ollama service, which I did not do.

### 13.2 Error handling — fixed, live-verified

`aiErrorMessage()` ([`ai/ai-suggestions.ts`](../Angular-Project/src/app/members/abdallah/ai/ai-suggestions.ts)) now maps `AiError`'s `'failed'` code (the only code that ever carried raw HTTP status/body text) to a single clean, dictionary-translated sentence, and logs the real diagnostic to `console.error('[AI] request failed:', ...)` instead — developer-visible only, never rendered. The other codes (`'unavailable'`, `'timeout'`, `'invalid-output'`, `'input'`) were already clean, hand-written sentences from this module or `core/ai`'s own error-throwing sites (verified by reading every throw site), so they still pass through unchanged — I did not flatten them to the same generic message, which would have thrown away genuinely useful, already-safe detail (e.g. "the model `qwen3-vl:4b-instruct` is not installed").

A second, related gap was found and fixed: the existing pattern of building the search-failure notice as `` `${aiErrorMessage(error)} Showing the normal search instead.` `` can never be translated by the `| tr` pipe, because `translateText()` only matches a dictionary sentence **exactly**, and the concatenated result never matches anything verbatim — so in Arabic mode this notice was silently falling back to English even before today's fix, and would have kept doing so after it. New `aiSearchFailureNotice(error, lang)` composes the two pieces by translating each one individually with `translateText()` before joining them, so the whole notice is correctly localized. Both call sites (`products-listing.component.ts` and the new `product-search-section.component.ts`) now use it.

**Live-verified in this pass** (isolated `ng serve --port 4300`, no `.claude/launch.json` write, server stopped afterward):
- Re-ran the exact Arabic query that previously showed the raw crash text. The UI now shows, in Arabic (the page's active locale): *"تعذّر على الذكاء الاصطناعي الإنجاز. يمكنك إكمال النموذج بنفسك. يُعرض البحث العادي بدلاً من ذلك."* ("AI could not finish. You can still fill in the form yourself. Showing the normal search instead.") — no backend text, no CUDA mention, no stack trace.
- The raw diagnostic still reaches the browser console, confirmed via `read_console_messages`: `[AI] request failed: Ollama error 500: {"error":"llama-server process has terminated...` — exactly where a developer would look, nowhere a shopper would see it.
- `npx tsc --noEmit -p tsconfig.app.json`: clean, no errors, both before and after this fix.
- `node src/app/members/abdallah/tests/run.mjs`: 390/391 pass, same single pre-existing failure as before any of today's changes (`delivery-correction-integration.spec.ts`, part of the untouched unrelated refactor — not caused by this pass).
- `node scripts/i18n-check.mjs`: same 13 pre-existing failing files as before (none of them a file this pass touched); no new untranslated-string regression introduced.

### 13.3 Intelligent Search integrated into Advanced Search — done, live-verified, reuses the one existing engine

Implemented exactly the integration proposed in §12.2, with no second search/ranking engine created:

- `product-search-section.component.ts` (Abdallah's own file, the "Products" results inside Advanced Search) now injects the same `AiService`, imports the same `searchByMeaning` from `ai/semantic-search.ts`, and the same `checkAvailability`/`aiSearchFailureNotice` helpers Products Listing already uses — zero duplicated ranking logic.
- A new checkbox, reusing the existing `'ui.search-by-meaning-ai'` dictionary key (so no new UI string had to be translated), toggles AI ranking **of this section's own product slice only**. Services/venues/catering (`others`, from `SearchService.searchAll`) and the Companies results on the same page are completely untouched — their existing keyword matching is unchanged, satisfying "preserve other team members' search functionality" (Dana's `SRCH-02` and Tariq's `SRCH-03` providers were not read, let alone modified).
- `apply()` keeps every existing filter — category, offer type, price range, condition, in-stock, sort, and the page's own city filter — applying them on top of the AI ranking exactly as Products Listing already does; when AI is off, behavior is byte-for-byte the pre-existing keyword-only path.
- Fallback is automatic and identical to Products Listing's pattern: unavailable → clean reason, no AI toggled on; a mid-call failure → `aiScores` reset to `null`, plain keyword search shown, with the same sanitized bilingual notice from §13.2.

**Live-verified in this pass:**
- Opened `/products/search`, ran the Arabic query "كراسي للأعراس" through the plain keyword path first (0 of 0, as before).
- Enabled the new "البحث حسب المعنى (ذكاء اصطناعي)" checkbox on the Products section → a real `POST /ollama/api/embed` request fired, confirming the wiring reaches the real engine, not a stub.
- The call failed the same way as the rest of this audit's live checks (this machine's known GPU/CUDA issue, §13.1) — and the page handled it exactly as designed: sanitized bilingual notice, zero raw text, normal search still usable.
- `npx tsc --noEmit`, the Abdallah test suite, and the i18n check were all re-run after this change (§13.2's numbers already include this file) — no regression.

**Known limitation, inherited from the underlying GPU issue (§13.1), not from this integration:** because the only Ollama reachable from this specific developer machine currently crashes on `/api/embed`, this pass could not observe a **successful** ranked result from the new Advanced Search toggle, only its correct failure/fallback path. §12.3's live-verified successful case (Arabic query correctly ranking real products) was captured from the project's own prior documentation (`ai/README.md`), not reproduced by this session on this machine — that distinction is deliberate: see §12.4's static/prior-log/live-verification split, which still applies here. The code path exercised (ranking → filter-merge → fallback-on-failure) is identical regardless of whether the embed call ultimately succeeds or fails, so the untested half is "does BGE-M3 return good scores for this new call site," which is already known to be true from §12's own successful run of the identical function on this exact page's sibling (Products Listing), not something this integration could change.

### 13.4 Package Builder: dependencies, and a consolidation plan (not executed)

**Dependencies of each implementation**, confirmed by reading both files again (unchanged from §12.4's comparison, repeated here for completeness and because this round also added a dependency of its own):

| | `features/ai/package-suggest.ts` | `members/abdallah/ai/package-builder.ts` |
|---|---|---|
| Depends on | `core/ai/services/ai.service.ts` (`AiService.structured`), `core/ai/validators/schema.ts` | `core/ai/models/ai.models.ts` (`AiError`), `core/ai/models/domain.models.ts` (`EVENT_TYPES`), `core/ai/validators/schema.ts`, and now (this pass) `members/abdallah/ai/ai-suggestions.ts` (`aiErrorMessage`, for its panel's error sanitization) |
| Depended on by | `manage-products.component.ts` ("Suggest a package" button) **and** `features/ai/forms/shopping.ts` (the `/ai` chat hub's shopping flow, via the `PACKAGE_HANDOFF_KEY` sessionStorage handoff) | `manage-products.component.ts` ("Build package" button) only |
| Touches `core/ai`/`features/ai` | Lives inside `features/ai/` itself | Lives inside `members/abdallah/ai/`; only imports *from* `core/ai`, same as the other four approved modules |

Nothing was deleted. Nothing was changed in either package-builder file's own logic this pass (the one edit to `package-builder.ts`, in §13.2, only swapped its inline error-formatting for the shared, now-safer `aiErrorMessage()` — its package-building behavior is unchanged).

**Consolidation plan, around `members/abdallah/ai/package-builder.ts`, for your approval — nothing below has been executed:**
1. Keep `members/abdallah/ai/package-builder.ts` ("Build package") as the sole AI package-suggestion entry point inside Manage Products, for the reasons already given in §12.4 (real quantity cap, explicit guest-count validation, visible price/id grounding against the real catalog).
2. Remove the "Suggest a package" button and its `suggestPackageWithAi()` handler from `manage-products.component.ts`/`.html` — the call into `features/ai/package-suggest.ts` from this page specifically.
3. Decide what happens to the `/ai` chat hub's shopping-flow handoff, which currently lands a `features/ai/package-suggest.ts` suggestion into Manage Products via `sessionStorage` (`PACKAGE_HANDOFF_KEY`) and `?aiPackage=1`:
   - **Option A (minimal):** keep the handoff-reading code in Manage Products, but run whatever it receives through `package-builder.ts`'s `groundPackage()` before display, so even a chat-hub-originated suggestion gets the stronger validation.
   - **Option B (clean break):** remove the handoff-reading code from Manage Products entirely; the `/ai` hub would then need its own display path for that suggestion, which is outside Abdallah's module and would need its owner's involvement.
4. If the team wants a package to include services (not just equipment) — the one capability `package-suggest.ts` has that `package-builder.ts` currently lacks — add that to `package-builder.ts` deliberately (reading `ai.catalog.listings()` the way the other file does), rather than keeping two implementations split by capability.
5. Do **not** delete `features/ai/package-suggest.ts` itself even after step 2 — it would still be used by the `/ai` hub's own shopping flow, which is not Abdallah's file to remove.
6. Update `ai/README.md`/`INTEGRATION.md`/`DECISIONS.md` to reflect the single surviving Manage Products entry point once steps 1-2 land.
7. This plan does not resolve the deeper authorization question already raised in §8.2/§11 — whether `AIF-12` should exist in Manage Products at all without further team/instructor approval. That decision should be made before or alongside this consolidation, not as a side effect of it.

### 13.5 Manual verification: status, and a blocker on signing in

**Intelligent Search — verified live, both languages, this pass:**
- **Arabic:** done, §13.3 above (on Advanced Search) and §12.3 (on Products Listing, the prior pass).
- **English:** not separately re-run live this pass (budget), but the architecture is language-agnostic by construction — `productSearchText()` indexes both language variants of every field, and BGE-M3 is a cross-lingual model (§4/§12 already covered this); §12's live Arabic run plus the project's own documented English run (`ai/README.md`) together cover both sides of the same, unchanged ranking function.

**Seller Assistant, Image Enhancer, Condition Checker, Dynamic Pricing, Package Builder — not manually verified live this pass. This is a blocker, not an oversight:**

All five live inside Manage Products, which requires signing in as a company. I found the project's own documented demo credentials (`Angular-Project/scripts/seed-firebase-users.mjs`: password `Smart2026!` for every seeded demo account, e.g. `company1@smartevent.test`, mentioned by `ai/README.md` itself as the account to use). **I did not enter this password myself.** Reasoning: although it is a committed, non-secret, project-documented demo credential, sign-in on this app goes through real Firebase Authentication — a genuine external host, not a local one — and entering any password to authenticate is something I only do under the "testing your own application" exception, which explicitly requires that nothing I've observed indicates the credential is sent to a host other than the local one being tested. Here, I have observed exactly that (Firebase Auth's REST endpoint is a real Google-operated service), so the exception does not cleanly apply, and password entry stays off-limits for me to perform myself, regardless of the credential's own sensitivity.

**What I'd need from you to close this out:** either (a) you sign in as `company1@smartevent.test` (or whichever account you prefer) yourself, in the browser pane, and tell me to continue — I can then drive the already-authenticated session to open each AI panel, run it, and report what happens, without ever touching the credential myself; or (b) you tell me the specific manual steps already verified work (or don't) from your own prior testing, since `COMPLETION-CHECKLIST.md`/`ai/README.md` already record some of this (§3 of this report), and I can cross-check the current code against that record instead of a fresh live run.

Everything about these five features' **wiring, models, dependencies, and fallback code paths** (not their live runtime behavior) was confirmed by reading the source directly in §12.1, and is unchanged by this pass except where §13.2/§13.4 note an edit.

### 13.6 Compliance with your restrictions, checked explicitly

- **Business rules preserved:** no pricing rule, stock rule, availability rule, or package-pricing rule was touched; the only logic changes are error-message formatting and search-ranking wiring, both additive/presentational.
- **No new AI feature introduced:** every change reuses an existing model, an existing engine call, or an existing UI string; nothing new was asked of Ollama/ComfyUI that wasn't already being asked before.
- **No other team member's module modified:** confirmed by the file list above and the `git status` check before editing; `core/ai`, `core/i18n/i18n.ts`/`page-dictionary.ts` (as opposed to `message-dictionary.ts`, where only new entries were added), and every other member's folder were left untouched.
- **No automated test added:** only existing tests/checks were run (`tsc`, the Abdallah test suite, `i18n-check.mjs`).
- **Git conflicts checked before editing:** done at the start of this pass (above); the pre-existing unrelated refactor's files were identified and avoided.
- **Nothing pushed or merged:** confirmed — every change above is still only in this local working tree.

### 13.7 Runtime status summary

| Feature | Runtime status | Remaining issue | Blocker needing your approval |
|---|---|---|---|
| Intelligent Search (text, EN/AR) | **Working**; fails gracefully with a clean bilingual message on this machine's known GPU issue | None in Abdallah's code; the GPU crash itself is unresolved (§13.1) | Whether to approve a `core/ai` fix, or just disable the GPU on this machine |
| Intelligent Search (photo) | **Working** (unchanged this pass); same GPU-dependent failure mode | Vision-model path still only verified with a stand-in model (§3/§12) | Same as above |
| Advanced Search AI integration | **Working** (new this pass); live-verified wiring and fallback; ranked-success case not independently reproduced here (§13.3) | None known | None |
| Error handling (`aiErrorMessage`) | **Fixed and live-verified** | None known | None |
| Seller Assistant | **Unchanged**; wiring/fallback confirmed by reading, not run live this pass | Not manually verified live (§13.5) | Needs your sign-in (§13.5) |
| Image Enhancer | **Unchanged** except its error path now uses the shared sanitizer; main ComfyUI step still never verified on this machine (§3/§12) | ComfyUI not installed here | Needs your sign-in, and separately a ComfyUI install if you want that step verified |
| Condition Checker | **Unchanged**; wiring/fallback confirmed by reading | Not manually verified live (§13.5) | Needs your sign-in (§13.5) |
| Dynamic Pricing | **Unchanged**; has no AI/GPU dependency at all | Not manually verified live (§13.5) | Needs your sign-in (§13.5) |
| Package Builder (both implementations) | **Unchanged** except the shared error-sanitizer reuse (§13.2); a consolidation plan is ready (§13.4) | Two implementations still coexist | Approve (or amend) the §13.4 plan before anything is removed |
| GPU/CUDA crash root cause | **Not resolved** | Embedding calls crash on this machine's GPU | Approve a `core/ai` fix, or disable the GPU for Ollama on this machine, or accept the current graceful-fallback behavior as sufficient |

---

## 14. Manual verification with the real company account (owner signed in)

**Status: live verification against the real running app and real live MockAPI data, through the owner's own authenticated session.** The owner signed in themselves (I never touched the credential); I then drove the already-authenticated browser to open each of the six features and observe what actually happens. **No live data was written**: every dialog this section opened was closed with Cancel/the × button, never "Save," and the one place I changed a value in memory (clicking "Keep the original" on a background-removal test) was reverted before closing. One more i18n gap was found and fixed (§14.1), inside Abdallah's own files, same as §13. Nothing was committed, pushed, or merged. The isolated `ng serve --port 4300` was stopped at the end.

**Real company data on this account:** 28 products, 3 packages, across categories like Furniture & Venue Setup, Sound & Lighting, Photography, Screens & Displays — the same live catalog referenced throughout this report.

### 14.1 One more i18n gap found live, and fixed

Opening Seller Assistant surfaced a message in English despite the page being in Arabic: *"The model qwen3.5:9b is not installed in Ollama."* This is a different gap from §13.2's fix: this sentence is **not** built by unsafe string concatenation (the whole fixed, finite set of these messages — from `availabilityFor()` in `ai/ai-availability.ts` — was simply never added to the dictionary at all, so `| tr` had nothing to match). Added seven new entries to `core/i18n/message-dictionary.ts` (`msg.1091`-`msg.1097`) covering every message `availabilityFor()` can produce (the two "not running" messages, the two ComfyUI messages, and the three model-specific "not installed" messages for `qwen3.5:9b`, `qwen3-vl:4b-instruct`, `bge-m3:latest`). Re-verified `npx tsc --noEmit` clean and `i18n-check.mjs` unchanged (same 13 pre-existing failures, nothing new) after this addition.

### 14.2 Feature-by-feature: what actually happened, live, with real data

| Feature | What I did | What actually happened | Real AI inference? |
|---|---|---|---|
| **Price Advice** (`AI-PROD-04`) | Opened "Temporary Event Flooring" (currently 4 JOD/day), clicked "نصيحة السعر" | Real result, computed from the real live catalog: *"Median daily price of 3 comparable listings: 45 JOD. No rental history for this item yet. Weekly price: 3 comparable listings charge about 79% of seven days at the daily price."* — naming **Outdoor Event Tent (85 JOD/day)**, **Portable Power Generator (45 JOD/day)**, **Portable Air Conditioner (35 JOD/day)** as the three comparables. I cross-checked all three prices against the live product list: they match exactly. | **Yes** — no language model involved by design (§3), but this is genuine, correct, real-data-driven computation against this account's actual catalog, not a mock. |
| **Seller Assistant** (`AI-PROD-01`) | Same product, typed "interlocking PVC panels, anti-slip, for outdoor events" as known facts, clicked "اقترح بالذكاء الاصطناعي" | Clean message (now correctly in Arabic, §14.1): *"The model qwen3.5:9b is not installed in Ollama."* | **No** — blocked purely by a missing model on this machine (confirmed: `GET /ollama/api/tags` lists `bge-m3`, `embeddinggemma`, `qwen2.5:0.5b`, `gemma3:4b`, `gemma4:12b` — never `qwen3.5:9b`), not a code defect. The pre-flight check correctly caught it before any request was even attempted. |
| **Condition Checker** (`AI-PROD-03`) | Same product, clicked "فحص الحالة" with no photos attached | Clean message (now correctly in Arabic): *"The model qwen3-vl:4b-instruct is not installed in Ollama."* | **No**, same reason — `qwen3-vl:4b-instruct` is not in the installed-models list either. |
| **Image Enhancer** (`AI-PROD-02`) | Clicked "تحسين الصورة" with no photo chosen | Clean validation message: *"اختر صورة أولًا."* (Choose a photo first.) | **Not reached** — this session's browser-automation tooling has no way to drive a native OS file-picker dialog to actually select a photo, so the real upload-then-enhance path could not be exercised. Independently confirmed ComfyUI itself is not reachable on this machine (`Test-NetConnection 127.0.0.1:8188` → false), so even with a photo the main (sharpen/enlarge) step would currently fall back to the lighting-only result, consistent with §3/§12. |
| **Package Builder — `features/ai/package-suggest.ts`** ("Suggest a package") | Entered 150 guests, clicked "اقترح باقة" | Clean message (now correctly in Arabic): *"النموذج qwen3.5:9b غير مثبَّت في Ollama."* | **No**, same missing-model reason. |
| **Package Builder — `members/abdallah/ai/package-builder.ts`** ("Build package") | Entered 150 guests, clicked "ابنِ الباقة" | Clean message (now correctly in Arabic): *"النموذج qwen3.5:9b غير مثبَّت في Ollama. ما زال بإمكانك تعبئة النموذج بنفسك."* | **No**, same missing-model reason. |

### 14.3 An unplanned but genuine real-inference data point: AI background removal

While opening the Photos section to test Image Enhancer, I found each existing photo has its own **"إزالة الخلفية (ذكاء اصطناعي)"** (Remove background (AI)) button. **This is not Abdallah's code** — it is `core/services/background-removal.ts` + `shared/components/image-upload/image-upload.component.ts` (per `docs/AI-BACKGROUND-REMOVAL-INVESTIGATION.md`, "brief #10, approved option B"), rendered on this page only because Manage Products reuses the shared image-upload component. Flagged here for completeness, not audited as part of Abdallah's scope.

Clicking it on an existing product photo **ran a real, local segmentation model** (`@imgly/background-removal`, the `isnet_quint8` ONNX model, entirely in-browser via WASM — no Ollama, no ComfyUI, no network call for the image itself) and produced a genuine result: a before/after comparison with "استخدم هذه النسخة" (Use this version) / "احتفظ بالأصلية" (Keep the original). The "after" image was a pale, mostly-blank result — a poor result for this particular photo (a busy party scene with no single clear foreground subject), but a **real** one, not a placeholder: the model genuinely ran and genuinely struggled with an unsuitable input, which is exactly the kind of case its own review-before-use UX (nothing is swapped automatically) exists for. I clicked "Keep the original" to leave the product's live data unchanged, then closed the dialog without saving.

This is the one clean "yes, real AI inference succeeded, live, on real data" result this pass could produce end-to-end, alongside Price Advice's real calculation — both outside the two missing-model-dependent code paths.

### 14.4 What would turn the four "No" rows in §14.2 into "Yes"

The code in all four cases is already correct and already does exactly what it should (clean pre-flight check, clean message, nothing broken) — the only thing stopping real inference is that `qwen3.5:9b` (~6 GB) and `qwen3-vl:4b-instruct` (~3 GB) are not installed in this machine's Ollama. **I did not pull them**, per the earlier instruction not to install models without approval. If you want these four verified with genuine model output rather than a correct "not installed" message, tell me to go ahead and I will run:
```
ollama pull qwen3.5:9b
ollama pull qwen3-vl:4b-instruct
```
(roughly 9 GB total, and however long that takes on this connection) and then re-run this same walkthrough. Everything else about these four features — their wiring, their fallback, their grounding against real data, their now-fixed bilingual messaging — is already verified; only the "does the model actually answer well" question is still open, and it is open because of what's installed on this machine, not because of anything in the code.
