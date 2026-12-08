# AI engine

Local only: Ollama and ComfyUI on this machine, reached through the Angular dev proxy. Pages are under `/ai` and need a signed-in user.

## Start
1. Ollama with `qwen3.5:9b` (assistant and structured answers), `qwen3-vl:4b-instruct` (images), `bge-m3:latest` (search).
2. ComfyUI (portable install, has `sd_xl_base_1.0.safetensors`), from `Desktop\EventAI\ComfyUI_windows_portable`:
   `.\python_embeded\python.exe -s ComfyUI\main.py --windows-standalone-build --listen 127.0.0.1 --port 8188 --disable-auto-launch`
3. From `Angular-Project`: `npm start`. Restart it after any change to `proxy.conf.json`.

After editing `public/ai/knowledge/*.md`: `node scripts/build-embeddings.mjs`.

## Tests
- `node src/app/core/ai/tests/run.mjs`: maths, validation, security, tool and agent rules. No servers needed.
- `node src/app/core/ai/tests/run.mjs live`: also runs every feature on the real models with a test-only catalog. Outputs go to `node_modules/.cache/ai-test-output`.

The live run replaces the browser canvas and the signed-in user, so it does not test the pages or the video frame extraction.

## Layout
`config` (models, feature list), `services` (pages use `ai.service.ts` only), `tools`, `prompts`, `validators`, `utils` (all prices, dates and geometry are calculated here, not by the model). Forms: `features/ai/forms`.

## Needs data the External API does not have yet
MockAPI has only `users` and `companies`. Until `products`, `services`, `rentals` and `orders` exist, features 04, 07, 08, 12 and 19 stop with an explanation, and the others give advice without real listings or order status.

## Not available
- The assistant cannot add to cart, book, create events or request quotes; it says so.
- PDF files (paste the text or upload page photos).
- Background removal and ControlNet (no model installed).
- A deployed site: browsers there cannot reach local Ollama/ComfyUI without a server in between.
- Role checks run in the browser only.
