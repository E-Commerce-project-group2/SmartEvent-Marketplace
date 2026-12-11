# AI Background Removal — Investigation & Options

**Status: investigation only. No dependency installed, no model downloaded, no Ollama activated, no code changed, nothing pushed.** Per the explicit instruction: *"If a specialized model or library is required, report the available options before implementation."* This document is that report.

## 1. The brief's exact wording

Brief feature #10 (AI Product Image Enhancer) says the feature "helps companies improve equipment photos by **removing distracting backgrounds**, enhancing clarity and lighting, and preparing clean commercial-ready images… **depending on the capabilities of the AI service used**." The closing clause is a feasibility acknowledgment, not a statement that background removal is optional — already established in the Products/Categories/Inventory compliance audit (Part 5.4/7.3).

## 2. Confirmed: a vision-language model cannot do this, by construction

This was checked directly against this project's own `AiService`, not assumed:

- `AiVisionService`/`AiService.vision<T>(task, images, schema)` — its signature returns `Promise<T>`, a **typed JSON object** (confirmed in `core/ai/services/ai.service.ts`). A vision-language model (qwen3-vl, Gemma-class models) is built as an **image encoder feeding a text decoder** — it turns pixels into a description or a structured answer. It has no pixel decoder, no output image channel at all. Asking it to "remove the background" can only ever produce more *text* (perhaps a description of where the background is), never an edited photo. This isn't a configuration limit — it's what this class of model is.
- The only model in this project capable of **producing** an image is the separate image-generation pathway (`AiImageGenerationService` → ComfyUI, SDXL checkpoint, `AI_CONFIG.checkpoint`). That is a **diffusion** model: given a prompt (and optionally a starting image), it synthesizes new pixels. Used naively on a product photo, it would **repaint** the whole image, not cleanly cut out a background — exactly what the existing Image Enhancer's own design comment already refuses to do: *"No model paints anything… the product itself is not changed, so any damage stays visible."* Reusing the generation pathway for this would break that already-stated, deliberate safety principle, not extend it.

**Conclusion: neither existing model pathway (vision or generation) can perform real background removal.** This is architectural, not a matter of which specific model file is installed.

## 3. Confirmed: no segmentation/matting capability exists anywhere in the shared config today

Checked `core/ai/config/ai.config.ts` directly (not re-stated from memory): `AI_CONFIG.models` lists exactly three models — `agent` (chat/text), `vision` (image → text), `embedding` (text → vector) — and `AI_CONFIG.checkpoint` is the single SDXL base checkpoint used for image generation. Nothing in this file, or anywhere in the shared AI gateway, is a segmentation or matting model (the specific kind of model that outputs a per-pixel foreground/background mask — the only kind of model that actually does "remove the background"). This matches the earlier compliance audit's finding, re-confirmed here directly in code rather than assumed from memory.

## 4. What real background removal actually needs

A segmentation/matting model — architecturally distinct from everything above. Current, real options, with up-to-date figures (checked today, not from training-data memory):

