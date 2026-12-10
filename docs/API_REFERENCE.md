# API Reference

[← Project overview](../README.md) · [Architecture](ARCHITECTURE.md) · [Testing & evaluation](TESTING.md)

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
