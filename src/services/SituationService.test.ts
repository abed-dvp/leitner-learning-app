import { describe, it, expect } from "vitest";
import {
  MAX_SAVED_SITUATIONS,
  appendBatchToSituation,
  createSituationFromInitialGeneration,
  getAllSituationExpressions,
  getSituationStats,
  markExpressionsConverted,
  sortAndPruneSituations,
  toggleExpressionSelection,
  type SituationGenerateApiResponse,
} from "./SituationService";
import { buildFallbackPhraseCloze } from "../../server/situationPipeline";
import { countClozeTokens } from "../utils/flashcardValidator";

function makeMockApiResponse(
  overrides: Partial<SituationGenerateApiResponse> = {}
): SituationGenerateApiResponse {
  return {
    title: "صندوق رستوران",
    updatedFocus: "صندوقدار و مشتری",
    mode: "expressions",
    expressions: [
      {
        german: "Möchten Sie bar oder mit Karte zahlen?",
        persian: "مایلیـد نقدی پرداخت کنید یا با کارت؟",
        role: "صندوقدار",
        contextNote: "سوال محترمانه هنگام تسویه حساب",
      },
      {
        german: "Zusammen oder getrennt?",
        persian: "با هم حساب می‌کنید یا جداگانه؟",
        role: "صندوقدار",
        contextNote: "برای گروه‌های دو نفره یا بیشتر",
      },
    ],
    suggestedFollowUps: [
      "بیشتر روی مشکلات پرداخت تمرکز کن.",
      "جایگزین‌های محترمانه‌تر بده.",
    ],
    durationMs: 420,
    attempts: 1,
    ...overrides,
  };
}

describe("SituationService pure state helpers", () => {
  it("creates a new situation from initial generation with batch 1 and zero selections", () => {
    const sit = createSituationFromInitialGeneration(
      "فردا قرار است در صندوق یک رستوران کار کنم.",
      makeMockApiResponse(),
      { mode: "expressions", requestedCount: 10 }
    );

    expect(sit.title).toBe("صندوق رستوران");
    expect(sit.batches).toHaveLength(1);
    expect(sit.batches[0].expressions).toHaveLength(2);
    expect(sit.suggestedFollowUps).toEqual([
      "بیشتر روی مشکلات پرداخت تمرکز کن.",
      "جایگزین‌های محترمانه‌تر بده.",
    ]);
    expect(sit.selectedExpressionIds).toEqual([]);
    expect(getSituationStats(sit)).toEqual({
      totalExpressions: 2,
      selectedCount: 0,
      convertedCount: 0,
    });
  });

  it("appends follow-up batches while preserving earlier batches and selections", () => {
    let sit = createSituationFromInitialGeneration(
      "صندوق رستوران",
      makeMockApiResponse(),
      { mode: "expressions", requestedCount: 10 }
    );

    const firstId = sit.batches[0].expressions[0].id;
    sit = toggleExpressionSelection(sit, firstId);
    expect(sit.selectedExpressionIds).toEqual([firstId]);

    sit = appendBatchToSituation(
      sit,
      makeMockApiResponse({
        updatedFocus: "مشکلات پرداخت",
        expressions: [
          {
            german: "Die Karte wurde leider nicht akzeptiert.",
            persian: "متأسفانه کارت پذیرفته نشد.",
            role: "صندوقدار",
            contextNote: "هنگام خطای دستگاه کارت‌خوان",
          },
        ],
        suggestedFollowUps: ["اگر مشتری پول نقد هم نداشته باشد چه بگویم؟"],
      }),
      {
        mode: "expressions",
        requestedCount: 10,
        instruction: "بیشتر روی مشکلات پرداخت تمرکز کن",
      }
    );

    expect(sit.batches).toHaveLength(2);
    expect(sit.followUpHistory).toEqual(["بیشتر روی مشکلات پرداخت تمرکز کن"]);
    expect(sit.currentFocus).toBe("مشکلات پرداخت");
    expect(sit.suggestedFollowUps).toEqual([
      "اگر مشتری پول نقد هم نداشته باشد چه بگویم؟",
    ]);
    // Selection from batch 1 must remain intact
    expect(sit.selectedExpressionIds).toEqual([firstId]);
    expect(getAllSituationExpressions(sit)).toHaveLength(3);
  });

  it("marks converted expressions and prevents re-selecting them to avoid duplicates", () => {
    let sit = createSituationFromInitialGeneration(
      "صندوق رستوران",
      makeMockApiResponse(),
      { mode: "expressions", requestedCount: 10 }
    );

    const [exp1, exp2] = sit.batches[0].expressions;
    sit = toggleExpressionSelection(sit, exp1.id);
    sit = toggleExpressionSelection(sit, exp2.id);
    expect(sit.selectedExpressionIds).toHaveLength(2);

    sit = markExpressionsConverted(sit, { [exp1.id]: "card_123" });

    expect(sit.batches[0].expressions[0].convertedCardId).toBe("card_123");
    expect(sit.batches[0].expressions[1].convertedCardId).toBeNull();
    expect(sit.selectedExpressionIds).toEqual([exp2.id]);
    expect(getSituationStats(sit)).toEqual({
      totalExpressions: 2,
      selectedCount: 1,
      convertedCount: 1,
    });

    // Attempting to select already-converted expression is a no-op
    const afterAttempt = toggleExpressionSelection(sit, exp1.id);
    expect(afterAttempt.selectedExpressionIds).toEqual([exp2.id]);
  });

  it("caps saved situations at 20, placing newest first and pruning the oldest", () => {
    expect(MAX_SAVED_SITUATIONS).toBe(20);

    const baseTime = new Date("2026-11-01T10:00:00.000Z").getTime();
    const situations = Array.from({ length: 21 }, (_, idx) => {
      const sit = createSituationFromInitialGeneration(
        `موقعیت ${idx + 1}`,
        makeMockApiResponse({ title: `موقعیت ${idx + 1}` }),
        { mode: "expressions", requestedCount: 10 }
      );
      const iso = new Date(baseTime + idx * 60_000).toISOString();
      return {
        ...sit,
        id: `sit_${idx + 1}`,
        createdAt: iso,
        updatedAt: iso,
      };
    });

    const { kept, pruned } = sortAndPruneSituations(situations, MAX_SAVED_SITUATIONS);

    expect(kept).toHaveLength(20);
    expect(kept[0].id).toBe("sit_21"); // newest is first
    expect(kept[19].id).toBe("sit_2"); // second oldest is last
    expect(pruned).toHaveLength(1);
    expect(pruned[0].id).toBe("sit_1"); // oldest is pruned
  });
});

describe("buildFallbackPhraseCloze", () => {
  it("creates a valid single-blank cloze preserving sentence structure and punctuation", () => {
    const phrase = "Möchten Sie bar oder mit Karte zahlen?";
    const cloze = buildFallbackPhraseCloze(phrase);

    expect(countClozeTokens(cloze)).toBe(1);
    expect(cloze.endsWith("?")).toBe(true);
    expect(cloze).not.toBe(phrase);
  });

  it("handles short practical expressions cleanly", () => {
    const cloze = buildFallbackPhraseCloze("Stimmt so, danke!");
    expect(countClozeTokens(cloze)).toBe(1);
    expect(cloze.endsWith("!")).toBe(true);
  });
});
