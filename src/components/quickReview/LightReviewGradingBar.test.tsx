import React from "react";
import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { LightReviewGradingBar } from "./LightReviewGradingBar";
import { QuickReviewEnergySavingView } from "./QuickReviewEnergySavingView";
import { fa } from "../../locales/fa";
import type { Flashcard } from "../../types";

const sampleCard: Flashcard = {
  id: "card-1",
  cardNumber: 1,
  learningLanguage: "de",
  explanationLanguage: "fa",
  term: "gehen",
  canonicalForm: "gehen",
  partOfSpeech: "Verb",
  primaryMeaning: "رفتن",
  templateId: "default",
  templateVersion: 1,
  exampleFull: "Ich gehe nach Hause.",
  exampleCloze: "Ich ___ nach Hause.",
  exampleTranslation: "من به خانه می‌روم.",
  grammar: {
    kind: "verb",
    infinitive: "gehen",
    auxiliary: "sein",
    participleII: "gegangen",
    usesSeinInPerfect: true,
    separable: false,
    details: null,
  },
  similarWords: [],
  explanation: "Verb of movement",
  starred: false,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

describe("LightReviewGradingBar", () => {
  it("renders both Persian grading options cleanly with enabled state when ungraded", () => {
    const html = renderToStaticMarkup(
      <LightReviewGradingBar
        box1Label={fa.quickReview.lightReviewBox1}
        againTodayLabel={fa.quickReview.lightReviewAgainToday}
        selectedChoice={null}
        onSelectBox1={vi.fn()}
        onSelectAgainToday={vi.fn()}
      />
    );

    expect(html).toContain('data-testid="light-review-grading-bar"');
    expect(html).toContain("جعبه ۱");
    expect(html).toContain("مرور مجدد امروز");
    expect(html).not.toContain("disabled");
  });

  it("highlights selected choice and disables duplicate taps once graded", () => {
    const box1Html = renderToStaticMarkup(
      <LightReviewGradingBar
        box1Label={fa.quickReview.lightReviewBox1}
        againTodayLabel={fa.quickReview.lightReviewAgainToday}
        selectedChoice="box1"
        onSelectBox1={vi.fn()}
        onSelectAgainToday={vi.fn()}
      />
    );
    expect(box1Html).toContain('aria-pressed="true"');
    expect(box1Html).toContain("disabled");

    const againHtml = renderToStaticMarkup(
      <LightReviewGradingBar
        box1Label={fa.quickReview.lightReviewBox1}
        againTodayLabel={fa.quickReview.lightReviewAgainToday}
        selectedChoice="review_again_today"
        onSelectBox1={vi.fn()}
        onSelectAgainToday={vi.fn()}
      />
    );
    expect(againHtml).toContain('aria-pressed="true"');
    expect(againHtml).toContain("disabled");
  });

  it("keeps AMOLED Energy Saving Mode minimalist without injecting grading buttons", () => {
    const energyHtml = renderToStaticMarkup(
      <QuickReviewEnergySavingView
        card={sampleCard}
        exitLabel={fa.quickReview.exitEnergySavingMode}
        isRTL={true}
        onExit={vi.fn()}
      />
    );

    expect(energyHtml).toContain("gehen");
    expect(energyHtml).toContain("رفتن");
    expect(energyHtml).not.toContain('data-testid="light-review-grading-bar"');
  });
});
