import React from "react";
import { describe, it, expect, vi, afterEach } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { LeitnerRibbon } from "./LeitnerRibbon";
import { FlashcardService, type BoxStat } from "../../services/FlashcardService";
import { LeitnerEngine } from "../../services/LeitnerEngine";
import { flashcardRepo, leitnerRepo, reviewEventRepo } from "../../repositories";
import { getLocalToday, addReviewDays } from "../../utils/dateUtils";
import type { Flashcard, LeitnerState } from "../../types";

vi.mock("../../context/LanguageContext", () => ({
  useLanguage: () => ({
    language: "fa",
    isRTL: true,
    direction: "rtl",
    formatNumber: (n: number) =>
      String(n).replace(/\d/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[parseInt(d, 10)]),
    t: {
      common: {
        box: "جعبه",
        card: "کارت",
      },
      home: {
        leitnerBoxes: "جعبه‌های لایتنر",
      },
    },
  }),
}));

describe("LeitnerRibbon due-count display regression", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("displays 0 for boxes with zero due cards and never substitutes totalCount", () => {
    const boxStats: BoxStat[] = [
      { box: 1, dueCount: 5, totalCount: 18, isCompletedToday: false, seenTodayCount: 0, todayTargetCount: 5 },
      { box: 2, dueCount: 0, totalCount: 11, isCompletedToday: false, seenTodayCount: 0, todayTargetCount: 0 },
      { box: 3, dueCount: 0, totalCount: 46, isCompletedToday: false, seenTodayCount: 0, todayTargetCount: 0 },
      { box: 4, dueCount: 0, totalCount: 124, isCompletedToday: false, seenTodayCount: 0, todayTargetCount: 0 },
      { box: 5, dueCount: 3, totalCount: 52, isCompletedToday: false, seenTodayCount: 0, todayTargetCount: 3 },
    ];

    const html = renderToStaticMarkup(<LeitnerRibbon boxStats={boxStats} />);

    expect(html).toContain('data-testid="leitner-box-1-due"');
    expect(html).toMatch(/data-testid="leitner-box-1-due"[^>]*>۵</);
    expect(html).toMatch(/data-testid="leitner-box-2-due"[^>]*>۰</);
    expect(html).toMatch(/data-testid="leitner-box-3-due"[^>]*>۰</);
    expect(html).toMatch(/data-testid="leitner-box-4-due"[^>]*>۰</);
    expect(html).toMatch(/data-testid="leitner-box-5-due"[^>]*>۳</);

    // Ensure totalCount values are never rendered as the visible due count
    expect(html).not.toContain(">۱۱<");
    expect(html).not.toContain(">۴۶<");
    expect(html).not.toContain(">۱۲۴<");

    // Verify dueCount and totalCount remain separate data attributes
    expect(html).toContain('data-testid="leitner-box-2" data-due-count="0" data-total-count="11"');
    expect(html).toContain('data-testid="leitner-box-3" data-due-count="0" data-total-count="46"');
    expect(html).toContain('data-testid="leitner-box-4" data-due-count="0" data-total-count="124"');
  });

  it("matches Study Mode due-card eligibility per box and keeps Today total equal to sum of due counts", async () => {
    const today = getLocalToday();
    const yesterday = addReviewDays(today, -1);
    const tomorrow = addReviewDays(today, 1);
    const nextWeek = addReviewDays(today, 7);

    const makeCard = (id: string): Flashcard =>
      ({
        id,
        term: id,
        canonicalForm: id,
        primaryMeaning: "معنی",
        starred: false,
      } as unknown as Flashcard);

    const makeState = (
      cardId: string,
      box: 1 | 2 | 3 | 4 | 5,
      nextReviewDate: string
    ): LeitnerState => ({
      cardId,
      box,
      nextReviewDate,
      lastReviewedDate: null,
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    });

    const cards: Flashcard[] = [
      makeCard("c1"),
      makeCard("c2"),
      makeCard("c3"),
      makeCard("c4"),
      makeCard("c5"),
      makeCard("c6"),
    ];

    const states: LeitnerState[] = [
      // Box 1: 1 overdue + 1 due today + 1 future => due=2, total=3
      makeState("c1", 1, yesterday),
      makeState("c2", 1, today),
      makeState("c3", 1, tomorrow),
      // Box 2: 1 future => due=0, total=1
      makeState("c4", 2, tomorrow),
      // Box 3: 1 future => due=0, total=1
      makeState("c5", 3, nextWeek),
      // Box 5: 1 overdue => due=1, total=1
      makeState("c6", 5, yesterday),
    ];

    vi.spyOn(flashcardRepo, "getAll").mockResolvedValue(cards);
    vi.spyOn(leitnerRepo, "getAll").mockResolvedValue(states);
    vi.spyOn(reviewEventRepo, "getAll").mockResolvedValue([]);

    const homeStats = await FlashcardService.getHomeStats();

    // Check each box against LeitnerEngine.selectStudyCards (Study Mode eligibility)
    for (const stat of homeStats.boxStats) {
      const studySelection = LeitnerEngine.selectStudyCards(
        states,
        999,
        [stat.box],
        false,
        today
      );
      expect(stat.dueCount).toBe(studySelection.dueCount);
    }

    expect(homeStats.boxStats[0]).toMatchObject({ box: 1, dueCount: 2, totalCount: 3 });
    expect(homeStats.boxStats[1]).toMatchObject({ box: 2, dueCount: 0, totalCount: 1 });
    expect(homeStats.boxStats[2]).toMatchObject({ box: 3, dueCount: 0, totalCount: 1 });
    expect(homeStats.boxStats[3]).toMatchObject({ box: 4, dueCount: 0, totalCount: 0 });
    expect(homeStats.boxStats[4]).toMatchObject({ box: 5, dueCount: 1, totalCount: 1 });

    // Today's total equals sum of due counts across all 5 boxes
    const sumDue = homeStats.boxStats.reduce((acc, s) => acc + s.dueCount, 0);
    expect(homeStats.totalDue).toBe(sumDue);
    expect(homeStats.totalDue).toBe(3);
    expect(homeStats.totalCards).toBe(6);
  });

  it("renders purple numbers for all incomplete boxes (including Boxes 3 and 4) and green only when isCompletedToday is true", () => {
    const noneCompleted: BoxStat[] = [1, 2, 3, 4, 5].map((box) => ({
      box: box as 1 | 2 | 3 | 4 | 5,
      dueCount: box === 1 ? 4 : 0,
      totalCount: 10,
      isCompletedToday: false,
      seenTodayCount: 0,
      todayTargetCount: box === 1 ? 4 : 0,
    }));

    const noneHtml = renderToStaticMarkup(<LeitnerRibbon boxStats={noneCompleted} />);
    expect(noneHtml).not.toContain("text-[#16A34A]");
    expect(noneHtml).not.toContain("dark:text-[#55F268]");
    expect(noneHtml).toMatch(/data-testid="leitner-box-3-due"[^>]*text-\[#5B4AF4\] dark:text-\[#9E8DFF\]/);
    expect(noneHtml).toMatch(/data-testid="leitner-box-4-due"[^>]*text-\[#5B4AF4\] dark:text-\[#9E8DFF\]/);

    const box2Completed: BoxStat[] = noneCompleted.map((stat) =>
      stat.box === 2 ? { ...stat, isCompletedToday: true, seenTodayCount: 2, todayTargetCount: 2 } : stat
    );

    const box2Html = renderToStaticMarkup(<LeitnerRibbon boxStats={box2Completed} />);
    expect(box2Html).toMatch(/data-testid="leitner-box-2-due"[^>]*text-\[#16A34A\] dark:text-\[#55F268\]/);
    expect(box2Html).toMatch(/data-testid="leitner-box-3-due"[^>]*text-\[#5B4AF4\] dark:text-\[#9E8DFF\]/);
    expect(box2Html).toMatch(/data-testid="leitner-box-4-due"[^>]*text-\[#5B4AF4\] dark:text-\[#9E8DFF\]/);
  });
});
