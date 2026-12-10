import React from "react";
import { describe, it, expect, vi } from "vitest";
import { renderToString } from "react-dom/server";
import { FlashcardRenderer } from "./FlashcardRenderer";
import { StudyActionButtons } from "../study/StudyActionButtons";
import { DEFAULT_TEMPLATE } from "../../repositories";
import { LanguageProvider } from "../../context/LanguageContext";
import { fa } from "../../locales/fa";
import type { CardTemplate, Flashcard, LeitnerIntervals } from "../../types";

const SAMPLE_CARD: Flashcard = {
  id: "review-test-card",
  learningLanguage: "de",
  explanationLanguage: "fa",
  term: "entscheiden",
  canonicalForm: "entscheiden",
  partOfSpeech: "Verb",
  primaryMeaning: "تصمیم گرفتن، مشخص کردن",
  secondaryMeaning: "to decide",
  synonym: "festlegen",
  exampleFull: "Wir müssen heute über das Projekt entscheiden.",
  exampleCloze: "Wir müssen heute über das Projekt [...] .",
  exampleTranslation: "ما باید امروز درباره پروژه تصمیم بگیریم.",
  transformedExample: "Wir haben heute über das Projekt entschieden.",
  transformedExampleTranslation: "ما امروز درباره پروژه تصمیم گرفته‌ایم.",
  grammar: {
    kind: "verb",
    infinitive: "entscheiden",
    auxiliary: "haben",
    participleII: "entschieden",
    usesSeinInPerfect: false,
    separable: false,
  },
  similarWords: [
    { word: "beschließen", difference: "تصمیم رسمی و قطعی گرفتن" },
  ],
  explanation: "برای انتخاب میان چند گزینه یا تصمیم‌گیری درباره یک موضوع به کار می‌رود.",
  etymology: "از پیشوند ent- و ریشه scheiden به معنای جدا کردن و تفکیک ساختن.",
  nuance: "در ساختار sich entscheiden für به معنای «انتخاب کردن» است.",
  memoryImageUrl: "https://example.com/decision.jpg",
  templateId: "default-german-template",
  templateVersion: 1,
  createdAt: "2026-03-01T10:00:00.000Z",
  updatedAt: "2026-03-01T10:00:00.000Z",
};

const INTERVALS: LeitnerIntervals = {
  1: 1,
  2: 2,
  3: 4,
  4: 8,
  5: 16,
};

describe("Flashcard Review UI Redesign", () => {
  it("keeps Back strictly hidden before reveal across word, word-meaning, and cloze modes", () => {
    for (const frontMode of ["word", "word-meaning", "cloze"] as const) {
      const html = renderToString(
        <LanguageProvider>
          <FlashcardRenderer
            card={SAMPLE_CARD}
            template={DEFAULT_TEMPLATE}
            displayMode="study"
            isRevealed={false}
            frontMode={frontMode}
            showAudio={true}
            onEdit={() => {}}
            onToggleStar={() => {}}
          />
        </LanguageProvider>
      );

      // Tap-to-reveal instruction is shown while unrevealed
      expect(html).toContain(fa.studySession.clickToReveal);
      // Back-only sections must never leak onto unrevealed Front
      expect(html).not.toContain("hat entschieden");
      expect(html).not.toContain("festlegen");
      expect(html).not.toContain("تصمیم رسمی و قطعی گرفتن");
      expect(html).not.toContain("برای انتخاب میان چند گزینه");
      expect(html).not.toContain("https://example.com/decision.jpg");
    }
  });

  it("renders Back sections strictly in user-defined template order and hides disabled sections", () => {
    const customTemplate: CardTemplate = {
      ...DEFAULT_TEMPLATE,
      backSections: [
        { key: "etymology", labelFa: "ریشه و داستان واژه", visible: true, order: 0 },
        { key: "primaryMeaning", labelFa: "معنی فارسی", visible: true, order: 1 },
        { key: "similarWords", labelFa: "واژه‌های مشابه", visible: true, order: 2 },
        { key: "explanation", labelFa: "توضیح کاربرد", visible: false, order: 3 },
        { key: "synonym", labelFa: "مترادف", visible: false, order: 4 },
      ],
    };

    const html = renderToString(
      <LanguageProvider>
        <FlashcardRenderer
          card={SAMPLE_CARD}
          template={customTemplate}
          displayMode="study"
          isRevealed={true}
          frontMode="word"
          imagePlacement="afterPrimaryMeaning"
        />
      </LanguageProvider>
    );

    // Reveal prompt disappears once revealed
    expect(html).not.toContain(fa.studySession.clickToReveal);

    const etymologyIdx = html.indexOf("از پیشوند ent-");
    const meaningIdx = html.indexOf("تصمیم گرفتن، مشخص کردن");
    const imageIdx = html.indexOf("https://example.com/decision.jpg");
    const similarIdx = html.indexOf("تصمیم رسمی و قطعی گرفتن");

    expect(etymologyIdx).toBeGreaterThan(-1);
    expect(meaningIdx).toBeGreaterThan(etymologyIdx);
    expect(imageIdx).toBeGreaterThan(meaningIdx);
    expect(similarIdx).toBeGreaterThan(imageIdx);

    // Disabled sections stay hidden
    expect(html).not.toContain("برای انتخاب میان چند گزینه");
    expect(html).not.toContain("festlegen");
  });

  it("preserves exact Leitner grading controls in StudyActionButtons for Box 1, Boxes 2-4, and Box 5", () => {
    const onAction = vi.fn();

    const box1Html = renderToString(
      <LanguageProvider>
        <StudyActionButtons currentBox={1} intervals={INTERVALS} onAction={onAction} />
      </LanguageProvider>
    );
    expect(box1Html).toContain(fa.studySession.actionAgain);
    expect(box1Html).toContain(fa.studySession.actionNext);
    expect(box1Html).not.toContain(fa.studySession.actionReset);
    expect(box1Html).toContain("max-w-[400px]");

    const box3Html = renderToString(
      <LanguageProvider>
        <StudyActionButtons currentBox={3} intervals={INTERVALS} onAction={onAction} />
      </LanguageProvider>
    );
    expect(box3Html).toContain(fa.studySession.actionReset);
    expect(box3Html).toContain(fa.studySession.actionAgain);
    expect(box3Html).toContain(fa.studySession.actionNext);

    const box5Html = renderToString(
      <LanguageProvider>
        <StudyActionButtons currentBox={5} intervals={INTERVALS} onAction={onAction} />
      </LanguageProvider>
    );
    expect(box5Html).toContain(fa.studySession.actionReset);
    expect(box5Html).toContain(fa.studySession.actionAgain);
    expect(box5Html).toContain(fa.studySession.actionKeep);
  });
});
