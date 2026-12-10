import { describe, it, expect } from "vitest";
import type { Flashcard, LeitnerState, LeitnerBoxNumber, DueDateFilter } from "../types";
import { isDue } from "../utils/dateUtils";

// Helper function mirroring QuickReviewSetupPage filtering logic
function filterQuickReviewCards(
  cards: Flashcard[],
  states: Map<string, LeitnerState>,
  source: "all" | LeitnerBoxNumber | "starred" | "two_stars",
  dueDateFilter: DueDateFilter,
  today: string
): Flashcard[] {
  return cards.filter((card) => {
    const state = states.get(card.id);
    const starLevel = card.stars ?? card.star ?? 0;
    const cardStarred = Boolean(card.starred || starLevel > 0);

    // 1. Box / Source check
    let matchesSource = false;
    if (source === "all") {
      matchesSource = true;
    } else if (source === "two_stars") {
      matchesSource = starLevel === 2;
    } else if (source === "starred") {
      matchesSource = cardStarred;
    } else {
      matchesSource = state ? state.box === source : false;
    }

    if (!matchesSource) return false;

    // 2. Due Date filter check
    if (dueDateFilter === "all") return true;

    if (!state || !state.nextReviewDate) return false;

    const cardNextReview = String(state.nextReviewDate).slice(0, 10);
    if (dueDateFilter === "due_through_today") {
      return cardNextReview <= today;
    }
    if (dueDateFilter === "due_exactly_today") {
      return cardNextReview === today;
    }

    return true;
  });
}

describe("Quick Review Combined Filtering (AND logic)", () => {
  const mockToday = "2026-10-29";

  const mockCards: Flashcard[] = [
    { id: "c1", learningLanguage: "de", explanationLanguage: "fa", term: "ausfallen", canonicalForm: "ausfallen", partOfSpeech: "verb", primaryMeaning: "لغو شدن", exampleFull: "Das Konzert fällt aus.", exampleCloze: "Das Konzert [...] aus.", exampleTranslation: "کنسرت لغو می‌شود.", grammar: { kind: "verb" }, similarWords: [], explanation: "", templateId: "1", templateVersion: 1, createdAt: "2026-01-01", updatedAt: "2026-01-01" },
    { id: "c2", learningLanguage: "de", explanationLanguage: "fa", term: "nachschauen", canonicalForm: "nachschauen", partOfSpeech: "verb", primaryMeaning: "چک کردن", exampleFull: "Ich schaue nach.", exampleCloze: "Ich schaue [...]", exampleTranslation: "من چک می‌کنم.", grammar: { kind: "verb" }, similarWords: [], explanation: "", templateId: "1", templateVersion: 1, createdAt: "2026-01-02", updatedAt: "2026-01-02" },
    { id: "c3", learningLanguage: "de", explanationLanguage: "fa", term: "anfahren", canonicalForm: "anfahren", partOfSpeech: "verb", primaryMeaning: "حركت كردن", exampleFull: "Er fährt an.", exampleCloze: "Er [...] an.", exampleTranslation: "او حرکت می‌کند.", grammar: { kind: "verb" }, similarWords: [], explanation: "", templateId: "1", templateVersion: 1, createdAt: "2026-01-03", updatedAt: "2026-01-03" },
    { id: "c4", learningLanguage: "de", explanationLanguage: "fa", term: "aufgeben", canonicalForm: "aufgeben", partOfSpeech: "verb", primaryMeaning: "تسلیم شدن", exampleFull: "Gib nicht auf.", exampleCloze: "[...] nicht auf.", exampleTranslation: "تسلیم نشو.", grammar: { kind: "verb" }, similarWords: [], explanation: "", templateId: "1", templateVersion: 1, createdAt: "2026-01-04", updatedAt: "2026-01-04" },
    { id: "c5", learningLanguage: "de", explanationLanguage: "fa", term: "mitmachen", canonicalForm: "mitmachen", partOfSpeech: "verb", primaryMeaning: "شرکت کردن", exampleFull: "Mach mit!", exampleCloze: "Mach [...]!", exampleTranslation: "شرکت کن!", grammar: { kind: "verb" }, similarWords: [], explanation: "", templateId: "1", templateVersion: 1, createdAt: "2026-01-05", updatedAt: "2026-01-05" },
  ];

  const mockStates = new Map<string, LeitnerState>([
    ["c1", { cardId: "c1", box: 3, nextReviewDate: "2026-10-25", createdAt: "2026-01-01", updatedAt: "2026-01-01" }], // Overdue Box 3
    ["c2", { cardId: "c2", box: 3, nextReviewDate: "2026-10-29", createdAt: "2026-01-02", updatedAt: "2026-01-02" }], // Due Exactly Today Box 3
    ["c3", { cardId: "c3", box: 3, nextReviewDate: "2026-11-05", createdAt: "2026-01-03", updatedAt: "2026-01-03" }], // Future Box 3
    ["c4", { cardId: "c4", box: 5, nextReviewDate: "2026-10-29", createdAt: "2026-01-04", updatedAt: "2026-01-04" }], // Due Exactly Today Box 5
    ["c5", { cardId: "c5", box: 2, nextReviewDate: "2026-11-10", createdAt: "2026-01-05", updatedAt: "2026-01-05" }], // Future Box 2
  ]);

  it("combines Box 3 + Due Through Today (only due or overdue cards in Box 3)", () => {
    const result = filterQuickReviewCards(mockCards, mockStates, 3, "due_through_today", mockToday);
    expect(result.map((c) => c.id)).toEqual(["c1", "c2"]);
  });

  it("combines Box 5 + Due Exactly Today (only Box 5 cards scheduled for today)", () => {
    const result = filterQuickReviewCards(mockCards, mockStates, 5, "due_exactly_today", mockToday);
    expect(result.map((c) => c.id)).toEqual(["c4"]);
  });

  it("combines Box 2 + All Cards (every card in Box 2 regardless of due date)", () => {
    const result = filterQuickReviewCards(mockCards, mockStates, 2, "all", mockToday);
    expect(result.map((c) => c.id)).toEqual(["c5"]);
  });

  it("combines All Boxes + Due Through Today (due/overdue cards across all boxes)", () => {
    const result = filterQuickReviewCards(mockCards, mockStates, "all", "due_through_today", mockToday);
    expect(result.map((c) => c.id)).toEqual(["c1", "c2", "c4"]);
  });

  it("returns empty array when no cards match active filters", () => {
    const result = filterQuickReviewCards(mockCards, mockStates, 1, "due_through_today", mockToday);
    expect(result).toEqual([]);
  });

  it("preserves Leitner states and cards without modifying them (read-only safety)", () => {
    const originalStateC1 = { ...mockStates.get("c1")! };
    filterQuickReviewCards(mockCards, mockStates, 3, "due_through_today", mockToday);
    expect(mockStates.get("c1")).toEqual(originalStateC1);
  });
});
