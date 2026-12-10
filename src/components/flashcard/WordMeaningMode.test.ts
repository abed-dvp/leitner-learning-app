import { describe, it, expect } from "vitest";
import React from "react";
import { renderToString } from "react-dom/server";
import { FlashcardRenderer } from "./FlashcardRenderer";
import { DEFAULT_TEMPLATE } from "../../repositories";
import type { Flashcard } from "../../types";

const TEST_CARD_AUSFALLEN: Flashcard = {
  id: "card-ausfallen",
  learningLanguage: "de",
  explanationLanguage: "fa",
  term: "ausfallen",
  canonicalForm: "ausfallen",
  partOfSpeech: "Verb",
  primaryMeaning: "لغو شدن، برگزار نشدن، کار نکردن",
  synonym: "abgesagt werden",
  exampleFull: "Der Unterricht muss heute leider ausfallen.",
  exampleCloze: "Der Unterricht muss heute leider [...] .",
  exampleTranslation: "کلاس درس امروز متأسفانه باید لغو شود.",
  grammar: {
    kind: "verb",
    infinitive: "ausfallen",
    auxiliary: "sein",
    participleII: "ausgefallen",
    usesSeinInPerfect: true,
    separable: true,
  },
  similarWords: [
    { word: "absagen", difference: "لغو کردن توسط یک شخص فاعل" },
  ],
  explanation: "فعل ناگذر که با sein صرف می‌شود و برای جلسات، پروازها و دستگاه‌ها کاربرد دارد.",
  templateId: "default-german-template",
  templateVersion: 1,
  createdAt: "2026-03-01T10:00:00.000Z",
  updatedAt: "2026-03-01T10:00:00.000Z",
};

const TEST_CARD_NACHSCHAUEN: Flashcard = {
  id: "card-nachschauen",
  learningLanguage: "de",
  explanationLanguage: "fa",
  term: "nachschauen",
  canonicalForm: "nachschauen",
  partOfSpeech: "Verb",
  primaryMeaning: "چک کردن، نگاه انداختن، بررسی کردن",
  synonym: "nachsehen, überprüfen",
  exampleFull: "Ich muss im Wörterbuch nachschauen.",
  exampleCloze: "Ich muss im Wörterbuch [...] .",
  exampleTranslation: "باید در فرهنگ لغت نگاه بیندازم.",
  grammar: {
    kind: "verb",
    infinitive: "nachschauen",
    auxiliary: "haben",
    participleII: "nachgeschaut",
    usesSeinInPerfect: false,
    separable: true,
  },
  similarWords: [],
  explanation: "فعل پیشوندی جداشدنی برای وارسی و چک کردن یک موضوع.",
  templateId: "default-german-template",
  templateVersion: 1,
  createdAt: "2026-03-01T10:00:00.000Z",
  updatedAt: "2026-03-01T10:00:00.000Z",
};

