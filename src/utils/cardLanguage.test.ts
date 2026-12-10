import { describe, it, expect } from "vitest";
import {
  areEquivalentMeanings,
  getOutputLanguagePromptName,
  isCardOutputRTL,
  normalizeOutputLanguage,
  normalizeTTSLanguage,
  resolveCardOutputLanguage,
  resolveGlobalOutputLanguage,
} from "./cardLanguage";
import { DEFAULT_SETTINGS } from "../repositories";
import type { AppSettings } from "../types";

describe("cardLanguage utilities", () => {
  it("defaults global flashcard output language to Persian ('fa') independently of appLanguage", () => {
    expect(DEFAULT_SETTINGS.languages.flashcardOutputLanguage).toBe("fa");
    expect(resolveGlobalOutputLanguage(undefined)).toBe("fa");
    const enUiFaOut: AppSettings = {
      ...DEFAULT_SETTINGS,
      languages: {
        ...DEFAULT_SETTINGS.languages,
        appLanguage: "en",
        flashcardOutputLanguage: "fa",
      },
    };
    expect(resolveGlobalOutputLanguage(enUiFaOut)).toBe("fa");

    const deUiEnOut: AppSettings = {
      ...DEFAULT_SETTINGS,
      languages: {
        ...DEFAULT_SETTINGS.languages,
        appLanguage: "de",
        flashcardOutputLanguage: "en",
      },
    };
    expect(resolveGlobalOutputLanguage(deUiEnOut)).toBe("en");

    const faUiEnOut: AppSettings = {
      ...DEFAULT_SETTINGS,
      languages: {
        ...DEFAULT_SETTINGS.languages,
        appLanguage: "fa",
        flashcardOutputLanguage: "en",
      },
    };
    expect(resolveGlobalOutputLanguage(faUiEnOut)).toBe("en");
  });

  it("resolves per-card outputLanguage explicitly and falls back safely for legacy cards", () => {
    // Explicit outputLanguage always wins
    expect(
      resolveCardOutputLanguage({
        outputLanguage: "en",
        explanationLanguage: "fa",
        primaryMeaning: "to postpone",
      })
    ).toBe("en");

    expect(
      resolveCardOutputLanguage({
        outputLanguage: "fa",
        explanationLanguage: "en",
        primaryMeaning: "به تعویق انداختن",
      })
    ).toBe("fa");

    // Legacy cards without outputLanguage
    expect(
      resolveCardOutputLanguage({
        explanationLanguage: "fa",
        primaryMeaning: "لغو شدن",
        explanation: "برای پرواز یا قرار ملاقات به کار می‌رود.",
      })
    ).toBe("fa");

    expect(
      resolveCardOutputLanguage({
        explanationLanguage: "en",
        primaryMeaning: "to cancel",
      })
    ).toBe("en");

    // Missing metadata + Persian text -> safe default "fa"
    expect(
      resolveCardOutputLanguage({
        primaryMeaning: "تحویل دادن",
        exampleTranslation: "پیک بسته را تحویل می‌دهد.",
      })
    ).toBe("fa");

    // Missing metadata + empty/ambiguous -> safe default "fa"
    expect(resolveCardOutputLanguage({})).toBe("fa");
    expect(resolveCardOutputLanguage(null)).toBe("fa");
  });

  it("computes RTL direction per card", () => {
    expect(isCardOutputRTL({ outputLanguage: "fa" })).toBe(true);
    expect(isCardOutputRTL({ outputLanguage: "en" })).toBe(false);
    expect(isCardOutputRTL({ primaryMeaning: "خانه" })).toBe(true);
  });

  it("normalizes TTS language accurately for de, fa, and en without crossing Persian and English", () => {
    expect(normalizeTTSLanguage("de", "Der Zug fällt aus.")).toBe("de");
    expect(normalizeTTSLanguage("de-DE", "ausfallen")).toBe("de");
    expect(normalizeTTSLanguage("fa", "لغو شدن")).toBe("fa");
    expect(normalizeTTSLanguage("fa-IR", "قطار لغو می‌شود.")).toBe("fa");
    expect(normalizeTTSLanguage("en", "to cancel, to fail")).toBe("en");
    expect(normalizeTTSLanguage("en-US", "The train is canceled.")).toBe("en");
    expect(normalizeTTSLanguage("English", "to deliver")).toBe("en");
    // Persian script guard: Persian text never gets routed to English or German
    expect(normalizeTTSLanguage("en", "لغو شدن")).toBe("fa");
    expect(normalizeTTSLanguage("de", "لغو شدن")).toBe("fa");
    // English explicit request stays English (never routed to Persian)
    expect(normalizeTTSLanguage("en", "postpone")).toBe("en");
  });

  it("normalizes output language strings and prompt names", () => {
    expect(normalizeOutputLanguage("fa")).toBe("fa");
    expect(normalizeOutputLanguage("Persian")).toBe("fa");
    expect(normalizeOutputLanguage("en")).toBe("en");
    expect(normalizeOutputLanguage("English")).toBe("en");
    expect(normalizeOutputLanguage("en-GB")).toBe("en");
    expect(normalizeOutputLanguage("unknown")).toBe("fa");

    expect(getOutputLanguagePromptName("fa")).toBe("Persian");
    expect(getOutputLanguagePromptName("en")).toBe("English");
  });

  it("detects equivalent meanings to avoid English primary/secondary duplication", () => {
    expect(areEquivalentMeanings("to deliver", "To deliver")).toBe(true);
    expect(areEquivalentMeanings("  to cancel  ", "to   cancel")).toBe(true);
    expect(areEquivalentMeanings("لغو شدن", "to cancel")).toBe(false);
    expect(areEquivalentMeanings("to deliver", null)).toBe(false);
  });
});
