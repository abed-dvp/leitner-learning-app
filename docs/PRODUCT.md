# Product & Learning Workflows

[← Project overview](../README.md) · [Architecture](ARCHITECTURE.md) · [Testing & evaluation](TESTING.md)

An offline-first, AI-assisted **5-box Leitner spaced repetition web application (PWA)** for learning German vocabulary, built with React, TypeScript, Express, IndexedDB (Dexie), Firebase (Auth + Cloud Firestore), and the Google Gemini API.

Designed originally for Persian-speaking German learners and extended with full **Persian (`fa`) / English (`en`) / German (`de`)** UI localization, independent **per-card output language metadata** (`fa` or `en`), hands-free **Quick Review / Light Review** background audio playback, and a **Real-Life Situations** phrase builder.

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
