import type {
  Flashcard,
  SavedSituation,
  SituationBatch,
  SituationExpression,
  SituationFlashcardPreview,
  SituationGenerationMode,
} from "../types";
import { situationRepo } from "../repositories";
import { FlashcardService } from "./FlashcardService";

export const MAX_SAVED_SITUATIONS = 20;

export interface SituationGenerateParams {
  description: string;
  mode: SituationGenerationMode;
  count: number;
  instruction?: string | null;
  currentFocus?: string | null;
  followUpHistory?: string[];
  existingGermanExpressions?: string[];
  isMoreRequest?: boolean;
}

export interface SituationGenerateApiResponse {
  title: string;
  updatedFocus: string | null;
  mode: SituationGenerationMode;
  expressions: Array<{
    german: string;
    persian: string;
    role: string | null;
    contextNote: string | null;
  }>;
  suggestedFollowUps?: string[];
  durationMs: number;
  attempts: number;
}

function makeId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

export function getAllSituationExpressions(situation: SavedSituation): SituationExpression[] {
  return situation.batches.flatMap((batch) => batch.expressions);
}

export function getSituationStats(situation: SavedSituation): {
  totalExpressions: number;
  selectedCount: number;
  convertedCount: number;
} {
  const all = getAllSituationExpressions(situation);
  const convertedSet = new Set(
    all.filter((e) => Boolean(e.convertedCardId)).map((e) => e.id)
  );
  const selectedUnconverted = situation.selectedExpressionIds.filter(
    (id) => !convertedSet.has(id) && all.some((e) => e.id === id)
  );
  return {
    totalExpressions: all.length,
    selectedCount: selectedUnconverted.length,
    convertedCount: convertedSet.size,
  };
}

/**
 * Pure state helper: toggles an expression selection while refusing to select already-converted items.
 */
export function toggleExpressionSelection(
  situation: SavedSituation,
  expressionId: string
): SavedSituation {
  const target = getAllSituationExpressions(situation).find((e) => e.id === expressionId);
  if (!target || target.convertedCardId) {
    return situation;
  }

  const exists = situation.selectedExpressionIds.includes(expressionId);
  const nextSelected = exists
    ? situation.selectedExpressionIds.filter((id) => id !== expressionId)
    : [...situation.selectedExpressionIds, expressionId];

  return {
    ...situation,
    selectedExpressionIds: nextSelected,
    updatedAt: new Date().toISOString(),
  };
}

/**
 * Pure state helper: appends a newly generated batch to an existing situation without losing
 * earlier batches, selections, follow-up history, or converted statuses.
 */
export function appendBatchToSituation(
  situation: SavedSituation,
  apiResult: SituationGenerateApiResponse,
  options: {
    mode: SituationGenerationMode;
    requestedCount: number;
    instruction?: string | null;
  }
): SavedSituation {
  const nowIso = new Date().toISOString();
  const batchId = makeId("batch");

  const newExpressions: SituationExpression[] = apiResult.expressions.map((item, idx) => ({
    id: makeId(`exp${idx}`),
    german: item.german,
    persian: item.persian,
    role: item.role ?? null,
    contextNote: item.contextNote ?? null,
    batchId,
    order: idx + 1,
    convertedCardId: null,
    convertedAt: null,
  }));

  const newBatch: SituationBatch = {
    id: batchId,
    mode: options.mode,
    instruction: options.instruction?.trim() || null,
    focusLabel: apiResult.updatedFocus || options.instruction?.trim() || situation.currentFocus || null,
    requestedCount: options.requestedCount,
    createdAt: nowIso,
    expressions: newExpressions,
  };

  const nextHistory =
    options.instruction && options.instruction.trim()
      ? [...situation.followUpHistory, options.instruction.trim()]
      : situation.followUpHistory;

  const nextSuggestedFollowUps =
    Array.isArray(apiResult.suggestedFollowUps) && apiResult.suggestedFollowUps.length > 0
      ? apiResult.suggestedFollowUps
      : situation.suggestedFollowUps;

  return {
    ...situation,
    mode: options.mode,
    currentFocus: apiResult.updatedFocus ?? situation.currentFocus ?? null,
    followUpHistory: nextHistory,
    suggestedFollowUps: nextSuggestedFollowUps,
    batches: [...situation.batches, newBatch],
    // Preserve all previously selected expression IDs verbatim
    selectedExpressionIds: [...situation.selectedExpressionIds],
    updatedAt: nowIso,
  };
}

