# Sherlock: The Lost & Found Detective

An AI-powered Lost & Found platform featuring a five-agent Gemini workflow, blind photo-clue ownership verification, deterministic decision logic, an interactive **Hyderabad, India** Google Evidence Map, Firebase Auth & Firestore cloud sync, a synchronized Detective Forensic Magnifier, and Voice-to-Report intake.

---

## Problem Statement & Alignment

| Requirement | Implementation in Sherlock |
| :--- | :--- |
| **Report Form (Lost / Found)** | Photo upload (JPEG/PNG/WebP <= 5 MB), voice dictation, description, datetime, Hyderabad landmarks / GPS ("Use my location"), and full field validation (`src/components/ReportForm.tsx`). |
| **Intake Agent** | Sends photo + text server-side to Gemini Flash with `responseSchema` returning `{ category, brand, color, condition, distinguishing_marks[], public_details[], hidden_details[] }`. Uses `null` for unknown; never invents details. |
| **Matcher Agent** | Hard filters FIRST (`found_time >= lost_time`, Haversine distance `<= 5 km`, same category, open status), sends only top 3 nearest candidates to Gemini for `{ id, score 0-100, reasons_for[], reasons_against[] }`. Thresholds: `>= 85` Strong Match, `50-84` Possible Match, `< 50` Reject. |
| **Verifier Agent** | Generates 3 blind ownership questions (`easy`, `medium`, `hard`) strictly from `hidden_details` without leaking answers. Grades answers semantically; pure TypeScript `decide()` enforces `>= 80%` `VERIFIED`, up to 3 attempts, then `LOCKED` (`< 50%`) or `ESCALATED` (`50-79%`). |
| **Notifier Agent** | Dispatches dual-party in-app notifications (match found, retry, verified, locked/escalated, handover). Finder contact strictly hidden until `VERIFIED`. |
| **Recovery Agent** | Suggests a safe staffed public handover venue and daytime window in Hyderabad, then marks the case `CLOSED`. |
| **Case State Machine** | Validated transitions (`src/lib/stateMachine.ts`): `REPORTED -> CANDIDATES_FOUND -> VERIFYING -> VERIFIED -> HANDOVER -> CLOSED` (plus `LOCKED`, `ESCALATED`, `REJECTED`). Illegal transitions throw. |
| **Agent Activity Timeline** | Real-time audit feed displaying each agent's action, reasoning, and score (`src/components/AgentTimeline.tsx`). |
| **Seeded Demo Items** | 6 realistic found items (wallet, smartphone, keys, backpack, umbrella, headphones) timestamped within 24 hours across HITEC City, Madhapur & Jubilee Hills, Hyderabad. |
| **Built-In Detective Tools** | Interactive Google Maps Evidence Pinboard (5 km ring + red threads), Firebase Auth & Firestore cloud persistence, Side-by-Side Forensic Loupe (`2.0x–3.2x`), and Gemini Voice-to-Report transcription. |

---

## Architecture

```
                     Browser (React 19 + TypeScript Strict + Lazy Chunks)
  +--------------------------------------------------------------------------------------+
  |  Hero (Three.js WebGL) -> How It Works (GSAP ScrollTrigger)                          |
  |  Detective Board: Report Form (Photo + Voice) | Pinned Match Cards | Forensic Loupe  |
  |                   Interactive Hyderabad Evidence Map (@vis.gl/react-google-maps)     |
  |                   Agent Activity Timeline  |  Notifications  |  Found Ledger         |
  +-----------------------------------+-------------------------------+------------------+
                                      |                               |
          Cached API (/api/agents/*)  |                               | Firebase Auth +
                                      v                               | Firestore Sync
                Express Server (server.ts — API Keys Server-Side)     v
  +---------------------------------------------------------------+  +-------------------+
  |  1. OWASP security headers & per-IP sliding-window rate limit |  | Cloud Firestore   |
  |  2. Magic-byte image check (<=5MB), audio MIME check (<=6MB)  |  | - /users/{uid}/*  |
  |  3. <untrusted_data> prompt-injection wrapper                 |  | - /publicFound... |
  |  4. Server LRU/TTL cache + Gemini Flash JSON + offline mode   |  | (hardened rules)  |
  +-----------------------------------+---------------------------+  +-------------------+
                                      |
                                      v
                        Five-Agent Pipeline (/src/agents)
  +--------------------------------------------------------------------------------------+
  |  [1] Intake Agent     -> Photo + text -> category, brand, color, condition,          |
  |                          distinguishing_marks[], public_details[], hidden_details[]  |
  |  [2] Matcher Agent    -> Hard filters FIRST -> top 3 nearest -> Gemini score (0-100) |
  |  [3] Verifier Agent   -> 3 blind questions -> semantic grading -> pure TS decide()   |
  |  [4] Notifier Agent   -> Dual-party alerts; finder contact redacted until VERIFIED   |
  |  [5] Recovery Agent   -> Safe public Hyderabad handover venue + window -> CLOSED     |
  +--------------------------------------------------------------------------------------+
```