### Option A — A new ComfyUI node + model (server-side, local)
Several actively maintained ComfyUI extensions exist for this (e.g. `ComfyUI-RMBG`, `comfyui-rmbg`, rembg-based node packs) — they wrap a dedicated segmentation model (U-2-Net ~26 MB is the smallest commonly used; BiRefNet and RMBG-2.0 are larger and higher-quality) and output a clean cut-out plus an alpha mask.
- **Needs:** ComfyUI itself installed (confirmed **not installed** on this machine, per `ai/README.md`'s own findings — there is nothing to add a node to yet), a new custom-node pack installed into it, a model file downloaded, **and** a new workflow entry added to the shared `core/ai` gateway configuration.
- That last part is explicitly **shared infrastructure** this module has an established rule never to touch on its own (`ai/README.md`: *"core/ai and features/ai are not changed"*) — the earlier compliance audit flagged this exact gap as needing sign-off from whoever owns the shared ComfyUI/gateway config, independent of today's go-ahead for this module's own files.
- **Verdict:** the most capable option technically, but the heaviest: a new local install, a new model, and a change to infrastructure outside this module's own boundary.

### Option B — A browser-side (client-only) model, as a new npm dependency
`@imgly/background-removal` ([npm](https://npmjs.com/package/@imgly/background-removal)) is the most mature, actively-cited option: it runs **entirely in the browser** via ONNX Runtime Web (WASM/WebGPU) — no server, no Ollama, no ComfyUI, no call to `core/ai` at all. By default it fetches its model/WASM files from IMG.LY's CDN on first use; those files can be self-hosted as static assets instead, so nothing calls a third party at runtime if that's set up. Typical model size is tens of MB, fetched once and cached by the browser.
- Smaller, less-proven alternatives exist (`@bunnio/rembg-web`, `modern-rembg`) but have far smaller install bases — I'm not recommending an unproven package for a seller-facing feature.
- **Needs:** one new npm dependency (plus its `onnxruntime-web` peer) and a one-time model download (either from IMG.LY's CDN at runtime, or self-hosted as a static asset you'd download once).
- **This is the only option that touches no shared infrastructure at all** — it would live entirely inside this module's own `ImageUploadComponent`/`image-compression.ts` area, the same place the existing base64 upload work already lives.

### Option C — A classical (non-AI) heuristic, zero new dependencies
A corner-flood-fill / chroma-key approach, written in plain Canvas/JS, assuming a roughly uniform, light background. No new dependency, no model, no download.
- **I am not recommending this as the feature.** It would misrepresent the result as "AI background removal" when it is a crude heuristic that fails on any photo with a gradient, shadow, textured or busy background — common in real product photos (several already in this catalog: concrete floors, dark textured surfaces). Per the explicit instruction *"do not fake background removal,"* I'm naming this option only for completeness, not proposing it.

## 5. Recommendation

**Option B** (`@imgly/background-removal`, client-side). It is the only option that:
- Needs no change to shared `core/ai`/ComfyUI infrastructure or any other team member's area — fully self-contained in this module.
- Needs no Ollama activation and no local service install — it runs in the shopper's/seller's own browser.
- Is a genuinely real, maintained segmentation library, not a hack.
- Fits naturally into the pipeline already built for base64 uploads: the removal step would run **before** compression, on the original chosen file, producing a plain image (with transparency) that then flows through the exact same `image-compression.ts`/size-budget logic already in place.

Option A is technically capable too, but needs an install this machine doesn't have yet (ComfyUI) and a change to infrastructure this module has an established rule not to touch unilaterally.

## 6. The proposed UI/UX, if Option B is approved (not built yet)

Inside the existing `ImageUploadComponent` (`shared/components/image-upload/`), per photo, after it's chosen and before the existing compression step:
1. A **"Remove background (AI)"** button appears next to that photo's preview (optional — nothing forces its use).
2. Clicking it runs the client-side model on the **original** chosen file (not yet compressed), then shows **both** the original and the processed (background removed) preview side by side.
3. Two actions: **Use this version** (the processed image replaces the working copy and continues into the existing compression/size-check pipeline, same as any chosen photo) or **Discard** (keeps the original, untouched). Until one of these is chosen, the original stays exactly as it was — nothing is overwritten automatically.
4. If the model fails to load or errors, the panel says so plainly (same "AI could not finish, you can still use the original photo" pattern every other AI panel in this module already uses) and the upload flow continues normally with the original.
5. English/Arabic labels and RTL layout via the same dictionary-driven pattern as the rest of the component; no new CSS beyond what the component already has, reusing its existing preview/thumbnail styling.

## 7. What was not done

No `npm install`. No model file downloaded. No Ollama model pulled or activated. No code written for the feature itself (the UI/flow above is a plan, not an implementation). No shared `core/ai` file touched. No other team member's file touched.

**Waiting for your decision:** approve Option B (and I'll add the one dependency and build the flow above), ask me to look further into Option A despite the shared-infrastructure dependency, or hold entirely.