/**
 * Pure state helper: creates a brand-new SavedSituation from an initial generation result.
 */
export function createSituationFromInitialGeneration(
  description: string,
  apiResult: SituationGenerateApiResponse,
  options: {
    mode: SituationGenerationMode;
    requestedCount: number;
  }
): SavedSituation {
  const nowIso = new Date().toISOString();
  const batchId = makeId("batch");

  const expressions: SituationExpression[] = apiResult.expressions.map((item, idx) => ({
    id: makeId(`exp${idx}`),
    german: item.german,
    persian: item.persian,
    role: item.role ?? null,
    contextNote: item.contextNote ?? null,
    batchId,
    order: idx + 1,
    convertedCardId: null,
    convertedAt: null,
  }));

  const firstBatch: SituationBatch = {
    id: batchId,
    mode: options.mode,
    instruction: null,
    focusLabel: apiResult.updatedFocus || null,
    requestedCount: options.requestedCount,
    createdAt: nowIso,
    expressions,
  };

  return {
    id: makeId("sit"),
    title: apiResult.title || description.trim().slice(0, 42),
    description: description.trim(),
    mode: options.mode,
    currentFocus: apiResult.updatedFocus || null,
    followUpHistory: [],
    suggestedFollowUps: Array.isArray(apiResult.suggestedFollowUps)
      ? apiResult.suggestedFollowUps
      : [],
    batches: [firstBatch],
    selectedExpressionIds: [],
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

/**
 * Pure state helper: records convertedCardId on converted expressions and removes them
 * from selectedExpressionIds so they cannot be accidentally duplicated.
 */
export function markExpressionsConverted(
  situation: SavedSituation,
  convertedMap: Record<string, string>
): SavedSituation {
  const nowIso = new Date().toISOString();
  const convertedIds = new Set(Object.keys(convertedMap));

  const nextBatches = situation.batches.map((batch) => ({
    ...batch,
    expressions: batch.expressions.map((exp) => {
      const cardId = convertedMap[exp.id];
      if (!cardId) return exp;
      return {
        ...exp,
        convertedCardId: cardId,
        convertedAt: nowIso,
      };
    }),
  }));

  return {
    ...situation,
    batches: nextBatches,
    selectedExpressionIds: situation.selectedExpressionIds.filter(
      (id) => !convertedIds.has(id)
    ),
    updatedAt: nowIso,
  };
}

/**
 * Pure helper: sorts situations from newest to oldest (by updatedAt/createdAt)
 * and splits into the kept top N items and any overflow items to delete.
 */
export function sortAndPruneSituations(
  situations: SavedSituation[],
  maxCount: number = MAX_SAVED_SITUATIONS
): { kept: SavedSituation[]; pruned: SavedSituation[] } {
  const sorted = [...situations].sort((a, b) => {
    const ta = new Date(a.updatedAt || a.createdAt || 0).getTime();
    const tb = new Date(b.updatedAt || b.createdAt || 0).getTime();
    return tb - ta;
  });
  return {
    kept: sorted.slice(0, maxCount),
    pruned: sorted.slice(maxCount),
  };
}

export class SituationService {
  static async listSaved(): Promise<SavedSituation[]> {
    const all = await situationRepo.getAll();
    const { kept, pruned } = sortAndPruneSituations(all, MAX_SAVED_SITUATIONS);
    if (pruned.length > 0) {
      await Promise.allSettled(pruned.map((s) => situationRepo.delete(s.id)));
    }
    return kept;
  }

  static async getById(id: string): Promise<SavedSituation | undefined> {
    return situationRepo.getById(id);
  }

  static async save(situation: SavedSituation): Promise<SavedSituation[]> {
    const timestamped: SavedSituation = {
      ...situation,
      updatedAt: new Date().toISOString(),
    };
    await situationRepo.save(timestamped);

    const all = await situationRepo.getAll();
    const merged = all.some((s) => s.id === timestamped.id)
      ? all.map((s) => (s.id === timestamped.id ? timestamped : s))
      : [timestamped, ...all];

    const { kept, pruned } = sortAndPruneSituations(merged, MAX_SAVED_SITUATIONS);
    if (pruned.length > 0) {
      await Promise.allSettled(pruned.map((s) => situationRepo.delete(s.id)));
    }
    return kept;
  }

  static async remove(id: string): Promise<void> {
    await situationRepo.delete(id);
  }

  static async generateExpressions(
    params: SituationGenerateParams
  ): Promise<SituationGenerateApiResponse> {
    const response = await fetch("/api/gemini/situations/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(params),
    });

    const payload = await response.json().catch(() => null);
    if (!response.ok || !payload?.success || !payload?.data) {
      throw new Error(
        payload?.error || "Failed to generate expressions for this situation."
      );
    }

    return payload.data as SituationGenerateApiResponse;
  }

  /**
   * Generates practical phrase flashcard previews ONLY for the explicitly passed selected expressions.
   */
  static async prepareFlashcardPreviews(
    situation: SavedSituation,
    selectedExpressions: SituationExpression[]
  ): Promise<SituationFlashcardPreview[]> {
    const unconverted = selectedExpressions.filter((e) => !e.convertedCardId);
    if (unconverted.length === 0) {
      return [];
    }

    const response = await fetch("/api/gemini/situations/to-flashcards", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        situationTitle: situation.title,
        situationDescription: situation.description,
        expressions: unconverted.map((e) => ({
          expressionId: e.id,
          german: e.german,
          persian: e.persian,
          role: e.role || null,
          contextNote: e.contextNote || null,
        })),
      }),
    });

    const payload = await response.json().catch(() => null);
    if (!response.ok || !payload?.success || !payload?.data?.previews) {
      throw new Error(
        payload?.error || "Failed to prepare practical phrase flashcards."
      );
    }

    return payload.data.previews as SituationFlashcardPreview[];
  }

  /**
   * Saves approved practical phrase flashcard previews into the Leitner system (Box 1, due today)
   * and updates the SavedSituation with convertedCardId links to prevent duplicates.
   */
  static async commitFlashcards(
    situation: SavedSituation,
    approvedPreviews: SituationFlashcardPreview[]
  ): Promise<{ createdCards: Flashcard[]; updatedSituation: SavedSituation }> {
    const createdCards: Flashcard[] = [];
    const convertedMap: Record<string, string> = {};

    const alreadyConvertedIds = new Set(
      getAllSituationExpressions(situation)
        .filter((e) => Boolean(e.convertedCardId))
        .map((e) => e.id)
    );

    for (const preview of approvedPreviews) {
      if (alreadyConvertedIds.has(preview.expressionId)) {
        continue;
      }
      const created = await FlashcardService.createNewFlashcard({
        ...preview.card,
        // Enforce practical phrase invariants before persisting
        grammar: {
          kind: "other",
          details:
            preview.card.grammar?.kind === "other"
              ? preview.card.grammar.details ?? null
              : null,
        },
        etymology: null,
      });
      createdCards.push(created);
      convertedMap[preview.expressionId] = created.id;
    }

    const updatedSituation = markExpressionsConverted(situation, convertedMap);
    await SituationService.save(updatedSituation);

    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event("leitner-data-sync"));
    }

    return { createdCards, updatedSituation };
  }
}
