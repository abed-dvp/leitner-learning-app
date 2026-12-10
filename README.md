# Abed's Leitner

## Executive Summary

**Less preparation, more learning — an AI-powered approach to language acquisition.**

While learning German, I identified a major bottleneck in my daily learning routine: researching vocabulary and creating flashcards took an average of 4 minutes per word — 2 hours for just 30 words.

To solve this, I built a lightweight, AI-powered learning application that automates flashcard creation, reduces preparation time, and turns everyday downtime into learning opportunities through hands-free audio review. This reduced preparation time to **30 seconds per word — just 15 minutes for 30 words.**

**Results & Impact**
- **87.5% less preparation time.**
- **Learn anywhere** through hands-free audio review.
- **A1 → B2+ in approximately 1 year:** Personal learning progress supported by this optimized workflow.

**Architecture:** React, TypeScript, Express, IndexedDB, Firebase Firestore, and Gemini API.

**Key engineering decisions:** Offline-first architecture, separation of concerns, structured AI output validation, deterministic fallbacks, and layered caching.

**Quality assurance:** 424 reported passing automated tests across 50 test suites, covering business logic, AI output validation, linguistic accuracy checks, and application components.

**Current scope:** A functional personal learning application with documented architectural decisions, trade-offs, and production scalability considerations.

---

An offline-first, AI-assisted **5-box Leitner spaced repetition web application (PWA)** for learning German vocabulary, built with React, TypeScript, Express, IndexedDB (Dexie), Firebase (Auth + Cloud Firestore), and the Google Gemini API.

Designed originally for Persian-speaking German learners and extended with full **Persian (`fa`) / English (`en`) / German (`de`)** UI localization, independent **per-card output language metadata** (`fa` or `en`), hands-free **Quick Review / Light Review** background audio playback, and a **Real-Life Situations** phrase builder.

---

## Table of Contents

