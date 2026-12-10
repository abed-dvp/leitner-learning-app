import React from "react";
import { describe, it, expect, vi } from "vitest";
import { renderToString } from "react-dom/server";
import {
  BACK_SECTION_REGISTRY,
  isTransformedExampleApplicable,
  shouldShowSectionGenerateButton,
} from "./backSectionRegistry";
import { DEFAULT_TEMPLATE } from "../repositories";
import { FlashcardRenderer } from "../components/flashcard/FlashcardRenderer";
import { SectionRegeneratePreview } from "../components/flashcard/MissingSectionCard";
import { LanguageProvider } from "../context/LanguageContext";
import { GeminiService } from "../services/GeminiService";
import type { CardTemplate, Flashcard } from "../types";

const BASE_TEMPLATE: CardTemplate = {
  ...DEFAULT_TEMPLATE,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

function makeCard(overrides: Partial<Flashcard> = {}): Flashcard {
  return {
    id: "card-1",
    learningLanguage: "de",
    explanationLanguage: "fa",
    term: "ausfallen",
    canonicalForm: "ausfallen",
    partOfSpeech: "Verb",
    primaryMeaning: "لغو شدن، برگزار نشدن",
    secondaryMeaning: "to be canceled",
    synonym: "absagen",
    exampleFull: "Wegen des Sturms fällt unser Flug aus.",
    exampleCloze: "Wegen des Sturms … unser Flug.",
    exampleTranslation: "به خاطر طوفان پرواز ما لغو می‌شود.",
    transformedExample: "Wegen des Sturms ist unser Flug ausgefallen.",
    transformedExampleTranslation: "به خاطر طوفان پرواز ما لغو شده است.",
    grammar: {
      kind: "verb",
      infinitive: "ausfallen",
      auxiliary: "sein",
      participleII: "ausgefallen",
      usesSeinInPerfect: true,
      separable: true,
    },
    similarWords: [
      { word: "absagen", difference: "توسط فردی به صورت عمدی لغو شدن" },
    ],
    explanation: "برای رویدادها یا وسایل فنی که لغو یا از کار می‌افتند به کار می‌رود.",
    etymology: null,
    nuance: null,
    memoryImageUrl: "https://example.com/existing-image.jpg",
    templateId: "default",
    templateVersion: 1,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    starred: true,
    ...overrides,
  };
}

function renderCardHtml(card: Flashcard, template: CardTemplate = BASE_TEMPLATE): string {
  return renderToString(
    <LanguageProvider>
      <FlashcardRenderer
        card={card}
        template={template}
        displayMode="both"
        frontMode="word"
        showAudio={false}
      />
    </LanguageProvider>
  );
}

describe("Wortherkunft & Universal Missing-Content Generation", () => {
  it("DEFAULT_TEMPLATE includes Wortherkunft ('etymology') and Perfekt / Plural Example ('transformedExample') as configurable Back Sections", () => {
    const sec = DEFAULT_TEMPLATE.backSections.find((s) => s.key === "etymology");
    expect(sec).toBeDefined();
    expect(sec?.labelFa).toBe("ریشه و داستان واژه");
    expect(sec?.visible).toBe(true);

    const transSec = DEFAULT_TEMPLATE.backSections.find((s) => s.key === "transformedExample");
    expect(transSec).toBeDefined();
    expect(transSec?.labelFa).toBe("مثال گذشته / جمع");
    expect(transSec?.visible).toBe(true);
  });

  it("AT1: Old verb without Partizip II shows Generate button when 'perfekt' is enabled", () => {
    const oldVerb = makeCard({
      term: "liefern",
      canonicalForm: "liefern",
      partOfSpeech: "Verb",
      grammar: {
        kind: "verb",
        infinitive: "liefern",
        auxiliary: "haben",
        participleII: "",
        usesSeinInPerfect: false,
      },
    });

    expect(shouldShowSectionGenerateButton("perfekt", oldVerb, true)).toBe(true);
    const html = renderCardHtml(oldVerb);
    expect(html).toContain('data-testid="generate-section-btn-perfekt"');
    // Must not duplicate a second Generate button inside grammar when perfekt is visible
    expect(html).not.toContain('data-testid="generate-section-btn-grammar"');
  });

  it("AT2: Old noun without plural shows Generate button when applicable, and handles Singularetantum (noPlural) without inventing a plural", () => {
    const oldNoun = makeCard({
      term: "Engpass",
      canonicalForm: "der Engpass",
      partOfSpeech: "Nomen",
      grammar: {
        kind: "noun",
        article: "der",
        gender: "m",
        plural: "",
        pluralArticle: "die",
        pluralUsesUmlaut: false,
      },
    });

    expect(shouldShowSectionGenerateButton("grammar", oldNoun, true)).toBe(true);
    const htmlMissing = renderCardHtml(oldNoun);
    expect(htmlMissing).toContain('data-testid="generate-section-btn-grammar"');

    // After generating a Singularetantum resolution (noPlural: true), no fake plural is invented and Generate button disappears
    const singularetantumNoun = BACK_SECTION_REGISTRY.grammar.applyGeneratedPatch(
      makeCard({
        term: "Obst",
        canonicalForm: "das Obst",
        partOfSpeech: "Nomen",
        grammar: {
          kind: "noun",
          article: "das",
          gender: "n",
          plural: null,
        },
      }),
      {
        grammar: {
          kind: "noun",
          article: "das",
          gender: "n",
          plural: null,
          pluralArticle: null,
          pluralUsesUmlaut: false,
          noPlural: true,
        },
      }
    );

    expect(singularetantumNoun.grammar.kind).toBe("noun");
    if (singularetantumNoun.grammar.kind === "noun") {
      expect(singularetantumNoun.grammar.plural).toBeNull();
      expect(singularetantumNoun.grammar.noPlural).toBe(true);
    }
    expect(shouldShowSectionGenerateButton("grammar", singularetantumNoun, true)).toBe(false);
    const htmlResolved = renderCardHtml(singularetantumNoun);
    expect(htmlResolved).not.toContain('data-testid="generate-section-btn-grammar"');
    expect(htmlResolved).toContain("بدون جمع");
  });

  it("AT3: Old card without Wortherkunft shows Generate button when enabled", () => {
    const oldCard = makeCard({ etymology: null });
    expect(shouldShowSectionGenerateButton("etymology", oldCard, true)).toBe(true);

    const html = renderCardHtml(oldCard);
    expect(html).toContain('data-testid="missing-section-etymology"');
    expect(html).toContain('data-testid="generate-section-btn-etymology"');
    expect(html).toContain("ریشه و داستان واژه");
    expect(html).toContain("تولید");
  });

  it("AT4: Applying a generated section patch updates ONLY the selected section and preserves all unrelated fields", () => {
    const original = makeCard({
      etymology: null,
      primaryMeaning: "تحویل دادن، فرستادن کالا",
      explanation: "معمولاً برای تحویل کالا توسط شرکت حمل‌ونقل به کار می‌رود.",
      memoryImageUrl: "https://example.com/my-custom-img.png",
    });

    const etymologyText =
      "Zuschlag با Schlag به معنی «ضربه» ارتباط دارد. در حراج‌های سنتی، ضربه چکش نشان‌دهنده نهایی‌شدن فروش بود.";

    const patched = BACK_SECTION_REGISTRY.etymology.applyGeneratedPatch(original, {
      etymology: etymologyText,
      // Even if stray fields were passed, etymology descriptor MUST ignore them
      explanation: "SHOULD NOT OVERWRITE",
      synonym: "SHOULD NOT OVERWRITE",
    });

    expect(patched.etymology).toBe(etymologyText);
    expect(patched.primaryMeaning).toBe(original.primaryMeaning);
    expect(patched.explanation).toBe(original.explanation);
    expect(patched.synonym).toBe(original.synonym);
    expect(patched.exampleFull).toBe(original.exampleFull);
    expect(patched.grammar).toEqual(original.grammar);
    expect(patched.memoryImageUrl).toBe(original.memoryImageUrl);
    expect(patched.starred).toBe(true);
  });

  it("AT5: Reopening a card with saved section content displays it immediately with NO Generate button and NO automatic API calls", () => {
    const genSpy = vi.spyOn(GeminiService, "generateMissingSection");

    const savedCard = makeCard({
      etymology:
        "Zuschlag با Schlag به معنی «ضربه» ارتباط دارد. در حراج‌های سنتی، ضربه چکش نشان‌دهنده نهایی‌شدن فروش بود.",
    });

    const html = renderCardHtml(savedCard);
    expect(html).toContain("Zuschlag با Schlag به معنی «ضربه» ارتباط دارد.");
    expect(html).not.toContain('data-testid="generate-section-btn-etymology"');
    expect(html).not.toContain('data-testid="generate-section-btn-perfekt"');
    expect(genSpy).not.toHaveBeenCalled();

    genSpy.mockRestore();
  });

  it("AT6: Disabling a section hides both its content and Generate button without deleting saved data", () => {
    const cardWithEtymology = makeCard({
      etymology: "ریشه ذخیره‌شده برای آزمایش مخفی‌سازی بخش.",
    });
    const cardWithoutEtymology = makeCard({ etymology: null });

    const hiddenTemplate: CardTemplate = {
      ...BASE_TEMPLATE,
      backSections: BASE_TEMPLATE.backSections.map((s) =>
        s.key === "etymology" ? { ...s, visible: false } : s
      ),
    };

    const htmlSavedHidden = renderCardHtml(cardWithEtymology, hiddenTemplate);
    expect(htmlSavedHidden).not.toContain("ریشه ذخیره‌شده برای آزمایش مخفی‌سازی بخش.");
    expect(htmlSavedHidden).not.toContain('data-testid="generate-section-btn-etymology"');
    // Saved card object data remains completely intact
    expect(cardWithEtymology.etymology).toBe("ریشه ذخیره‌شده برای آزمایش مخفی‌سازی بخش.");

    const htmlEmptyHidden = renderCardHtml(cardWithoutEtymology, hiddenTemplate);
    expect(htmlEmptyHidden).not.toContain('data-testid="generate-section-btn-etymology"');
    expect(shouldShowSectionGenerateButton("etymology", cardWithoutEtymology, false)).toBe(false);
  });

  it("AT7: Non-applicable grammatical sections never show Generate buttons and never apply invalid forms", () => {
    const nounCard = makeCard({
      term: "Haus",
      canonicalForm: "das Haus",
      partOfSpeech: "Nomen",
      grammar: {
        kind: "noun",
        article: "das",
        gender: "n",
        plural: "Häuser",
        pluralArticle: "die",
        pluralUsesUmlaut: true,
      },
    });

    const adverbCard = makeCard({
      term: "trotzdem",
      canonicalForm: "trotzdem",
      partOfSpeech: "Adverb",
      grammar: {
        kind: "other",
        details: "Adverb",
      },
    });

    // Perfekt is NOT applicable to nouns or adverbs
    expect(shouldShowSectionGenerateButton("perfekt", nounCard, true)).toBe(false);
    expect(shouldShowSectionGenerateButton("perfekt", adverbCard, true)).toBe(false);
    // Grammar generation is NOT applicable to adverbs
    expect(shouldShowSectionGenerateButton("grammar", adverbCard, true)).toBe(false);

    const nounHtml = renderCardHtml(nounCard);
    expect(nounHtml).not.toContain('data-testid="generate-section-btn-perfekt"');

    const adverbHtml = renderCardHtml(adverbCard);
    expect(adverbHtml).not.toContain('data-testid="generate-section-btn-perfekt"');
    expect(adverbHtml).not.toContain('data-testid="generate-section-btn-grammar"');

    // Attempting to apply a verb patch to a noun must be a no-op
    const unchangedNoun = BACK_SECTION_REGISTRY.perfekt.applyGeneratedPatch(nounCard, {
      grammar: { kind: "verb", auxiliary: "haben", participleII: "gehaust" },
    });
    expect(unchangedNoun.grammar).toEqual(nounCard.grammar);
  });

  it("AT8: Existing saved fields continue displaying properly alongside Wortherkunft", () => {
    const completeCard = makeCard({
      etymology: "این فعل از پیشوند aus و ریشه fallen تشکیل شده است.",
    });

    const html = renderCardHtml(completeCard);
    expect(html).toContain("ausfallen");
    expect(html).toContain("لغو شدن، برگزار نشدن");
    expect(html).toContain("ist ausgefallen");
    expect(html).toContain("absagen");
    expect(html.replace(/<[^>]+>/g, "")).toContain("Wegen des Sturms fällt unser Flug aus.");
    expect(html).toContain('data-target-highlight="true" class="text-example-highlight">fällt</span>');
    expect(html).toContain('data-target-highlight="true" class="text-example-highlight">aus</span>');
    expect(html).toContain("این فعل از پیشوند aus و ریشه fallen تشکیل شده است.");
    expect(html).toContain("https://example.com/existing-image.jpg");
  });

  it("Shows inline Regenerate buttons for populated Wortherkunft and Usage Explanation sections (and Generate when missing), hiding them when section is disabled", () => {
    const populatedCard = makeCard({
      explanation: "برای رویدادها یا دستگاه‌های فنی که لغو یا از کار می‌افتند استفاده می‌شود.",
      etymology: "این فعل از پیشوند aus و ریشه fallen تشکیل شده است.",
    });

    const htmlPopulated = renderCardHtml(populatedCard);
    expect(htmlPopulated).toContain('data-testid="regenerate-section-btn-explanation"');
    expect(htmlPopulated).toContain('data-testid="regenerate-section-btn-etymology"');
    expect(htmlPopulated).not.toContain('data-testid="generate-section-btn-explanation"');
    expect(htmlPopulated).not.toContain('data-testid="generate-section-btn-etymology"');

    // When content is missing, show Generate button instead of Regenerate button
    const missingBoth = makeCard({ explanation: "", etymology: null });
    const htmlMissing = renderCardHtml(missingBoth);
    expect(htmlMissing).toContain('data-testid="generate-section-btn-explanation"');
    expect(htmlMissing).toContain('data-testid="generate-section-btn-etymology"');
    expect(htmlMissing).not.toContain('data-testid="regenerate-section-btn-explanation"');
    expect(htmlMissing).not.toContain('data-testid="regenerate-section-btn-etymology"');

    // When sections are disabled in Template Settings, hide both content and Regenerate buttons
    const disabledTemplate: CardTemplate = {
      ...BASE_TEMPLATE,
      backSections: BASE_TEMPLATE.backSections.map((s) =>
        s.key === "explanation" || s.key === "etymology" ? { ...s, visible: false } : s
      ),
    };
    const htmlDisabled = renderCardHtml(populatedCard, disabledTemplate);
    expect(htmlDisabled).not.toContain('data-testid="regenerate-section-btn-explanation"');
    expect(htmlDisabled).not.toContain('data-testid="regenerate-section-btn-etymology"');
  });

  it("Renders SectionRegeneratePreview with Accept, Try Again, and Cancel options", () => {
    const onAccept = vi.fn();
    const onTryAgain = vi.fn();
    const onCancel = vi.fn();

    const previewHtml = renderToString(
      <LanguageProvider>
        <SectionRegeneratePreview
          sectionKey="etymology"
          previewText="نسخه جدید پیشنهادشده برای ریشه و داستان واژه."
          isRegenerating={false}
          onAccept={onAccept}
          onTryAgain={onTryAgain}
          onCancel={onCancel}
        />
      </LanguageProvider>
    );

    expect(previewHtml).toContain('data-testid="regenerate-preview-etymology"');
    expect(previewHtml).toContain("نسخه جدید پیشنهادشده برای ریشه و داستان واژه.");
    expect(previewHtml).toContain('data-testid="accept-regenerate-etymology"');
    expect(previewHtml).toContain('data-testid="try-again-regenerate-etymology"');
    expect(previewHtml).toContain('data-testid="cancel-regenerate-etymology"');
    expect(previewHtml).toContain("پذیرفتن");
    expect(previewHtml).toContain("تلاش مجدد");
    expect(previewHtml).toContain("انصراف");
  });

  it("AT9: Perfekt / Plural Example ('transformedExample') renders for verbs and countable nouns with teal target-word highlighting, shows Generate button when missing, and hides for adjectives / noPlural nouns", () => {
    // 1. Verb with transformedExample (Perfekt)
    const verbCard = makeCard({
      term: "zertreten",
      canonicalForm: "zertreten",
      partOfSpeech: "Verb",
      exampleFull: "Das Kind zertritt versehentlich die Blumen.",
      transformedExample: "Das Kind hat versehentlich die Blumen zertreten.",
      transformedExampleTranslation: "کودک سهواً گل‌ها را له کرده است.",
      grammar: {
        kind: "verb",
        infinitive: "zertreten",
        auxiliary: "haben",
        participleII: "zertreten",
        usesSeinInPerfect: false,
        separable: false,
      },
    });
    expect(isTransformedExampleApplicable(verbCard)).toBe(true);
    const verbHtml = renderCardHtml(verbCard);
    expect(verbHtml).toContain('data-testid="back-section-transformedExample"');
    expect(verbHtml).toContain("مثال گذشته (PERFEKT)");
    expect(verbHtml).toContain(
      'Das Kind hat versehentlich die Blumen <span data-target-highlight="true" class="text-example-highlight">zertreten</span>.'
    );
    expect(verbHtml).toContain("کودک سهواً گل‌ها را له کرده است.");

    // 2. Countable Noun with transformedExample (Plural)
    const nounCard = makeCard({
      term: "Blume",
      canonicalForm: "die Blume",
      partOfSpeech: "Nomen",
      exampleFull: "Die Blume wächst im Garten.",
      transformedExample: "Die Blumen wachsen im Garten.",
      transformedExampleTranslation: "گل‌ها در باغ رشد می‌کنند.",
      grammar: {
        kind: "noun",
        article: "die",
        gender: "f",
        plural: "Blumen",
        pluralArticle: "die",
        pluralUsesUmlaut: false,
      },
    });
    expect(isTransformedExampleApplicable(nounCard)).toBe(true);
    const nounHtml = renderCardHtml(nounCard);
    expect(nounHtml).toContain('data-testid="back-section-transformedExample"');
    expect(nounHtml).toContain("مثال جمع (PLURAL)");
    expect(nounHtml).toContain(
      'Die <span data-target-highlight="true" class="text-example-highlight">Blumen</span> wachsen im Garten.'
    );

    // 3. Old verb without transformedExample shows on-demand Generate button
    const oldVerb = makeCard({
      transformedExample: null,
      transformedExampleTranslation: null,
    });
    expect(shouldShowSectionGenerateButton("transformedExample", oldVerb, true)).toBe(true);
    const oldVerbHtml = renderCardHtml(oldVerb);
    expect(oldVerbHtml).toContain('data-testid="generate-section-btn-transformedExample"');

    // 4. Singularetantum noun (noPlural: true) and adjective do NOT show transformedExample
    const noPluralNoun = makeCard({
      term: "Obst",
      canonicalForm: "das Obst",
      partOfSpeech: "Nomen",
      transformedExample: null,
      grammar: {
        kind: "noun",
        article: "das",
        gender: "n",
        plural: null,
        noPlural: true,
      },
    });
    expect(isTransformedExampleApplicable(noPluralNoun)).toBe(false);
    expect(shouldShowSectionGenerateButton("transformedExample", noPluralNoun, true)).toBe(false);
    const noPluralHtml = renderCardHtml(noPluralNoun);
    expect(noPluralHtml).not.toContain('data-testid="back-section-transformedExample"');
    expect(noPluralHtml).not.toContain('data-testid="generate-section-btn-transformedExample"');

    const adjCard = makeCard({
      term: "schädlich",
      canonicalForm: "schädlich",
      partOfSpeech: "Adjektiv",
      transformedExample: null,
      grammar: { kind: "adjective" },
    });
    expect(isTransformedExampleApplicable(adjCard)).toBe(false);
    expect(renderCardHtml(adjCard)).not.toContain('data-testid="generate-section-btn-transformedExample"');

    // 5. Synchronization: updating main example via BACK_SECTION_REGISTRY.example updates or clears transformedExample
    const syncedCard = BACK_SECTION_REGISTRY.example.applyGeneratedPatch(verbCard, {
      exampleFull: "Er zertritt die Dose.",
      exampleCloze: "Er […] die Dose.",
      exampleTranslation: "او قوطی را له می‌کند.",
      transformedExample: "Er hat die Dose zertreten.",
      transformedExampleTranslation: "او قوطی را له کرده است.",
    });
    expect(syncedCard.exampleFull).toBe("Er zertritt die Dose.");
    expect(syncedCard.transformedExample).toBe("Er hat die Dose zertreten.");
    expect(syncedCard.transformedExampleTranslation).toBe("او قوطی را له کرده است.");
  });
});
