import { describe, it, expect } from "vitest";
import React from "react";
import { renderToString } from "react-dom/server";
import { StudyVisualFeedback } from "./StudyVisualFeedback";
import { LanguageProvider } from "../../context/LanguageContext";
import { DEFAULT_SETTINGS } from "../../repositories";
import { fa } from "../../locales/fa";
import { de } from "../../locales/de";
import { en } from "../../locales/en";
import type { VisualRewardLevel } from "../../types";

const renderWithLanguage = (element: React.ReactElement, lang: "fa" | "de" | "en" = "fa") => {
  if (typeof window !== "undefined") {
    localStorage.setItem("leitner_preferred_language", lang);
  }
  return renderToString(
    <LanguageProvider>
      {element}
    </LanguageProvider>
  );
};

describe("Visual Rewards / Emotional Feedback System", () => {
  it("defaults visualRewards setting to 'full' in DEFAULT_SETTINGS", () => {
    expect(DEFAULT_SETTINGS.visualRewards).toBe("full");
  });

  it("validates all 3 reward levels exist in settings schema", () => {
    const levels: VisualRewardLevel[] = ["full", "subtle", "off"];
    expect(levels).toHaveLength(3);

    expect(fa.settings.visualRewardsFull).toBeDefined();
    expect(fa.settings.visualRewardsSubtle).toBeDefined();
    expect(fa.settings.visualRewardsOff).toBeDefined();

    expect(de.settings.visualRewardsFull).toBeDefined();
    expect(de.settings.visualRewardsSubtle).toBeDefined();
    expect(de.settings.visualRewardsOff).toBeDefined();

    expect(en.settings.visualRewardsFull).toBeDefined();
    expect(en.settings.visualRewardsSubtle).toBeDefined();
    expect(en.settings.visualRewardsOff).toBeDefined();
  });

  it("returns null / empty when trigger is null", () => {
    const html = renderWithLanguage(
      <StudyVisualFeedback trigger={null} level="full" />
    );
    expect(html).toBe("");
  });

  it("returns null / empty when level is 'off'", () => {
    const html = renderWithLanguage(
      <StudyVisualFeedback
        trigger={{ action: "next", id: 12345 }}
        level="off"
      />
    );
    expect(html).toBe("");
  });

  it("renders non-blocking container with pointer-events-none", () => {
    const html = renderWithLanguage(
      <StudyVisualFeedback
        trigger={{ action: "next", id: 12345 }}
        level="full"
      />
    );
    expect(html).toContain("pointer-events-none");
    expect(html).toContain("fixed inset-0 z-40");
  });

  it("renders celebratory positive feedback for Next action without text", () => {
    const html = renderWithLanguage(
      <StudyVisualFeedback
        trigger={{ action: "next", id: 100 }}
        level="full"
      />
    );
    expect(html).toContain("check_circle");
    // Verify no text is rendered inside the visual reward overlay
    expect(html).not.toContain(fa.studySession.rewardNext);
  });

  it("renders gentle supportive feedback for Again action without text", () => {
    const html = renderWithLanguage(
      <StudyVisualFeedback
        trigger={{ action: "again", id: 200 }}
        level="full"
      />
    );
    expect(html).toContain("cached");
    expect(html).not.toContain(fa.studySession.rewardAgain);
  });

  it("renders supportive reset feedback for Back to Box 1 action without text", () => {
    const html = renderWithLanguage(
      <StudyVisualFeedback
        trigger={{ action: "reset", id: 300 }}
        level="full"
      />
    );
    expect(html).toContain("restart_alt");
    expect(html).not.toContain(fa.studySession.rewardReset);
  });

  it("renders in subtle mode without confetti particles", () => {
    const fullHtml = renderWithLanguage(
      <StudyVisualFeedback
        trigger={{ action: "next", id: 400 }}
        level="full"
      />
    );
    const subtleHtml = renderWithLanguage(
      <StudyVisualFeedback
        trigger={{ action: "next", id: 400 }}
        level="subtle"
      />
    );

    // Full mode renders particle elements with data-reward-particle attribute
    expect(fullHtml).toContain('data-reward-particle="true"');
    // Subtle mode renders badge and wave without particle elements
    expect(subtleHtml).not.toContain('data-reward-particle="true"');
    expect(subtleHtml).toContain("check_circle");
  });

  it("renders a rich screen-filling burst of particles (>=40) in full mode", () => {
    const html = renderWithLanguage(
      <StudyVisualFeedback
        trigger={{ action: "next", id: 500 }}
        level="full"
      />
    );
    const particleMatches = html.match(/data-reward-particle="true"/g);
    expect(particleMatches?.length).toBeGreaterThanOrEqual(40);
  });
});
