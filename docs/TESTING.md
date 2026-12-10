# Testing & AI Evaluation

[← Project overview](../README.md) · [Architecture](ARCHITECTURE.md) · [Testing & evaluation](TESTING.md)

## Quality strategy

Conventional software tests verify deterministic behavior and regressions. AI output validation checks whether generated content meets defined constraints; neither by itself proves the correctness of every live model response.

**Reported baseline:** 424 passing tests across 50 test suites, TypeScript checks and production build reported successful during publication preparation. The repository contains 50 test files; the test suite was not rerun for this documentation update.

## What is tested?

| Area | How it is checked | Representative source |
| --- | --- | --- |
| Leitner business logic | Box transitions, review scheduling, queue behavior, due-card selection | [LeitnerEngine tests](../src/services/LeitnerEngine.test.ts) |
| UI and user interaction | Component and interaction regression tests | [Review UI tests](../src/components/flashcard/FlashcardReviewRedesign.test.tsx) |
| AI output completeness | Required fields, transformed examples, phrase classification and repair behavior | [Flashcard completeness regression suite](../server/flashcardCompleteness.test.ts) |
| Prompt quality requirements | Tests for the inclusion of concise usage and natural example-generation rules | [Prompt regression tests](../server/geminiPipeline.explanation.test.ts) |
| German grammar | Verb morphology, auxiliaries, noun gender and plurals; uncertain cases flagged for review | [Grammar audit tests](../src/utils/grammarAuditEngine.test.ts) |
| Language handling | Output language, UI localization and card-language behavior | [Output language tests](../server/geminiPipeline.outputLanguage.test.ts), [localization tests](../src/locales/locales.test.ts) |
| Audio behavior | Playback and background review service tests | [Audio service tests](../src/services/AudioService.test.ts), [background audio tests](../src/services/QuickReviewBackgroundAudioEngine.test.ts) |
| AI failure recovery | Diagnostic simulations for 503, 429, timeouts, malformed JSON, missing fields and invalid cloze output | [Pipeline simulator](../server/pipelineSimulator.ts) |

## AI quality gates

```mermaid
flowchart LR
    A["Gemini structured output"] --> B["JSON parsing / repair"]
    B --> C["Zod schema + semantic checks"]
    C --> D["Deterministic morphology checks"]
    D --> E{"Valid?"}
    E -->|Yes| F["Client validation and save"]
    E -->|No| G["Targeted repair / revalidation"]
    G --> C
```

This is a conceptual view of the documented validation path, not an assertion that all failures can be recovered. The pipeline simulator can use a valid mocked card when a live API call fails, so a successful simulation is not an independent benchmark of live model quality.

- Schema validation checks structure and required fields.
- Semantic rules enforce selected properties such as cloze integrity and example constraints.
- Deterministic morphology checks and regression cases protect known grammar patterns.
- Prompt tests verify the intended instructions, not the linguistic accuracy of every generated answer.

## Evaluation maturity

| Evaluation method | Current evidence |
| --- | --- |
| Unit, component and regression tests | Implemented |
| Structured output and deterministic linguistic validation | Implemented |
| Failure and repair simulation | Diagnostic harness exists |
| Generation diagnostics | In-memory counters via the generation diagnostics endpoint |
| Dedicated representative golden dataset with scored live outputs | Not verified |
| LLM-as-a-judge or independent human quality benchmark | Not verified |
| Browser end-to-end / production monitoring | Not verified |

## Proposed next-step metrics (not measured)

| Metric | Definition |
| --- | --- |
| First-pass validity | Valid initial candidates / generation attempts |
| Repair success | Successfully repaired candidates / attempted repairs |
| Grammatical and semantic accuracy | Correct outputs / reviewed outputs, using reference answers and human review |
| Completeness | Cards meeting required field and content criteria / evaluated cards |
| Latency | End-to-end generation time, including p50 and p95 |
| Cost per valid card | Total generation cost / valid cards delivered |

A future benchmark should cover representative nouns, verbs, idioms, multiword expressions and both supported output languages. Track results across prompt/model versions and use human review for ambiguous linguistic cases. No aggregate model accuracy or benchmark score is claimed here.

---

## Testing & Verification

```bash
# Run the full Vitest suite (50 test files)
npm test

# TypeScript strict type-checking (client + server)
npm run lint
```

To verify the production build, run `npm run build` after configuring the project as described in [setup](SETUP.md).
