# Folio — Offline Book-Card Reader (PWA with Kokoro-82M Neural Voice)

A zero-build-step, installable Progressive Web App (Windows, Mac, Android) that turns EPUB, Markdown, and text excerpts into bite-sized reading cards with spaced repetition and **Kokoro-82M (`kokoro-js`) offline neural voices**.

## Files Included
- `index.html` — Full Folio reader app (4-tab responsive UI, EPUB/TXT/MD chunking, SRS, Stashes, Reading Ruler, 4 eye-comfort themes)
- `kokoro-worker.js` — Dedicated Web Worker running `kokoro-js@1.2.1` (`onnx-community/Kokoro-82M-v1.0-ONNX`) off the main thread with automatic WebGPU adapter detection (`fp32`) and WASM (`q8`, ~90 MB) fallback
- `sw.js` — Service Worker caching the app shell for offline launch
- `manifest.json` & `icon.svg` — Installable PWA metadata for Windows, Mac, and Android

## Deploy Free to GitHub Pages (3 Minutes)
1. Create a new public GitHub repository (e.g., `folio-reader`).
2. Upload all files from this folder directly to the repository root (or push via Git):
   ```bash
   git init
   git add .
   git commit -m "Initial Folio PWA with Kokoro-82M"
   git branch -M main
   git remote add origin https://github.com/<your-username>/folio-reader.git
   git push -u origin main
   ```
3. In GitHub, open **Settings → Pages → Source**, choose **Deploy from a branch**, pick `main` / `/ (root)`, and click **Save**.
4. Open `https://<your-username>.github.io/folio-reader/` once while online:
   - **Android (Chrome):** Tap the menu → **Install app / Add to Home screen**.
   - **Mac (Safari/Chrome) & Windows (Edge/Chrome):** Click the **Install Folio** icon in the address bar.
   - Inside **Settings & Stats → Speech Engine → Neural (Kokoro-82M)**, click **Download Voice Model** once (~90 MB). After that, Folio and its human-like neural narrator run **100% offline** with zero API fees!

## Included Neural Voices
- `af_heart` — US Female · Warm (recommended default)
- `af_bella` — US Female · Expressive
- `af_nicole` — US Female · Soft
- `am_michael` — US Male · Calm
- `am_adam` — US Male · Deep
- `bf_emma` — UK Female · Crisp
- `bm_george` — UK Male · Classic

## Local Testing Note
Web Workers and Service Workers require `https://` or `http://localhost` (not `file://`). To test locally before pushing to GitHub Pages:
```bash
python3 -m http.server 8000
```
Then open `http://localhost:8000`.
