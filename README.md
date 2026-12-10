# Abed's Leitner

**AI-powered language learning · Offline-first PWA**

**[Live Demo (English) →](https://service-61860827813.europe-west1.run.app/?lang=en)**

[Executive summary](#executive-summary) · [Architecture](#system-architecture) · [Testing & evaluation](#testing--ai-evaluation) · [Technical documentation](#technical-documentation)

---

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

## Product Highlights

| Capability | What it enables |
| --- | --- |
| AI flashcard creation | Structured vocabulary, examples, grammar and translation; bulk and image-based input |
| 5-box Leitner engine | Deterministic, configurable spaced repetition |
| Hands-free review | Background audio, configurable playback and review checkpoints |
| Offline-first learning | Local cards and cached content; optional authenticated cloud sync |
| Multilingual experience | Persian, English and German UI; Persian or English card explanations |

[Explore product functionality →](docs/PRODUCT.md)

---

## System Architecture

A React PWA with modular domain services, interchangeable persistence repositories and an Express Backend-for-Frontend (BFF) for external AI and speech services.

```mermaid
flowchart TD
    UI["React / TypeScript PWA"] --> S["Domain services / Leitner engine"]
    UI --> A["Firebase Auth"]
    S --> R["Delegating repositories"]
    R -->|Signed out| D[("IndexedDB / Dexie")]
    R -->|Signed in| F[("Firestore + offline cache")]
    S --> B["Express BFF"]
    B --> G["Gemini API"]
    B --> T["Text-to-speech services"]
```

| Decision | Rationale |
| --- | --- |
| Repository abstraction | Switch between local and authenticated cloud storage without changing domain logic |
| Deterministic scheduling | Keep learning progress independent of probabilistic AI outputs |
| Server-side AI proxy | Isolate the Gemini key and centralize generation and validation |
| Layered caching | Reduce repeated speech requests and support offline review of cached content |

AI generation and uncached speech require connectivity. The full architecture includes data flow, migration and storage schemas.

[Full architecture →](docs/ARCHITECTURE.md) · [Design decisions and trade-offs →](docs/DESIGN_DECISIONS.md)

---

## AI Pipeline

**Generate → Parse → Validate → Repair if needed → Save**

Gemini produces structured content. Zod schemas, semantic rules and deterministic German morphology checks constrain output before persistence. Targeted repair handles supported validation failures.

[AI pipeline details →](docs/AI_PIPELINE.md)

---

## Testing & AI Evaluation

| Quality dimension | Evidence |
| --- | --- |
| Software behavior | 50 test files; 424 passing tests reported during preparation |
| AI output validity | Schema, completeness, semantic and grammar regression checks |
| Failure recovery | Simulated rate limits, timeouts and malformed responses |
| Verification | Vitest, TypeScript checks and production build |

**Evaluation boundary:** Automated checks protect known requirements; they do not establish overall linguistic accuracy. A dedicated scored golden dataset, independent judge and production quality benchmark have not been verified.

[Testing strategy, examples and proposed metrics →](docs/TESTING.md)

---

## Scope & Production Readiness

Built for personal learning and technical demonstration. Public multi-user deployment requires backend authentication and rate limiting; larger datasets would benefit from indexed queries and pagination. Speech integrations also depend on unofficial upstream services.

[Security →](docs/SECURITY.md) · [Trade-offs →](docs/DESIGN_DECISIONS.md)

---

## Technical Documentation

| Document | Contents |
| --- | --- |
| [Product](docs/PRODUCT.md) | Features and learning workflows |
| [Architecture](docs/ARCHITECTURE.md) | Detailed diagram, stack, data flow, storage and Leitner algorithm |
| [AI pipeline](docs/AI_PIPELINE.md) | Generation, validation, repair and speech |
| [Testing & evaluation](docs/TESTING.md) | Test evidence, AI quality gates and future metrics |
| [Design decisions](docs/DESIGN_DECISIONS.md) | Engineering trade-offs and limitations |
| [API reference](docs/API_REFERENCE.md) | Express endpoints |
| [Local setup](docs/SETUP.md) | Installation, configuration, commands and repository structure |
| [Security](docs/SECURITY.md) | Secrets, access controls and deployment readiness |