describe("FlashcardRenderer - Word (Persian) Front Mode", () => {
  it("Front renders German word and 'معنی‌اش می‌شود: ...؟' but HIDES Persian meaning before reveal", () => {
    const html = renderToString(
      React.createElement(FlashcardRenderer, {
        card: TEST_CARD_AUSFALLEN,
        template: DEFAULT_TEMPLATE,
        displayMode: "study",
        isRevealed: false,
        frontMode: "word-meaning",
      })
    );

    // German word rendered
    expect(html).toContain("ausfallen");
    // German word has dir=ltr inside bdi
    expect(html).toContain("dir=\"ltr\"");
    // Persian prompt rendered
    expect(html).toContain("معنی‌اش می‌شود: ...؟");
    // Actual primary meaning MUST NOT be present before reveal
    expect(html).not.toContain("لغو شدن، برگزار نشدن، کار نکردن");
  });

  it("Front renders 'nachschauen' with prompt and hides meaning before reveal", () => {
    const html = renderToString(
      React.createElement(FlashcardRenderer, {
        card: TEST_CARD_NACHSCHAUEN,
        template: DEFAULT_TEMPLATE,
        displayMode: "study",
        isRevealed: false,
        frontMode: "word-meaning",
      })
    );

    expect(html).toContain("nachschauen");
    expect(html).toContain("معنی‌اش می‌شود: ...؟");
    expect(html).not.toContain("چک کردن، نگاه انداختن، بررسی کردن");
  });

  it("Front renders complete German example sentence below the prompt before reveal in Word (Persian) mode with speaker button", () => {
    const html = renderToString(
      React.createElement(FlashcardRenderer, {
        card: TEST_CARD_AUSFALLEN,
        template: DEFAULT_TEMPLATE,
        displayMode: "study",
        isRevealed: false,
        frontMode: "word-meaning",
        showAudio: true,
      })
    );

    // Complete German example sentence is present on Front with target word highlighted
    expect(html.replace(/<[^>]+>/g, "")).toContain("Der Unterricht muss heute leider ausfallen.");
    expect(html).toContain('data-target-highlight="true" class="text-example-highlight">ausfallen</span>');
    // Speaker button for the example sentence is rendered
    expect(html).toContain("aria-label=\"جمله نمونه (Präsens)\"");
    // Persian sentence translation MUST NOT be on Front
    expect(html).not.toContain("کلاس درس امروز متأسفانه باید لغو شود.");
    // Persian meaning MUST NOT be on Front
    expect(html).not.toContain("لغو شدن، برگزار نشدن، کار نکردن");
  });

  it("Front renders German word and complete German example sentence with speaker button in Word mode", () => {
    const html = renderToString(
      React.createElement(FlashcardRenderer, {
        card: TEST_CARD_AUSFALLEN,
        template: DEFAULT_TEMPLATE,
        displayMode: "study",
        isRevealed: false,
        frontMode: "word",
        showAudio: true,
      })
    );

    // German word rendered
    expect(html).toContain("ausfallen");
    // Complete German example sentence rendered with target word highlighted
    expect(html.replace(/<[^>]+>/g, "")).toContain("Der Unterricht muss heute leider ausfallen.");
    expect(html).toContain('data-target-highlight="true" class="text-example-highlight">ausfallen</span>');
    // Speaker button for example sentence rendered
    expect(html).toContain("aria-label=\"جمله نمونه (Präsens)\"");
    // Speaker button for canonical form word rendered
    expect(html).toContain("aria-label=\"پخش تلفظ\"");
    // No cloze or hidden words
    expect(html).not.toContain("[...]");
    // Neither Persian translation nor meaning present on Front
    expect(html).not.toContain("کلاس درس امروز متأسفانه باید لغو شود.");
    expect(html).not.toContain("لغو شدن، برگزار نشدن، کار نکردن");
  });

  it("Front gracefully omits example and example speaker button if exampleFull is missing", () => {
    const cardWithoutExample = {
      ...TEST_CARD_AUSFALLEN,
      exampleFull: "",
    };
    const html = renderToString(
      React.createElement(FlashcardRenderer, {
        card: cardWithoutExample,
        template: DEFAULT_TEMPLATE,
        displayMode: "study",
        isRevealed: false,
        frontMode: "word",
        showAudio: true,
      })
    );

    expect(html).toContain("ausfallen");
    expect(html).toContain("فعل");
    expect(html).not.toContain("Der Unterricht");
    // Only 1 audio button for the word, none for example
    expect(html).not.toContain("aria-label=\"جمله نمونه (Präsens)\"");
  });

  it("Back renders standard full card with Persian meaning, grammar, examples, and synonyms upon reveal", () => {
    const html = renderToString(
      React.createElement(FlashcardRenderer, {
        card: TEST_CARD_AUSFALLEN,
        template: DEFAULT_TEMPLATE,
        displayMode: "study",
        isRevealed: true,
        frontMode: "word-meaning",
      })
    );

    // Front prompt remains at top
    expect(html).toContain("ausfallen");
    expect(html).toContain("معنی‌اش می‌شود: ...؟");

    // Standard Back sections are rendered in full
    expect(html).toContain("لغو شدن، برگزار نشدن، کار نکردن");
    expect(html.replace(/<[^>]+>/g, "")).toContain("Der Unterricht muss heute leider ausfallen.");
    expect(html).toContain('data-target-highlight="true" class="text-example-highlight">ausfallen</span>');
    expect(html).toContain("کلاس درس امروز متأسفانه باید لغو شود.");
    expect(html).toContain("abgesagt werden");
    expect(html).toContain("ist ausgefallen");
    expect(html).toContain("absagen");
  });

  it("Front renders red special grammar indicator for ausfallen (sein verb) on Front without revealing Perfekt form", () => {
    const html = renderToString(
      React.createElement(FlashcardRenderer, {
        card: TEST_CARD_AUSFALLEN,
        template: DEFAULT_TEMPLATE,
        displayMode: "study",
        isRevealed: false,
        frontMode: "word",
      })
    );

    // Indicator rendered
    expect(html).toContain("bg-rose-500");
    expect(html).toContain("صرف پرفکت با فعل کمکی sein");
    // Actual Partizip II / Perfekt form NOT revealed on Front
    expect(html).not.toContain("ausgefallen");
  });

  it("Front does NOT render red special grammar indicator for regular weak verb nachschauen", () => {
    const html = renderToString(
      React.createElement(FlashcardRenderer, {
        card: TEST_CARD_NACHSCHAUEN,
        template: DEFAULT_TEMPLATE,
        displayMode: "study",
        isRevealed: false,
        frontMode: "word",
      })
    );

    // Indicator not present
    expect(html).not.toContain("bg-rose-500");
  });

  it("applies improved readability styling (17px, font-medium, high-contrast, 1.5 line height, natural wrapping) to front German example in both Word and Word (Persian) modes", () => {
    for (const mode of ["word", "word-meaning"] as const) {
      const html = renderToString(
        React.createElement(FlashcardRenderer, {
          card: TEST_CARD_AUSFALLEN,
          template: DEFAULT_TEMPLATE,
          displayMode: "front",
          frontMode: mode,
          showAudio: true,
        })
      );

      expect(html).toContain(
        'class="font-body-md text-[17px] font-medium text-on-surface/90 dark:text-on-surface/95 leading-[1.5] break-words whitespace-normal flex-1 min-w-0"'
      );
      expect(html.replace(/<[^>]+>/g, "")).toContain("Der Unterricht muss heute leider ausfallen.");
      expect(html).toContain('data-target-highlight="true" class="text-example-highlight">ausfallen</span>');
      expect(html).not.toContain("text-[11.5px] font-normal text-secondary");
    }
  });
});


