# AI Pipeline & Speech Integrations

[← Project overview](../README.md) · [Architecture](ARCHITECTURE.md) · [Testing & evaluation](TESTING.md)

## AI & Speech Integrations

All external AI and TTS calls are proxied through the Express server in `server.ts`. No Gemini API key is ever bundled into client code.

### Resilience Mechanisms
- **Structured Output + Schema/Semantic Repair**: Enforces `FLASHCARD_RESPONSE_SCHEMA` at the Gemini API level, parses/repairs malformed JSON, checks cloze integrity (`countClozeTokens === 1`, target not exposed), checks word-count rules, and applies deterministic morphology fallbacks from `grammarAuditEngine.ts`.
- **Two-Layer TTS Caching**: Up to 2,000 entries per TTS provider in server memory (`Map` LRU) plus up to 500 entries per device in browser IndexedDB (`AudioCache`).
- **Native Edge TTS DRM**: `server/drmV2.ts` implements Microsoft's `Sec-MS-GEC` v2 token generation natively in TypeScript (cached 150 s), replacing an earlier Python script (`server/drm_v2.py`), with a promise-serialized persistent WebSocket manager and optional `ffmpeg` CBR MP3 transcode.

## Generation lifecycle

### 2. Flashcard Creation & AI Validation Flow
1. User enters a term (single/bulk/image OCR/situation conversion) in `AddCardPage` or `SituationsPage`.
2. `GeminiService.generateFlashcard()` resolves the target `outputLanguage` (`fa` or `en`), enforces offline checks, and calls `POST /api/gemini/generate` (65 s timeout).
3. `server/geminiPipeline.ts` calls Gemini (`gemini-3.5-flash-lite`, `responseMimeType: "application/json"`, `FLASHCARD_RESPONSE_SCHEMA`, `ThinkingLevel.MINIMAL`) with up to 2 transient retries (`1s`, `2s` + jitter) and 35 s per-attempt timeout.
4. Response passes through JSON repair (`parseAndRepairJson`), Zod schema validation (`FlashcardOutputSchema`), semantic validation (`validateFlashcardSemantics` — cloze masking, word count, tense/meaning alignment), and deterministic German verb morphology fallback (`resolveVerbMorphology`). If validation fails, a targeted repair pass runs before returning.
5. Client re-validates with Zod and persists via `FlashcardService.createNewFlashcard()`, which writes both the `Flashcard` document and its initial `LeitnerState` (Box `1`, `nextReviewDate = today`).

See the [API reference](API_REFERENCE.md) for all endpoints and [testing and evaluation](TESTING.md) for quality checks.
