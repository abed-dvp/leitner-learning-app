# Local Setup & Repository Guide

[← Project overview](../README.md) · [Architecture](ARCHITECTURE.md) · [Testing & evaluation](TESTING.md)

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
