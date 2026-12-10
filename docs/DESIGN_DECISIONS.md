# Architectural Decisions & Trade-offs

[← Project overview](../README.md) · [Architecture](ARCHITECTURE.md) · [Testing & evaluation](TESTING.md)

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