---

## Modular Directory Structure

- `/server.ts` — Express server with OWASP headers, sliding-window rate limiting on all `/api/*` endpoints, server-side response caching, and Gemini proxy routes.
- `/src/agents` — Modular agents (`intakeAgent`, `matcherAgent`, `verifierAgent`, `notifierAgent`, `recoveryAgent`, `orchestrator`).
- `/src/services` — Server-side Gemini client (`geminiServer.ts`), cached browser API client (`geminiApiClient.ts`), and Firestore cloud store (`cloudStore.ts`).
- `/src/utils` & `/src/lib` — Strict pure functions (`haversine`, `filters`, `decision`, `stateMachine`, `validation`, `privacy`, `cache`, `debounce`, `seedData`, `firebase`).
- `/src/components` — Noir Evidence Board UI including lazy-loaded `EvidenceMap`, `ForensicCompareModal`, `EvidenceLoupe`, `VerificationModal`, `VoiceIntakeButton`, `AccountBar`, `ErrorBoundary`, and `ReportForm`.
- `/src/types` — Strict TypeScript domain interfaces and enums.
- `/src/__tests__` — Comprehensive Vitest suite (Gemini mocked) covering Haversine math, hard filters, state machine transitions, input & audio validation, all 5 agents + orchestrator, privacy gating, caching/debouncing, and WCAG/security invariants.

---

## Security, Efficiency & Accessibility

- **Security**: `GEMINI_API_KEY` stays strictly server-side; OWASP response headers (`X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, `COOP`, HSTS in production); sliding-window per-IP rate limiting across all AI endpoints plus a 3-attempt case verification ceiling; binary magic-byte image checks (`<= 5 MB`) and audio MIME/size checks (`<= 6 MB`); `<untrusted_data>` prompt-injection delimiters; ESLint-verified `firestore.rules` with per-user data isolation and zero PII in shared collections.
- **Efficiency**: Hard geospatial/time/category filtering before any LLM call; top-3 candidate cap; dual client + server LRU/TTL response caches (`ResponseCache`) with in-flight request deduplication; debounced async action guards (`src/utils/debounce.ts`); Vite `manualChunks` vendor code splitting (`three`, `firebase`, `maps`, `gsap`, `react`) and `React.lazy` + `Suspense` modal/map splitting; lazy async image decoding.
- **Accessibility**: Semantic landmarks (`<header>`, `<nav>`, `<main id="main-content">`, `<section>`, `<footer>`), skip-to-content link, explicit `<label>` + `aria-invalid` + `aria-describedby` error bindings on every form input, `aria-live` status regions, keyboard focus-trapped dialogs (`VerificationModal` and `ForensicCompareModal`) with `Esc` close and focus restoration, keyboard-navigable Forensic Magnifier, WCAG AA contrast (`>= 4.5:1`), and full `prefers-reduced-motion` support.

---

## Setup & Running Locally

1. **Install dependencies**:
   ```bash
   npm install
   ```
2. **Configure environment** (copy `.env.example` to `.env`):
   ```bash
   GEMINI_API_KEY="your-gemini-api-key"
   VITE_GOOGLE_MAPS_API_KEY="your-google-maps-api-key"
   ```
   *(If `GEMINI_API_KEY` is omitted, every agent runs using deterministic offline fallbacks.)*
3. **Run development server** (port `3000`):
   ```bash
   npm run dev
   ```
4. **Run unit tests, strict type check, and Firestore rules lint**:
   ```bash
   npm test
   npm run lint
   npm run lint:rules
   ```
5. **Production build & start**:
   ```bash
   npm run build
   npm start
   ```
