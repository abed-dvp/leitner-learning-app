import React from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import {
  QuickReviewEnergySavingView,
  extractEnergySavingCardContent,
  shouldShowEnergySavingView,
} from "./QuickReviewEnergySavingView";
import type { Flashcard } from "../../types";
import { fa } from "../../locales/fa";
import { en } from "../../locales/en";
import { de } from "../../locales/de";

const sampleCardA: Flashcard = {
  id: "card-1",
  learningLanguage: "de",
  explanationLanguage: "fa",
  term: "rational herangehen",
  canonicalForm: "rational herangehen",
  partOfSpeech: "verb",
  primaryMeaning: "عقلانی برخورد کردن، منطقی پیش رفتن",
  secondaryMeaning: "to approach rationally",
  synonym: "sachlich vorgehen",
  exampleFull: "Wir gehen rational an komplexe Probleme heran.",
  exampleCloze: "Wir gehen ___ an komplexe Probleme heran.",
  exampleTranslation: "ما به‌طور عقلانی با مسائل پیچیده برخورد می‌کنیم.",
  transformedExample: "Wir sind rational an komplexe Probleme herangegangen.",
  transformedExampleTranslation: "ما عقلانی با مسائل پیچیده برخورد کردیم.",
  grammar: {
    kind: "verb",
    infinitive: "herangehen",
    auxiliary: "sein",
    participleII: "herangegangen",
    separable: true,
  },
  similarWords: [{ word: "vorgehen", difference: "کلی‌تر است" }],
  explanation: "این توضیح نباید در حالت کم مصرف نمایش داده شود.",
  etymology: "این ریشه‌شناسی نباید نمایش داده شود.",
  nuance: "این نکته نباید نمایش داده شود.",
  memoryImageUrl: "https://example.com/secret-image.png",
  templateId: "default",
  templateVersion: 1,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

const sampleCardB: Flashcard = {
  ...sampleCardA,
  id: "card-2",
  term: "Entscheidung",
  canonicalForm: "die Entscheidung",
  partOfSpeech: "noun",
  primaryMeaning: "تصمیم، تصمیم‌گیری",
  exampleFull:
    "Eine gut durchdachte Entscheidung spart später viel Zeit und verhindert unnötige Missverständnisse im Team.",
  grammar: {
    kind: "noun",
    article: "die",
    gender: "f",
    plural: "Entscheidungen",
  },
};

describe("QuickReviewEnergySavingView (کم مصرف Mode)", () => {
  it("renders pure #000000 AMOLED background, #FFFFFF text, and ONLY word, Persian meaning, present example, and exit button", () => {
    const html = renderToString(
      <QuickReviewEnergySavingView
        card={sampleCardA}
        exitLabel={fa.quickReview.exitEnergySavingMode}
        isRTL={true}
        onExit={vi.fn()}
      />
    );

    // Pure AMOLED black background & pure white text
    expect(html).toContain("bg-[#000000]");
    expect(html).toContain("text-[#FFFFFF]");

    // No gradients, shadows, blurs, decorative cards, or animations
    expect(html).not.toContain("bg-gradient");
    expect(html).not.toContain("shadow-");
    expect(html).not.toContain("backdrop-blur");
    expect(html).not.toContain("animate-");

    // Exit button present with exact Persian label and exit icon
    expect(html).toContain('data-testid="energy-saving-exit-button"');
    expect(html).toContain("خروج از کم مصرف");
    expect(html).toContain("logout");

    // Exactly the 3 allowed flashcard fields with correct text directions
    expect(html).toContain('dir="ltr" data-testid="energy-saving-word"');
    expect(html).toContain("rational herangehen");

    expect(html).toContain('dir="rtl" data-testid="energy-saving-meaning"');
    expect(html).toContain("عقلانی برخورد کردن، منطقی پیش رفتن");

    expect(html).toContain('dir="ltr" data-testid="energy-saving-example"');
    expect(html).toContain("Wir gehen rational an komplexe Probleme heran.");

    // Non-essential fields and decorative/progress elements must NOT appear
    expect(html).not.toContain(sampleCardA.transformedExample!);
    expect(html).not.toContain(sampleCardA.exampleTranslation);
    expect(html).not.toContain(sampleCardA.explanation);
    expect(html).not.toContain(sampleCardA.etymology!);
    expect(html).not.toContain(sampleCardA.nuance!);
    expect(html).not.toContain(sampleCardA.synonym!);
    expect(html).not.toContain(sampleCardA.memoryImageUrl!);
  });

  it("updates displayed content cleanly when advancing to another card and falls back to term if canonicalForm is empty", () => {
    const htmlB = renderToString(
      <QuickReviewEnergySavingView
        card={sampleCardB}
        exitLabel={fa.quickReview.exitEnergySavingMode}
        isRTL={true}
        onExit={vi.fn()}
      />
    );

    expect(htmlB).toContain("die Entscheidung");
    expect(htmlB).toContain("تصمیم، تصمیم‌گیری");
    expect(htmlB).toContain(sampleCardB.exampleFull);
    expect(htmlB).not.toContain("rational herangehen");

    const fallbackExtracted = extractEnergySavingCardContent({
      canonicalForm: "   ",
      term: "Bescheid geben",
      primaryMeaning: "اطلاع دادن",
      exampleFull: "Ich gebe dir morgen Bescheid.",
    });
    expect(fallbackExtracted).toEqual({
      word: "Bescheid geben",
      primaryMeaning: "اطلاع دادن",
      example: "Ich gebe dir morgen Bescheid.",
    });

    expect(extractEnergySavingCardContent(null)).toEqual({
      word: "",
      primaryMeaning: "",
      example: "",
    });
  });

  it("temporarily yields to Periodic Pause checkpoints and completion, and restores Energy-Saving Mode upon resuming", () => {
    // Active session with Energy-Saving Mode ON -> show AMOLED view
    expect(
      shouldShowEnergySavingView({
        isEnergySavingMode: true,
        isCheckpointPaused: false,
        isCompleted: false,
        hasSession: true,
      })
    ).toBe(true);

    // Periodic Pause checkpoint triggers -> temporarily show normal checkpoint interface
    expect(
      shouldShowEnergySavingView({
        isEnergySavingMode: true,
        isCheckpointPaused: true,
        isCompleted: false,
        hasSession: true,
      })
    ).toBe(false);

    // User continues or replays from checkpoint -> restores Energy-Saving Mode automatically
    expect(
      shouldShowEnergySavingView({
        isEnergySavingMode: true,
        isCheckpointPaused: false,
        isCompleted: false,
        hasSession: true,
      })
    ).toBe(true);

    // Session finishes -> show normal completion interface
    expect(
      shouldShowEnergySavingView({
        isEnergySavingMode: true,
        isCheckpointPaused: false,
        isCompleted: true,
        hasSession: true,
      })
    ).toBe(false);

    // Normal mode (default) -> never show AMOLED view
    expect(
      shouldShowEnergySavingView({
        isEnergySavingMode: false,
        isCheckpointPaused: false,
        isCompleted: false,
        hasSession: true,
      })
    ).toBe(false);
  });

  it("defines exact Persian labels and synchronized translations across fa, en, and de locales", () => {
    expect(fa.quickReview.energySavingMode).toBe("کم مصرف");
    expect(fa.quickReview.exitEnergySavingMode).toBe("خروج از کم مصرف");
    expect(en.quickReview.energySavingMode.length).toBeGreaterThan(0);
    expect(en.quickReview.exitEnergySavingMode.length).toBeGreaterThan(0);
    expect(de.quickReview.energySavingMode.length).toBeGreaterThan(0);
    expect(de.quickReview.exitEnergySavingMode.length).toBeGreaterThan(0);
  });
});
