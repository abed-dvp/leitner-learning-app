# System Architecture

[← Project overview](../README.md) · [Architecture](ARCHITECTURE.md) · [Testing & evaluation](TESTING.md)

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
