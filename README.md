# BoliSetu - The Incredible Indic Salesman

> **Scaler × Wispr Flow ("India Runs on Voice") — Small Business Track Prototype**
>
> Real-time voice-first B2B & agricultural mandi trade bridge across **11 full-duplex languages**: **Gujarati (`GUJ`)**, **Hindi (`HIN`)**, **Marathi (`MAR`)**, **Tamil (`TAM`)**, **Telugu (`TEL`)**, **Kannada (`KAN`)**, **Malayalam (`MAL`)**, **Bengali (`BEN`)**, **Punjabi (`PAN`)**, **Odia (`ODI`)**, and **Indian English (`ENG`)**.

---

## Key Capabilities

1. **Zero-Secret & Zero-`.env` Startup**: Boots cleanly via `docker compose up --build` on port `3000` with **no `.env` file and no API keys required**. Runs full Interactive Demo Mode + Web Audio noise visualization out of the box, plus an in-UI Settings dialog for session-only `SARVAM_API_KEY` entry.
2. **Real-Time Duplex Split-Screen Call UI**:
   - **2-Device / 2-Tab Room Mode**: Seller & Buyer connect via a 4-digit Room Code over WebSockets (`/ws/room/{room_id}`).
   - **Single-Device Split Simulator**: Toggle Seller/Buyer on one screen for solo evaluation.
3. **Client-Side Mandi Noise Suppression (Web Audio API)**:
   - `250 Hz` high-pass + `3400 Hz` low-pass `BiquadFilterNode` bandpass chain strips diesel tractor/engine rumble and metallic factory screech, encoding **16 kHz mono WAV** with live Raw vs. Filtered SNR meters and Auto-VAD / Push-to-Talk.
4. **Strict `< 75%` Confidence Hallucination Guard**:
   - Combines audio SNR/RMS quality, STT confidence, and semantic coherence. Whenever confidence falls below `0.75`, translation & TTS halt immediately—playing a synthesized warning chime, flashing a `?` badge, and prompting the speaker in their own language rather than sending hallucinated rates or quantities.
5. **Code-Mix Preservation & Live Deal Terms Bar**:
   - Preserves Indian trade loanwords (`rate`, `quality`, `transport`, `advance`, `dispatch`, `GST`, `bill`, `kilo`, `quintal`) verbatim and locks extracted commercial terms (`Item`, `Quantity`, `Rate`, `Transport`, `Payment`) into pinned high-contrast pills.

---

## One-Command Quick Start (Docker)

```bash
docker compose up --build
```

Then open **`http://localhost:3000`**.

- **Without `SARVAM_API_KEY`**: Interactive Demo Mode works immediately with 5 realistic mandi/MSME scenarios (including the `< 75%` noisy tractor guard), live Web Audio noise-filter meter, and Web Speech playback.
- **With `SARVAM_API_KEY`**: Set it in your shell or `.env` (optional—never required by `docker-compose.yml`), or paste it in the UI **Settings** modal (memory-only):

```bash
export SARVAM_API_KEY="your_sarvam_api_key"
docker compose up --build
```

---

## Local Development (Without Docker)

### Backend (FastAPI + Uvicorn on `:3000`)

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --host 0.0.0.0 --port 3000 --reload
```

### Frontend (Vite + React + Tailwind on `:5173`)

```bash
cd frontend
npm ci
npm run dev
```

### Backend Tests

```bash
python3 -m unittest discover -s backend/tests -v
```

---

## Hosting on `https://bolisetu.alphadevinfotech.com/` (HTTPS Required for Mic)

Browsers require **HTTPS** (`https://`) to grant microphone access (`getUserMedia`) on non-`localhost` domains.

1. Point DNS `A` record for `bolisetu.alphadevinfotech.com` to your server IP.
2. On the server, clone this repo and start the container with your runtime key (do **not** commit `.env`):
   ```bash
   SARVAM_API_KEY="your_live_key" docker compose up -d --build
   ```
3. Put **Caddy** (automatic Let's Encrypt TLS) or **Nginx** in front of `127.0.0.1:3000`:
   - Caddy config: [`deploy/Caddyfile`](deploy/Caddyfile)
   - Nginx + Certbot config (with WebSocket upgrade headers): [`deploy/nginx-bolisetu.conf`](deploy/nginx-bolisetu.conf)

---

## Voice Pipeline Architecture

| Stage | Endpoint | Role |
| :--- | :--- | :--- |
| **STT** | `POST /speech-to-text` | Code-mixed Indic speech recognition (`gu-IN`, `hi-IN`, `mr-IN`, `en-IN`) |
| **Translation & Deal Extraction** | `POST /v1/chat/completions` (fallback `/translate`) | Trade loanword preservation + structured JSON extraction |
| **TTS** | `POST /text-to-speech` | Natural regional voice synthesis (`audio/wav`) with browser Web Speech fallback |
