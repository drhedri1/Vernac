# Vernac | 0.2.0 — OpenAI-connected development build
Learn the language you live. Consumer Even Hub SDK only. English ↔ Spanish.
**Local development build, not production-ready or published.**

## 1. Run without a key
Install Node 22.13+ or 24+, then unzip and open this folder in a terminal.
```sh
npm ci
npm test
npm run build
npm run dev
```
Open http://localhost:5173/?demo=1 for the fixture UI (no microphone or paid requests). Try Daily 3, Translate (exact sample phrases), and Discover (sample candidate). Stop Vite before starting the backend on the same port.

## 2. Connect your OpenAI project
Copy .env.example to .env. Enter your **project's OpenAI API key** in OPENAI_API_KEY. Generate a separate random development token (at least 24 characters; 32 random bytes recommended):
```sh
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```
Paste this into VERNAC_DEV_TOKEN. Do not put your OpenAI key into Vite variables, browser, QR, chat or manifest. Set an API project budget and alerts separately.
```sh
npm run build
npm start
```
Open http://127.0.0.1:5173/health to verify the server; /?demo=1 still works. API key never leaves the server except to OpenAI. The live app requires the genuine Even Hub bridge. Enter **the development token, not the API key**, in the phone app's development token input after connection; it is memory-only and must be re-entered after reload.

## 3. Test on the Even Hub simulator and G2
```sh
npm install -g @evenrealities/evenhub-cli @evenrealities/evenhub-simulator
evenhub-simulator http://127.0.0.1:5173/
```
Use the official simulator for UI/event testing. Simulator microphone behavior must be checked; use consenting physical G2 sessions for actual audio tests. For hardware use a trusted HTTPS reverse proxy to the backend over a private connection, set PUBLIC_ORIGIN to its exact HTTPS origin, and run `evenhub qr --url https://YOUR-DEV-HOST/`. Pair/update G2, same Even account, enable developer mode, scan QR. Never expose the local prototype directly to the Internet or send development tokens/audio over an untrusted network. For local UI-only testing the regular LAN QR is sufficient, but live API tests should use HTTPS.
Capture uses standard SDK PCM16, 16 kHz, mono. Explicit tap to start and tap to stop; recordings that reach 30s are discarded. No automatic listening or speaker identification. Discovery requires permission from everyone present before starting. Do not use private, identifying, confidential or sensitive speech. Direction is toggled via swipe or phone UI. HUD gestures are provisional; phone navigation is a fallback. Enter token on the phone. The G2 has not been tested yet.

## 4. What is implemented
- Daily deck: exactly one work, leisure and family flashcard; stable until next day. Morning review is three checkboxes, all unchecked allowed. New discovered phrases prioritized in future lessons; complete accurate practice adjusts repeat intervals. Usage is self-reported only.
- Practice: speech transcription + structured model semantic accuracy estimate and full-meaning completion. No pronunciation or accent score. No speech/error => retry, not a fabricated score. Model grading still requires bilingual calibration.
- Translation: languages en-es/es-en, bounded record-stop-translate (not streaming). Reusable candidate only when model deems generic; not a retained raw transcript. Current output may display both texts transiently.
- Discover: up to six generic bilingual candidates per authorized capture; no speaker labels, model privacy prompt plus basic sensitive-text checks (not a guaranteed anonymizer).
- Backend: same-origin JSON, bearer dev token, request size, rate/count/duration/concurrency caps, timeout, input/output checks, no body logs or raw audio/transcript persistence. Limits are in-memory, UTC daily and reset on restart, not a hard spending cap.
- OpenAI: gpt-transcribe file transcription + gpt-5-mini Responses structured JSON (configurable models); store:false. Current provider data controls still apply, including abuse monitoring. Review policy and eligibility for Zero Data Retention before public beta.
- ZIP excludes secrets, node_modules and build artifacts. Tests mock provider; actual OpenAI account/API availability, latency and hardware behavior remain unverified.

## 5. Release gates
Production authentication (short-lived per-user tokens), durable quotas, HTTPS hosting and actual Even WebView/network policy, provider privacy review and reliable consent flow, calibration and accessibility, G2/simulator, package ID ownership, manifest whitelist if separate API origin, private install and beta QA. Streaming translation via gpt-realtime-translate is a later latency optimization, not wired here.

## Repository
src/domain.ts learning state; src/main.ts HUD + phone; src/even.ts consumer bridge; src/services.ts validated backend client; server/index.mjs HTTP ingress; server/openai.mjs OpenAI adapter and WAV; server/learning.mjs prompts, assessment and privacy checks; tests/ automated domain+API tests; docs/API.md contract; docs/VALIDATION.md device gates. See the revised PRD/TDD.
