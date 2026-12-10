import React from "react";
import { describe, it, expect, beforeEach, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { AudioSequenceBuilder } from "./AudioSequenceBuilder";
import { QuickReviewAudioSettingsModal } from "../quickReview/QuickReviewAudioSettingsModal";
import type {
  AppLanguage,
  AudioSequenceStep,
  QuickReviewAudioSettings,
} from "../../types";
import { fa } from "../../locales/fa";
import { en } from "../../locales/en";
import { de } from "../../locales/de";
import { formatDigits, getDirection, getTranslations } from "../../locales";

let testLang: AppLanguage = "fa";

vi.mock("../../context/LanguageContext", () => ({
  useLanguage: () => ({
    language: testLang,
    direction: getDirection(testLang),
    isRTL: testLang === "fa",
    t: getTranslations(testLang),
    setLanguage: vi.fn(),
    formatNumber: (n: number | string) => formatDigits(n, testLang),
    formatReviewDate: (d: string) => d,
  }),
}));

function renderWithLang(element: React.ReactElement, lang: AppLanguage = "fa") {
  testLang = lang;
  return renderToStaticMarkup(element);
}

describe("AudioSequenceBuilder & QuickReviewAudioSettingsModal UI", () => {
  beforeEach(() => {
    testLang = "fa";
  });

  it("1, 2 & 4. Renders enabled, disabled (dimmed), and duplicate steps in exact order with independent switches", () => {
    const steps: AudioSequenceStep[] = [
      { id: "w-1", type: "word", enabled: true },
      { id: "m-1", type: "persianMeaning", enabled: false },
      { id: "w-2", type: "word", enabled: true },
      { id: "ex-1", type: "germanExample", enabled: false },
    ];

    const html = renderWithLang(
      <AudioSequenceBuilder steps={steps} onChange={vi.fn()} requireAtLeastOne />,
      "fa"
    );

    expect(html).toContain('data-testid="audio-sequence-list"');
    expect(html).toContain(
      'data-step-id="w-1" data-step-type="word" data-step-enabled="true"'
    );
    expect(html).toContain(
      'data-step-id="m-1" data-step-type="persianMeaning" data-step-enabled="false"'
    );
    expect(html).toContain(
      'data-step-id="w-2" data-step-type="word" data-step-enabled="true"'
    );
    expect(html).toContain(
      'data-step-id="ex-1" data-step-type="germanExample" data-step-enabled="false"'
    );

    // Disabled rows are dimmed while keeping toggle + reorder + delete controls intact
    expect(html).toContain("opacity-55");
    expect(html).toContain('data-testid="audio-step-toggle-0" aria-checked="true"');
    expect(html).toContain('data-testid="audio-step-toggle-1" aria-checked="false"');
    expect(html).toContain('data-testid="audio-step-toggle-2" aria-checked="true"');
    expect(html).toContain('data-testid="audio-step-toggle-3" aria-checked="false"');
    expect(html).toContain('data-testid="audio-step-delete-2"');
    expect(html).toContain('data-testid="audio-step-move-up-0" disabled=""');
    expect(html).toContain('data-testid="audio-step-move-down-3" disabled=""');
    expect(html).toContain('data-testid="add-audio-step-trigger"');
    expect(html).not.toContain('data-testid="audio-sequence-validation-error"');
  });

  it("10. Shows role='alert' and blocks modal confirm/close when all steps are disabled in Quick Review, while Study Mode shows non-blocking note", () => {
    const allDisabledSteps: AudioSequenceStep[] = [
      { id: "w-1", type: "word", enabled: false },
      { id: "m-1", type: "persianMeaning", enabled: false },
    ];

    const qrSettings: QuickReviewAudioSettings = {
      word: false,
      persianMeaning: false,
      germanExample: false,
      partizipII: false,
      transformedExample: false,
      intervalSeconds: 1,
      sequence: allDisabledSteps,
    };

    const modalHtml = renderWithLang(
      <QuickReviewAudioSettingsModal
        isOpen
        onClose={vi.fn()}
        settings={qrSettings}
        onUpdateSequence={vi.fn()}
      />,
      "fa"
    );

    expect(modalHtml).toContain('role="alert"');
    expect(modalHtml).toContain('data-testid="audio-sequence-validation-error"');
    expect(modalHtml).toContain(fa.audioSequence.allDisabledError);
    // Disabled steps still stay visible inside the modal so the user can re-enable one
    expect(modalHtml).toContain('data-step-id="w-1"');
    expect(modalHtml).toContain('data-step-id="m-1"');
    // Confirm button is disabled
    expect(modalHtml).toMatch(
      new RegExp(`<button[^>]*disabled=""[^>]*>${fa.common.confirm}<\\/button>`)
    );

    // Study Mode allows 0 enabled steps and renders an informative note instead of an alert
    const studyHtml = renderWithLang(
      <AudioSequenceBuilder
        steps={allDisabledSteps}
        onChange={vi.fn()}
        requireAtLeastOne={false}
      />,
      "en"
    );
    expect(studyHtml).not.toContain('role="alert"');
    expect(studyHtml).toContain('data-testid="audio-sequence-study-note"');
    expect(studyHtml).toContain(en.audioSequence.studyAllDisabledNote);
  });

  it("localizes Audio Sequence Builder across Persian, English, and German", () => {
    const steps: AudioSequenceStep[] = [
      { id: "w-1", type: "word", enabled: true },
    ];

    const htmlFa = renderWithLang(
      <AudioSequenceBuilder steps={steps} onChange={vi.fn()} />,
      "fa"
    );
    const htmlEn = renderWithLang(
      <AudioSequenceBuilder steps={steps} onChange={vi.fn()} />,
      "en"
    );
    const htmlDe = renderWithLang(
      <AudioSequenceBuilder steps={steps} onChange={vi.fn()} />,
      "de"
    );

    expect(htmlFa).toContain(fa.audioSequence.addStep);
    expect(htmlFa).toContain(fa.quickReview.shortWordAudio);
    expect(htmlEn).toContain(en.audioSequence.addStep);
    expect(htmlEn).toContain(en.quickReview.shortWordAudio);
    expect(htmlDe).toContain(de.audioSequence.addStep);
    expect(htmlDe).toContain(de.quickReview.shortWordAudio);
  });
});
