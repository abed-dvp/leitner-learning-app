import { describe, it, expect } from "vitest";
import React from "react";
import { renderToString } from "react-dom/server";
import { ClickablePersianMeanings } from "./ClickablePersianMeanings";
import { FlashcardRenderer } from "./FlashcardRenderer";
import { DEFAULT_TEMPLATE } from "../../repositories";
import { fa } from "../../locales/fa";
import { en } from "../../locales/en";
import { de } from "../../locales/de";
import type { Flashcard } from "../../types";

const SAMPLE_CARD: Flashcard = {
  id: "card-liefern",
  learningLanguage: "de",
  explanationLanguage: "fa",
  term: "liefern",
  canonicalForm: "liefern",
  partOfSpeech: "Verb",
  primaryMeaning: "تحویل دادن، فرستادن کالا به مقصد مورد نظر",
  synonym: "zustellen",
  exampleFull: "Der Kurier liefert das Paket pünktlich.",
  exampleCloze: "Der Kurier [...] das Paket pünktlich.",
  exampleTranslation: "پیک بسته را به موقع تحویل می‌دهد.",
  grammar: {
    kind: "verb",
    infinitive: "liefern",
    auxiliary: "haben",
    participleII: "geliefert",
    usesSeinInPerfect: false,
    separable: false,
  },
  similarWords: [],
  explanation: "برای تحویل کالا یا خدمات به کار می‌رود.",
  templateId: "default-german-template",
  templateVersion: 1,
  createdAt: "2026-03-01T10:00:00.000Z",
  updatedAt: "2026-03-01T10:00:00.000Z",
};

describe("ClickablePersianMeanings & FlashcardRenderer integration", () => {
  it("renders each individual Persian meaning as a clickable button while keeping original separator and zero idle menu", () => {
    const html = renderToString(
      <ClickablePersianMeanings
        value="تحویل دادن، فرستادن کالا به مقصد مورد نظر"
        onUpdate={() => {}}
      />
    );

    expect(html).toContain('role="button"');
    expect(html).toContain("تحویل دادن");
    expect(html).toContain("فرستادن کالا به مقصد مورد نظر");
    expect(html).toContain("، ");
    // Contextual delete menu and undo strip must NOT appear before interaction
    expect(html).not.toContain(fa.flashcardLabels.deleteThisMeaning);
    expect(html).not.toContain(fa.flashcardLabels.undo);
  });

  it("renders plain text when disabled (e.g. TemplateEditor sample card)", () => {
    const html = renderToString(
      <ClickablePersianMeanings
        value="تحویل دادن، فرستادن کالا به مقصد مورد نظر"
        disabled={true}
        onUpdate={() => {}}
      />
    );

    expect(html).toBe("تحویل دادن، فرستادن کالا به مقصد مورد نظر");
    expect(html).not.toContain('role="button"');
  });

  it("renders clickable meanings on both Cloze front and Back primaryMeaning in FlashcardRenderer", () => {
    const html = renderToString(
      <FlashcardRenderer
        card={SAMPLE_CARD}
        template={DEFAULT_TEMPLATE}
        displayMode="both"
        frontMode="cloze"
      />
    );

    // Both front cloze meaning and back primaryMeaning mount ClickablePersianMeanings
    const matches = html.match(/data-meaning-text=/g) || [];
    expect(matches.length).toBe(2);
    expect(html).toContain("تحویل دادن");
    expect(html).toContain("فرستادن کالا به مقصد مورد نظر");
  });

  it("provides localized UI strings in Persian, English, and German", () => {
    expect(fa.flashcardLabels.deleteThisMeaning).toBe("حذف این معنی");
    expect(fa.flashcardLabels.cannotDeleteLastMeaning).toBeTruthy();
    expect(fa.flashcardLabels.meaningDeleted).toBeTruthy();
    expect(fa.flashcardLabels.undo).toBeTruthy();

    expect(en.flashcardLabels.deleteThisMeaning).toBe("Delete this meaning");
    expect(en.flashcardLabels.cannotDeleteLastMeaning).toBeTruthy();
    expect(en.flashcardLabels.meaningDeleted).toBeTruthy();
    expect(en.flashcardLabels.undo).toBeTruthy();

    expect(de.flashcardLabels.deleteThisMeaning).toBe("Diese Bedeutung löschen");
    expect(de.flashcardLabels.cannotDeleteLastMeaning).toBeTruthy();
    expect(de.flashcardLabels.meaningDeleted).toBeTruthy();
    expect(de.flashcardLabels.undo).toBeTruthy();
  });
});
