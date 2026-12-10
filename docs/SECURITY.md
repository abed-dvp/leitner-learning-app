# Security & Deployment Readiness

[← Project overview](../README.md) · [Architecture](ARCHITECTURE.md) · [Testing & evaluation](TESTING.md)

## Security & Pre-Publication Notes

- **Server-Side Secret Isolation**: `GEMINI_API_KEY` is read exclusively in `server.ts` via `process.env.GEMINI_API_KEY` and is never exposed to Vite client bundles.
- **Git-Ignored Local Files**: `.gitignore` excludes `.env*` (except `.env.example`), `firebase-applet-config.json`, `data/memory-images/`, `.aistudio/`, and `public/assets/aistudio/`.
- **Firebase Client Config**: Firebase web SDK identifiers (`apiKey`, `projectId`, `appId`) are public by design and do not grant database access; data isolation is enforced by `firestore.rules` (`request.auth.uid == userId`). Still, `firebase-applet-config.json` is excluded from Git by default so personal project IDs are not published unintentionally.
- **Before Public Internet Deployment**: Add authentication middleware (e.g., Firebase Admin ID token verification) and rate limiting to `/api/gemini/*`, `/api/tts`, and `/api/diagnostics/*` to protect your Gemini API quota.

The repository is public; this does not imply the running service is production-ready. See [design decisions](DESIGN_DECISIONS.md) for scalability and deployment trade-offs.
