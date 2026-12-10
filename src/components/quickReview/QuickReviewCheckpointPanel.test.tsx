import React from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import {
  QuickReviewCheckpointPanel,
  toggleCheckpointCardStarRating,
} from "./QuickReviewCheckpointPanel";
import { fa } from "../../locales/fa";
import { en } from "../../locales/en";
import { de } from "../../locales/de";

const sampleGroupCards = [
  { id: "c1", label: "rational herangehen", stars: 0 as const },
  { id: "c2", label: "Bescheid geben", stars: 1 as const },
  { id: "c3", label: "in Frage stellen", stars: 2 as const },
  { id: "c4", label: "sich auseinandersetzen", stars: 0 as const },
  { id: "c5", label: "zur Verfügung stehen", stars: 0 as const },
  { id: "c6", label: "Wert legen auf", stars: 1 as const },
  { id: "c7", label: "in Betracht ziehen", stars: 0 as const },
  { id: "c8", label: "zustande kommen", stars: 0 as const },
  { id: "c9", label: "Auskunft erteilen", stars: 2 as const },
  { id: "c10", label: "Stellung nehmen", stars: 0 as const },
];

describe("QuickReviewCheckpointPanel", () => {
  it("renders heading & progress, then all three action buttons ABOVE the selectable group card list (Persian RTL)", () => {
    const html = renderToString(
      <QuickReviewCheckpointPanel
        t={fa}
        isRTL={true}
        formatNumber={(n) => String(n)}
        completedUniqueCount={10}
        totalCards={50}
        loopCycle={1}
        repeatPassCount={0}
        lastRepeatCount={10}
        groupCards={sampleGroupCards}
        selectedCardIds={[]}
        onToggleCard={vi.fn()}
        onSetCardStars={vi.fn()}
        onContinue={vi.fn()}
        onRepeatCurrentGroup={vi.fn()}
        onReviewSelected={vi.fn()}
      />
    );

    const headerPos = html.indexOf('data-testid="checkpoint-header"');
    const actionsPos = html.indexOf('data-testid="checkpoint-actions"');
    const listPos = html.indexOf('data-testid="checkpoint-group-list"');
    expect(headerPos).toBeGreaterThan(-1);
    expect(actionsPos).toBeGreaterThan(headerPos);
    expect(listPos).toBeGreaterThan(actionsPos);

    // Exact button labels & interval-independent Repeat Current Cards label
    expect(html).toContain("توقف دوره‌ای");
    expect(html).toContain("ادامه مرور");
    expect(html).toContain("مرور کارت‌های فعلی");
    expect(html).toContain("مرور انتخاب‌شده‌ها (0)");
    expect(html).toContain("کارت‌های این مرحله");

    // Selected button disabled when 0 cards selected
    const selectedBtnMatch = html.match(
      /<button[^>]*data-testid="checkpoint-review-selected-btn"[^>]*>/
    );
    expect(selectedBtnMatch?.[0]).toContain("disabled");

    // All 10 German terms rendered inside the list with separate selection, star, and double-star buttons
    for (const card of sampleGroupCards) {
      expect(html).toContain(card.label);
      expect(html).toContain(`data-testid="checkpoint-card-row-${card.id}"`);
      expect(html).toContain(`data-testid="checkpoint-card-star-${card.id}"`);
      expect(html).toContain(`data-testid="checkpoint-card-double-star-${card.id}"`);
    }

    // Reflects existing unstarred (c1), single-starred (c2), and double-starred (c3) states
    expect(
      html.match(/<button[^>]*data-testid="checkpoint-card-star-c1"[^>]*>/)?.[0]
    ).toContain('aria-pressed="false"');
    expect(
      html.match(/<button[^>]*data-testid="checkpoint-card-double-star-c1"[^>]*>/)?.[0]
    ).toContain('aria-pressed="false"');

    expect(
      html.match(/<button[^>]*data-testid="checkpoint-card-star-c2"[^>]*>/)?.[0]
    ).toContain('aria-pressed="true"');
    expect(
      html.match(/<button[^>]*data-testid="checkpoint-card-double-star-c2"[^>]*>/)?.[0]
    ).toContain('aria-pressed="false"');

    expect(
      html.match(/<button[^>]*data-testid="checkpoint-card-star-c3"[^>]*>/)?.[0]
    ).toContain('aria-pressed="false"');
    expect(
      html.match(/<button[^>]*data-testid="checkpoint-card-double-star-c3"[^>]*>/)?.[0]
    ).toContain('aria-pressed="true"');
  });

  it("enables Review Selected Cards button with live count and marks selected rows checked (English & German)", () => {
    const enHtml = renderToString(
      <QuickReviewCheckpointPanel
        t={en}
        isRTL={false}
        formatNumber={(n) => String(n)}
        completedUniqueCount={10}
        totalCards={50}
        loopCycle={2}
        repeatPassCount={1}
        lastRepeatMode="selected"
        lastRepeatCount={3}
        groupCards={sampleGroupCards}
        selectedCardIds={["c2", "c6", "c9"]}
        onToggleCard={vi.fn()}
        onSetCardStars={vi.fn()}
        onContinue={vi.fn()}
        onRepeatCurrentGroup={vi.fn()}
        onReviewSelected={vi.fn()}
      />
    );

    expect(enHtml).toContain("Continue Review");
    expect(enHtml).toContain("Repeat Current Cards");
    expect(enHtml).not.toContain("Repeat Last 5");
    expect(enHtml).not.toContain("Repeat Last 10");
    expect(enHtml).toContain("Review Selected Cards (3)");
    expect(enHtml).toContain("Cards in This Group");
    expect(enHtml).toContain("Cycle 2");

    const selectedBtnMatch = enHtml.match(
      /<button[^>]*data-testid="checkpoint-review-selected-btn"[^>]*>/
    );
    expect(selectedBtnMatch?.[0]).not.toContain("disabled");

    const checkedRowMatch = enHtml.match(
      /<button[^>]*data-testid="checkpoint-card-row-c2"[^>]*>/
    );
    expect(checkedRowMatch?.[0]).toContain('aria-checked="true"');

    const uncheckedRowMatch = enHtml.match(
      /<button[^>]*data-testid="checkpoint-card-row-c1"[^>]*>/
    );
    expect(uncheckedRowMatch?.[0]).toContain('aria-checked="false"');

    const deHtml = renderToString(
      <QuickReviewCheckpointPanel
        t={de}
        isRTL={false}
        formatNumber={(n) => String(n)}
        completedUniqueCount={10}
        totalCards={50}
        loopCycle={1}
        repeatPassCount={0}
        lastRepeatCount={10}
        groupCards={sampleGroupCards}
        selectedCardIds={["c1"]}
        onToggleCard={vi.fn()}
        onSetCardStars={vi.fn()}
        onContinue={vi.fn()}
        onRepeatCurrentGroup={vi.fn()}
        onReviewSelected={vi.fn()}
      />
    );
    expect(deHtml).toContain("Wiederholung fortsetzen");
    expect(deHtml).toContain("Aktuelle Karten wiederholen");
    expect(deHtml).toContain("Ausgewählte wiederholen (1)");
    expect(deHtml).toContain("Karten in dieser Gruppe");
  });

  it("toggles single-star and double-star ratings cleanly without ambiguity", () => {
    expect(toggleCheckpointCardStarRating(0, 1)).toBe(1);
    expect(toggleCheckpointCardStarRating(0, 2)).toBe(2);
    expect(toggleCheckpointCardStarRating(1, 2)).toBe(2);
    expect(toggleCheckpointCardStarRating(2, 1)).toBe(1);
    expect(toggleCheckpointCardStarRating(1, 1)).toBe(0);
    expect(toggleCheckpointCardStarRating(2, 2)).toBe(0);
    expect(toggleCheckpointCardStarRating(undefined, 2)).toBe(2);
  });
});