- [Executive Summary](#executive-summary)
- [Core Functionality](#core-functionality)
- [Technology Stack](#technology-stack)
- [System Architecture](#system-architecture)
- [Data Flow & Component Interactions](#data-flow--component-interactions)
- [Data Persistence & Offline Sync](#data-persistence--offline-sync)
- [Leitner Spaced Repetition Algorithm](#leitner-spaced-repetition-algorithm)
- [AI & Speech Integrations](#ai--speech-integrations)
- [Architectural Decisions, Trade-offs & Current Limitations](#architectural-decisions-trade-offs--current-limitations)
- [Folder Structure](#folder-structure)
- [Local Setup & Development](#local-setup--development)
- [Testing & Verification](#testing--verification)
- [Security & Pre-Publication Notes](#security--pre-publication-notes)

---

## Core Functionality

- **5-Box Leitner Spaced Repetition (`LeitnerEngine`, `StudySessionService`)**
  - Configurable box intervals (default: `1, 2, 4, 8, 16` days).
  - Supports overdue-first scheduling, optional early-review fill, in-session re-queueing (`again`), manual box relocation, and daily box completion tracking (`DailyReviewTracker`).
  - Multiple front-card modes: target word (`word`), cloze sentence (`cloze`), word + meaning (`word-meaning` / `word-persian`).
- **AI Flashcard Generation, Revision & On-Demand Sections (`server/geminiPipeline.ts`)**
  - Generates structured German flashcards (article/gender, plural/umlaut, verb auxiliary & Partizip II, 5–8 word visualizable Präsens example, cloze masking, Perfekt/Plural grammatical transformation, synonym, similar-word distinctions, usage explanation) validated against Zod schemas, semantic rules, and a German morphological lexicon.
  - Natural-language card revision (`POST /api/gemini/revise`), bulk creation, and single-section on-demand generation (`POST /api/gemini/generate-section`, including `Wortherkunft` etymology).
  - Single-call **Vision OCR vocabulary extraction** from textbook/note photos (`POST /api/gemini/extract-image`).
- **Real-Life Situations (`SituationsPage`, `server/situationPipeline.ts`)**
  - Generates everyday spoken German expressions or dialogues for user-described scenarios, supports iterative follow-ups, and converts selected expressions into previewable phrase flashcards.
- **Quick Review & Light Review (`QuickReviewPlayerPage`, `QuickReviewBackgroundAudioEngine`)**
  - Passive or semi-active autoplay review with configurable audio step sequences (`word`, `persianMeaning`, `germanExample`, `transformedExample`, `partizipII`), screen wake lock (`useWakeLock`), energy-saving view, card transition chimes, and continuous loop.
  - **Audio-driven background timeline**: uses synthesized quiet PCM WAV segments (`-90 dBFS` dither) and the browser `MediaSession` API so mobile OS lock-screen playback advances reliably without relying on throttled JavaScript timers.
  - **Periodic Pause Checkpoints**: pauses every `N` cards with optional chime, auto-continue inactivity countdown, group/selected-card repeat passes, and **Checkpoint Music** supporting 3 synthesized built-in tracks, user-uploaded local audio tracks (IndexedDB blobs up to 25 MB), and a fair **Shuffle-Bag** (`CheckpointMusicShuffleBag`).
  - **Light Review Mode (`LightReviewGradingService`)**: lets learners grade cards during Quick Review (`box1`, `review_again_today`, `promote`) with idempotent per-card grading guards.
- **Bilingual / Mixed-Language Cards & Direct Demo URLs**
  - Global UI language (`fa` RTL, `en` LTR, `de` LTR) with pre-paint resolution in `index.html` to eliminate flash of wrong direction/language.
  - Shareable session-scoped demo URLs (`?lang=en` or `?lang=fa`) that persist across in-app navigation without overwriting a signed-in user's saved account preferences.
  - Per-card `outputLanguage: "fa" | "en"` metadata allows Persian and English cards to coexist in the same deck with per-card RTL/LTR layout and per-card TTS language routing.
- **Deterministic German Grammar Audit (`src/utils/grammarAuditEngine.ts`)**
  - Read-only morphological validator checking verb Partizip II, `haben`/`sein` auxiliaries, and noun plurals against a built-in strong/irregular verb reference table and prefix rules.
- **Installable PWA (`vite-plugin-pwa`)**
  - Workbox precaching for static assets and Google Fonts, `NetworkOnly` strategy for `/api/*`, and in-app update/install prompts.

---

## Technology Stack

| Layer | Technologies & Libraries |
| --- | --- |
| **Frontend UI** | React 19, TypeScript 5.8, Vite 6, React Router DOM 7, Tailwind CSS 4, Motion (`motion`), Lucide React |
| **Validation & Dates** | Zod 4 (`FlashcardOutputSchema`), `date-fns` 4 |
| **Local Storage** | Dexie 4 (IndexedDB wrapper), `localStorage`, `sessionStorage` |
| **Cloud & Auth** | Firebase 12 (Google Authentication, Cloud Firestore with persistent multi-tab local cache) |
| **Backend (BFF)** | Node.js, Express 4, `tsx` (dev), `esbuild` (production CJS bundle), `dotenv` |
| **AI & Vision** | `@google/genai` (`gemini-3.5-flash-lite`, `ThinkingLevel.MINIMAL`) |
| **Text-to-Speech** | Resilient Google Translate TTS (`google-tts-api` + direct fetch fallback) for `de`/`en`; Microsoft Edge Neural TTS (`msedge-tts` + native TS `Sec-MS-GEC` v2 DRM) for `fa`; optional `ffmpeg` transcoding |
| **PWA & Tooling** | `vite-plugin-pwa` (Workbox), Vitest 5 (50 test files), `tsc --noEmit` |

---

## System Architecture

The application follows a **Single-Page Application (SPA) + Backend-for-Frontend (BFF)** architecture with a **dual-backend client persistence layer**:

```mermaid
flowchart TB
    subgraph Client["Browser / PWA Client (React 19 + Vite)"]
        direction TB
        UI["Pages & Components\n(Home, Study, Quick Review, Library,\nAdd Card, Situations, Settings)"]
        Ctx["React Contexts\n(AuthContext, LanguageContext, ThemeContext)"]
        Svc["Domain Services\n(LeitnerEngine, FlashcardService,\nStudySessionService, LightReviewGradingService,\nGeminiService, AudioService,\nQuickReviewBackgroundAudioEngine, MigrationService)"]
        Repos["Delegating Repositories\n(flashcardRepo, leitnerRepo, reviewEventRepo,\ntemplateRepo, settingsRepo, situationRepo)"]
        LocalDB[("IndexedDB via Dexie\nLeitnerAppDB v4\n• Domain tables (signed-out)\n• audioCache (500 LRU)\n• checkpointMusicTracks (Blobs)")]
        WebStorage[("Browser Storage\n• localStorage (theme, lang, daily tracker)\n• sessionStorage (?lang= demo override)")]
        SW["Workbox Service Worker\n(Precache assets, NetworkOnly /api/*)"]

        UI --> Ctx
        UI --> Svc
        Ctx --> Repos
        Svc --> Repos
        Svc --> LocalDB
        Ctx --> WebStorage
        Svc --> WebStorage
        Repos -->|"Signed-out / Local"| LocalDB
    end

    subgraph Firebase["Firebase Cloud Services"]
        direction TB
        Auth["Firebase Auth\n(Google Popup / Redirect)"]
        Firestore[("Cloud Firestore\nusers/{uid}/*\n+ Offline Multi-Tab Cache\n+ Realtime onSnapshot")]
    end

    subgraph Server["Node.js / Express BFF Server (server.ts)"]
        direction TB
        Express["Express API Routes\n/api/gemini/*, /api/tts,\n/api/health, /api/diagnostics/*"]
        GeminiPipe["AI Pipelines\n• geminiPipeline.ts (gen, revise, section)\n• situationPipeline.ts\n• vocabularyExtractor.ts (OCR)\n• memoryImageGenerator.ts (flag: off)"]
        TTSPipe["TTS Proxy & Server LRU Caches (2000 each)\n• resilientGoogleTts.ts (de / en)\n• edgeTtsClient.ts + drmV2.ts (fa)\n• Optional ffmpeg MP3 transcode"]

        Express --> GeminiPipe
        Express --> TTSPipe
    end

    subgraph External["External Services"]
        GeminiAPI["Google Gemini API\n(gemini-3.5-flash-lite)"]
        GTranslateTTS["Google Translate TTS\n(.com / .de / .co.uk)"]
        EdgeTTS["Microsoft Edge Neural TTS\n(WebSocket + Sec-MS-GEC v2)"]
    end

    Ctx <-->|"OAuth Sign-In / Auth State"| Auth
    Repos <-->|"Signed-in CRUD"| Firestore
    Ctx <-->|"RealtimeSyncService\nonSnapshot -> CustomEvent"| Firestore
    Svc -->|"First-login one-time merge"| Firestore
    Svc <-->|"HTTPS JSON (/api/*)"| Express
    GeminiPipe <-->|"GEMINI_API_KEY (server-only)"| GeminiAPI
    TTSPipe <-->|"Chunked HTTPS MP3"| GTranslateTTS
    TTSPipe <-->|"Persistent WS + MP3"| EdgeTTS
```

---

## Data Flow & Component Interactions

### 1. Application Bootstrap & Context Hierarchy
In `src/App.tsx`, providers wrap the router in this exact order:
`ErrorBoundary` → `AuthProvider` → `ThemeProvider` → `LanguageProvider` → `BrowserRouter` → `AppContent`.

- **Pre-paint script (`index.html`)**: Resolves theme (`dark` class) and UI language (`?lang=` query/hash → `sessionStorage` → `localStorage` → `"fa"`) synchronously before React mounts, setting `<html lang dir>`.
- **Event-driven cross-component sync**: Rather than a global Redux/Zustand store, repositories and services notify active views via browser `CustomEvent`s:
  - `leitner-data-sync` (emitted by `RealtimeSyncService`, `AuthContext`, `DailyReviewTracker`, `LightReviewGradingService`)
  - `leitner-language-changed` and `leitner-settings-updated` (emitted by `LanguageContext` and Settings views)

### 2. Flashcard Creation & AI Validation Flow
1. User enters a term (single/bulk/image OCR/situation conversion) in `AddCardPage` or `SituationsPage`.
2. `GeminiService.generateFlashcard()` resolves the target `outputLanguage` (`fa` or `en`), enforces offline checks, and calls `POST /api/gemini/generate` (65 s timeout).
3. `server/geminiPipeline.ts` calls Gemini (`gemini-3.5-flash-lite`, `responseMimeType: "application/json"`, `FLASHCARD_RESPONSE_SCHEMA`, `ThinkingLevel.MINIMAL`) with up to 2 transient retries (`1s`, `2s` + jitter) and 35 s per-attempt timeout.
4. Response passes through JSON repair (`parseAndRepairJson`), Zod schema validation (`FlashcardOutputSchema`), semantic validation (`validateFlashcardSemantics` — cloze masking, word count, tense/meaning alignment), and deterministic German verb morphology fallback (`resolveVerbMorphology`). If validation fails, a targeted repair pass runs before returning.
5. Client re-validates with Zod and persists via `FlashcardService.createNewFlashcard()`, which writes both the `Flashcard` document and its initial `LeitnerState` (Box `1`, `nextReviewDate = today`).

### 3. Audio & Quick Review Background Playback Flow
1. `AudioService.speak()` assigns a monotonically increasing `sessionId` to cancel stale playback, checks local IndexedDB `AudioCache` (`v4|text|lang|slow`), and plays immediately if cached.
2. On cache miss, it posts to `POST /api/tts`:
   - `fa` routes to `server/edgeTtsClient.ts` (serialized WebSocket pool, `fa-IR-DilaraNeural` with `fa-IR-FaridNeural` fallback).
   - `de` and `en` route to `server/resilientGoogleTts.ts` (text normalization, <= 160-char clause chunking, MP3 buffer validation, 3-domain retry, legacy `google-tts-api` fallback).
3. In Quick Review background mode, `QuickReviewBackgroundAudioEngine` preloads 3 cards ahead, builds a sequential segment timeline (`speech` → `gap` quiet WAV → ... → `countdown` quiet WAV), plays through a single managed `HTMLAudioElement`, updates lock-screen controls via `MediaSession`, and coordinates periodic checkpoints and checkpoint music.

---

## Data Persistence & Offline Sync

### Delegating Repository Pattern (`src/repositories/index.ts`)
Six domain repositories (`flashcardRepo`, `leitnerRepo`, `reviewEventRepo`, `templateRepo`, `settingsRepo`, `situationRepo`) implement shared interfaces and delegate dynamically based on authentication state (`setActiveRepositoryUser(uid)` called from `AuthContext`):

- **Signed Out (`uid === null`)**: Delegates to **Dexie (`LeitnerAppDB`)** backed by IndexedDB, with 1,500 ms operation timeouts (`withTimeout`) so UI never hangs in restricted browser storage modes.
- **Signed In (`uid !== null`)**: Delegates to **Cloud Firestore** repositories under `users/{uid}/...`, backed by Firestore's `persistentLocalCache` + `persistentMultipleTabManager` for offline read/write support across browser tabs.

### Storage Schema

#### IndexedDB (`LeitnerAppDB`, Schema v4 in `src/db/database.ts`)
| Table | Primary Key & Indexes | Scope |
| --- | --- | --- |
| `flashcards` | `id, term, canonicalForm, createdAt, updatedAt` | Local mode & migration source |
| `leitnerStates` | `cardId, box, nextReviewDate, lastReviewedDate` | Local mode & migration source |
| `reviewEvents` | `id, cardId, action, reviewedOn, createdAt` | Local mode & migration source |
| `templates` | `id, name, version` | Local mode & migration source |
| `settings` | `id` (`"app_settings"`) | Local mode & migration source |
| `activeStudySessions` | `id` | Local session recovery |
| `audioCache` | `key, lastAccessedAt, createdAt` | **Device-local only** (500-entry LRU) |
| `situations` | `id, updatedAt, createdAt` | Local mode & migration source |
| `checkpointMusicTracks` | `id, createdAt, name` | **Device-local only** (audio `Blob`s, max 25 MB/file) |

#### Cloud Firestore Hierarchy (Signed-in Mode)
```text
users/{uid}
├── (profile fields: displayName, email, photoURL, lastLoginAt)
├── flashcards/{cardId}
├── leitnerStates/{cardId}
├── reviewEvents/{eventId}
├── templates/{templateId}
├── situations/{situationId}
└── settings/
    ├── app         (AppSettings document)
    └── migration   (One-time IndexedDB migration completion marker)
```

Security is enforced in `firestore.rules`: all reads and writes under `/users/{userId}` and its subcollections require `request.auth != null && request.auth.uid == userId`.

### First-Sign-In Migration & Realtime Sync
- **`MigrationService.migrateLegacyIndexedDb(uid)`**: Runs once per user upon first sign-in (guarded by `users/{uid}/settings/migration` and `localStorage` marker `leitner_migrated_{uid}`). Performs an idempotent timestamp-based safe-merge (`updatedAt` comparison for mutable entities, ID deduplication for append-only `reviewEvents`) so local offline cards are preserved without overwriting newer cloud data.
- **`RealtimeSyncService`**: Attaches `onSnapshot` listeners (`includeMetadataChanges: true`) to `flashcards`, `leitnerStates`, `templates`, and `settings/app`, tracking `synced` / `pending` / `offline` states and broadcasting `leitner-data-sync` events to refresh UI views.

---

## Leitner Spaced Repetition Algorithm

Implemented as pure, deterministic logic in `src/services/LeitnerEngine.ts` and orchestrated by `src/services/StudySessionService.ts` and `src/services/LightReviewGradingService.ts`.

### Box Intervals & Date Semantics
- Cards live in **5 discrete boxes** (`1` through `5`).
- Default intervals (`DEFAULT_SETTINGS.leitnerIntervals`):
  - **Box 1**: `1` day
  - **Box 2**: `2` days
  - **Box 3**: `4` days
  - **Box 4**: `8` days
  - **Box 5**: `16` days
- Users can customize box intervals in Settings.
- Dates are stored as local calendar strings (`YYYY-MM-DD` via `getLocalToday()`), and a card is due when `nextReviewDate <= today` (`isDue()`).
- Newly created cards initialize in **Box 1** with `nextReviewDate = today`.

### State Transitions (`LeitnerEngine.calculateAction`)

| Action | Triggered In | Box Transition | `nextReviewDate` Update | Session Queue Effect |
| --- | --- | --- | --- | --- |
| `again` | Study Mode | Unchanged (`box`) | Unchanged (`currentState.nextReviewDate`) | Re-appended to back of `session.queue`; `repetitionCount++` |
| `next` | Study Mode / Light Review (`promote` for Boxes 1–4) | `min(box + 1, 5)` | `today + intervals[resultingBox]` | Resolved and removed from queue |
| `keep` | Study Mode / Light Review (`promote` for Box 5) | Remains `5` | `today + intervals[5]` | Resolved and removed from queue |
| `reset` | Study Mode / Light Review (`box1`) | Reset to `1` | `today + intervals[1]` | Resolved and removed from queue |
| `review_again_today` | Light Review only | Unchanged (`box`) | Set explicitly to `today` (logs `again` event) | Marked graded in Light Review session |

Every action appends an immutable `ReviewEvent` recording `previousBox`, `resultingBox`, `wasEarlyReview`, `action`, and `reviewedOn`.

### Card Selection Policy (`LeitnerEngine.selectStudyCards`)
1. Filters all `LeitnerState` records to `selectedBoxes` (defaults to `[1, 2, 3, 4, 5]`).
2. Partitions into **due cards** (`nextReviewDate <= today`) and **early cards** (`nextReviewDate > today`).
3. Sorts due cards ascending by `nextReviewDate` (**most overdue first**).
4. Sorts early cards ascending by `nextReviewDate` (**soonest upcoming first**).
5. Takes up to `requestedAmount` from due cards; if slots remain and `allowEarlyReview` is enabled, fills remaining slots from early cards.

### Daily Box Completion (`DailyReviewTracker` & `FlashcardService.getHomeStats`)
Tracks unique card IDs seen today in `localStorage` (`leitner_daily_review_tracker_v1`, auto-resetting on date rollover) alongside per-box due snapshots and today's `ReviewEvent`s. A box is marked completed today when it had at least one target card today and every target card has been seen.

---

## AI & Speech Integrations

All external AI and TTS calls are proxied through the Express server in `server.ts`. No Gemini API key is ever bundled into client code.

### Express API Surface (`server.ts`)

| Endpoint | Method | Purpose | Underlying Implementation |
| --- | --- | --- | --- |
| `/api/health` | `GET` | Health & `geminiConfigured` check | `server.ts` |
| `/api/gemini/generate` | `POST` | Structured flashcard generation with validation & repair | `server/geminiPipeline.ts` (`gemini-3.5-flash-lite`) |
| `/api/gemini/revise` | `POST` | Natural-language revision preserving card output language | `server/geminiPipeline.ts` (`gemini-3.5-flash-lite`) |
| `/api/gemini/generate-section` | `POST` | On-demand single missing back-section patch (with applicability guards) | `server/geminiPipeline.ts` + `BACK_SECTION_REGISTRY` |
| `/api/gemini/extract-image` | `POST` | Single-call Vision OCR German vocabulary extraction | `server/vocabularyExtractor.ts` (`gemini-3.5-flash-lite`) |
| `/api/gemini/situations/generate` | `POST` | Everyday German expressions or dialogues for a situation | `server/situationPipeline.ts` (`gemini-3.5-flash-lite`) |
| `/api/gemini/situations/to-flashcards` | `POST` | Converts selected situation expressions into phrase flashcards | `server/situationPipeline.ts` (`gemini-3.5-flash-lite`) |
| `/api/gemini/generate-memory-image` | `POST` | Mnemonic image generation (**currently disabled** -> HTTP `503`) | `server/memoryImageGenerator.ts` (`AI_IMAGE_GENERATION_ENABLED = false`) |
| `/api/memory-images/*` | `GET` | Serves persisted local memory images (`maxAge: 30d, immutable`) | Express static on `data/memory-images/` |
| `/api/tts` | `POST` | Multi-language speech synthesis (`de`, `en`, `fa`) returning base64 MP3 | `server/resilientGoogleTts.ts`, `server/edgeTtsClient.ts` |
| `/api/diagnostics/generation` | `GET` | In-memory generation metrics counters | `server/geminiPipeline.ts` |
| `/api/diagnostics/test-pipeline` | `POST` | Pipeline simulation harness for testing failure/repair paths | `server/pipelineSimulator.ts` |

### Resilience Mechanisms
- **Structured Output + Schema/Semantic Repair**: Enforces `FLASHCARD_RESPONSE_SCHEMA` at the Gemini API level, parses/repairs malformed JSON, checks cloze integrity (`countClozeTokens === 1`, target not exposed), checks word-count rules, and applies deterministic morphology fallbacks from `grammarAuditEngine.ts`.
- **Two-Layer TTS Caching**: Up to 2,000 entries per TTS provider in server memory (`Map` LRU) plus up to 500 entries per device in browser IndexedDB (`AudioCache`).
- **Native Edge TTS DRM**: `server/drmV2.ts` implements Microsoft's `Sec-MS-GEC` v2 token generation natively in TypeScript (cached 150 s), replacing an earlier Python script (`server/drm_v2.py`), with a promise-serialized persistent WebSocket manager and optional `ffmpeg` CBR MP3 transcode.

---

## Architectural Decisions, Trade-offs & Current Limitations

| Area | Current Decision | Trade-off / Current Limitation |
| --- | --- | --- |
| **API Authentication & Rate Limiting** | Express routes (`/api/gemini/*`, `/api/tts`, `/api/diagnostics/*`) rely on network/hosting boundaries and do not verify Firebase ID tokens. | Suitable for personal/demo deployments, but **public multi-tenant internet exposure** would require adding Firebase Admin JWT verification middleware and per-user/IP rate limiting to prevent Gemini API quota abuse. |
| **Client-Side Dual Persistence** | Delegating repositories transparently switch between Dexie (signed-out) and Firestore (signed-in). | Full collections (`flashcards`, `leitnerStates`, `reviewEvents`) are loaded via `getAll()` and searched client-side. This delivers instant offline search for hundreds to a few thousand cards, but would need pagination/indexed queries at much larger scale. |
| **Device-Local Binary Assets** | TTS `audioCache`, uploaded `checkpointMusicTracks`, and `DailyReviewTracker` snapshots stay local in IndexedDB / `localStorage`. | Avoids Firestore 1 MB document limits and egress costs, at the trade-off that custom checkpoint music tracks and daily seen-card snapshots do not roam across devices. |
| **Zero-Cost Speech Synthesis** | Uses unofficial Google Translate TTS (`de`/`en`) and Microsoft Edge Neural WebSocket TTS (`fa`) rather than paid cloud TTS APIs. | Eliminates recurring TTS billing, but depends on undocumented upstream endpoints that can change protocol or rate-limit under heavy traffic. |
| **Memory Image Generation** | Disabled via `AI_IMAGE_GENERATION_ENABLED = false` in `server/memoryImageGenerator.ts`; storage path is local disk (`data/memory-images/`). | Prevents image-model API costs. Re-enabling on stateless container platforms (e.g., Cloud Run) would require migrating image persistence from local disk to object storage (GCS / Firebase Storage). |
| **Optional `ffmpeg` Binary** | `server/edgeTtsClient.ts` spawns `ffmpeg` to normalize Edge TTS audio to 44.1 kHz CBR MP3 and falls back to raw MP3 if unavailable. | Zero hard system dependency, though container images without `ffmpeg` serve raw Edge MP3 frames directly. |
| **Legacy Reference File** | `server/drm_v2.py` remains in `server/` as historical reference for the Edge TTS DRM algorithm. | Unused at runtime (`server/drmV2.ts` replaced it natively in Node.js) and can be safely removed in a future cleanup pass. |
| **State Synchronization** | Uses lightweight `window.dispatchEvent(new CustomEvent(...))` signals rather than a centralized client state library. | Keeps bundle size small and coupling low, but cross-page data updates rely on explicit event listeners in page components. |

---

## Folder Structure

```text
.
├── index.html                           # SPA entry point + pre-paint theme & ?lang= resolution script
├── server.ts                            # Express BFF server (AI routes, TTS proxy, Vite dev middleware / prod static)
├── vite.config.ts                       # Vite + Tailwind v4 + Workbox PWA manifest & caching config
├── firestore.rules                      # Per-UID Cloud Firestore security rules
├── firebase-applet-config.example.json  # Sanitized Firebase client config template
├── .env.example                         # Documented server/runtime environment variables
├── server/                              # Backend modules & server-side tests
│   ├── geminiPipeline.ts                # Flashcard generation, revision, section generation & repair pipeline
│   ├── situationPipeline.ts             # Real-Life Situations expression/dialogue & phrase flashcard pipeline
│   ├── vocabularyExtractor.ts           # Single-call Gemini Vision OCR extractor
│   ├── memoryImageGenerator.ts          # Visual gender-coded memory image prompt builder & generator (disabled)
│   ├── resilientGoogleTts.ts            # Chunked multi-domain Google Translate TTS client + LRU cache
│   ├── edgeTtsClient.ts                 # Persistent Microsoft Edge Neural TTS pool for Persian + LRU cache
│   ├── drmV2.ts                         # Native TypeScript Sec-MS-GEC v2 DRM token generator
│   ├── drm_v2.py                        # Legacy Python DRM reference (not invoked at runtime)
│   ├── pipelineSimulator.ts             # Diagnostic simulation runner for /api/diagnostics/test-pipeline
│   └── *.test.ts                        # Server pipeline unit tests
├── src/
│   ├── App.tsx                          # Provider tree & React Router route definitions
│   ├── main.tsx                         # React DOM root bootstrap
│   ├── types.ts                         # Core domain types, defaults & Zod FlashcardOutputSchema
│   ├── context/                         # AuthContext, LanguageContext, ThemeContext
│   ├── db/                              # Dexie LeitnerAppDB (v4) & legacy seed cleanup
│   ├── repositories/                    # Delegating Dexie/Firestore repositories + firestore/ implementations
│   ├── services/                        # LeitnerEngine, FlashcardService, StudySessionService, GeminiService,
│   │   ├── firebase/                    # Firebase app/auth/firestore init & RealtimeSyncService
│   │   └── tts/                         # AudioCache (IndexedDB), GoogleTranslateTTSProvider, BrowserSpeechProvider
│   ├── pages/                           # Route views (Home, AddCard, CardsLibrary, CardDetail, Study,
│   │   └── settings/                    # Settings Hub + 5 categorized subpages + SettingsContext
│   ├── components/                      # Modular UI components grouped by domain
│   │   ├── audio/                       # AudioSequenceBuilder
│   │   ├── common/                      # HeaderLanguageSelector, BottomNavigation, AudioButton, ErrorBoundary, PWAUpdatePrompt
│   │   ├── flashcard/                   # FlashcardRenderer, BulkAddView, ExtractVocabularyView, FlashcardEditModal
│   │   ├── grammar/                     # GrammarAuditModal
│   │   ├── leitner/                     # LeitnerRibbon, ChangeBoxDialog
│   │   ├── quickReview/                 # Checkpoint panel, music control, auto-continue countdown, LightReviewGradingBar
│   │   ├── settings/                    # TemplateEditor, PersianAudioDiagnosticModal
│   │   ├── situations/                  # PhraseFlashcardPreviewModal
│   │   └── study/                       # StudyActionButtons, StudyVisualFeedback
│   ├── hooks/                           # usePWAInstall, useWakeLock
│   ├── locales/                         # Translation dictionaries (fa.ts, en.ts, de.ts) + typed keys
│   └── utils/                           # Validators, grammarAuditEngine, checkpointMusic, audioSequence, cardLanguage, urlLanguage, dateUtils
├── public/                              # Static PWA icons & web manifest
└── scripts/                             # SVG-to-PNG PWA icon generation scripts
```

---

## Local Setup & Development

### Prerequisites
- **Node.js 20+** (recommended LTS) and `npm` (or `bun`)
- A **Google Gemini API key** (required for AI generation, revision, OCR, and Situations)
- Optional: a **Firebase project** with Google Sign-In and Cloud Firestore enabled (for cross-device sync; the app runs fully offline via IndexedDB without signing in)
- Optional: **`ffmpeg`** installed on `PATH` for normalizing Persian Edge TTS MP3 frames

### 1. Install Dependencies
```bash
npm install
```

### 2. Configure Environment Variables
Copy `.env.example` to `.env` and provide your Gemini API key:
```bash
cp .env.example .env
```
Edit `.env`:
```env
GEMINI_API_KEY=your_gemini_api_key_here
PORT=3000
NODE_ENV=development
```

### 3. Configure Firebase Client Config (Required for Build)
`src/services/firebase/firebase.ts` imports `firebase-applet-config.json` at build time. Copy the example template and fill in your Firebase web app configuration (or leave placeholder values if testing only local IndexedDB mode without Google sign-in):
```bash
cp firebase-applet-config.example.json firebase-applet-config.json
```
If enabling Cloud Firestore sync, deploy `firestore.rules` to your Firebase project and add `localhost` to Firebase Auth's Authorized Domains.

### 4. Run in Development Mode
Starts the Express server on `http://localhost:3000` with Vite mounted in middleware mode:
```bash
npm run dev
```

- Open `http://localhost:3000` for default UI (or last chosen language).
- Open `http://localhost:3000/?lang=en` to launch directly in English LTR demo mode.
- Open `http://localhost:3000/?lang=fa` to launch directly in Persian RTL mode.

### 5. Build & Run for Production
```bash
npm run build
NODE_ENV=production npm start
```
`npm run build` compiles the Vite PWA bundle into `dist/` and bundles `server.ts` into `dist/server.cjs` via `esbuild`.

---

## Testing & Verification

```bash
# Run the full Vitest suite (50 test files)
npm test

# TypeScript strict type-checking (client + server)
npm run lint
```

---

## Security & Pre-Publication Notes

- **Server-Side Secret Isolation**: `GEMINI_API_KEY` is read exclusively in `server.ts` via `process.env.GEMINI_API_KEY` and is never exposed to Vite client bundles.
- **Git-Ignored Local Files**: `.gitignore` excludes `.env*` (except `.env.example`), `firebase-applet-config.json`, `data/memory-images/`, `.aistudio/`, and `public/assets/aistudio/`.
- **Firebase Client Config**: Firebase web SDK identifiers (`apiKey`, `projectId`, `appId`) are public by design and do not grant database access; data isolation is enforced by `firestore.rules` (`request.auth.uid == userId`). Still, `firebase-applet-config.json` is excluded from Git by default so personal project IDs are not published unintentionally.
- **Before Public Internet Deployment**: Add authentication middleware (e.g., Firebase Admin ID token verification) and rate limiting to `/api/gemini/*`, `/api/tts`, and `/api/diagnostics/*` to protect your Gemini API quota.
