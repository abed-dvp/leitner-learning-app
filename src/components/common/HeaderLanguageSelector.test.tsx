import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import {
  HeaderLanguageSelector,
  IranFlagIcon,
  UKFlagIcon,
} from "./HeaderLanguageSelector";
import { LanguageContext, type LanguageContextType } from "../../context/LanguageContext";
import { en } from "../../locales/en";
import { fa } from "../../locales/fa";
import { formatDigits } from "../../locales";

function makeLangCtx(
  lang: "fa" | "en",
  setAppAndOutputLanguage = vi.fn().mockResolvedValue(undefined)
): LanguageContextType {
  const isRTL = lang === "fa";
  return {
    language: lang,
    direction: isRTL ? "rtl" : "ltr",
    isRTL,
    t: isRTL ? fa : en,
    setLanguage: vi.fn().mockResolvedValue(undefined),
    setAppAndOutputLanguage,
    formatNumber: (n) => formatDigits(n, lang),
    formatReviewDate: (d) => d,
  };
}

describe("HeaderLanguageSelector — Home Header Language & Output Selector", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("renders a clean circular Iran tricolour flag with NO center emblem", () => {
    const html = renderToStaticMarkup(<IranFlagIcon />);
    expect(html).toContain('data-flag="iran"');
    expect(html).toContain("#239F40");
    expect(html).toContain("#FFFFFF");
    expect(html).toContain("#DA0000");
    // Only the clipPath <circle> should exist — no center emblem circle or path
    expect(html.match(/<circle/g)?.length).toBe(1);
    expect(html).not.toContain("<path");
  });

  it("renders a crisp circular UK flag SVG", () => {
    const html = renderToStaticMarkup(<UKFlagIcon />);
    expect(html).toContain('data-flag="uk"');
    expect(html).toContain("#012169");
    expect(html).toContain("#C8102E");
  });

  it("shows ONLY ONE flag button (Iran flag + chevron) when Persian is active", () => {
    const html = renderToStaticMarkup(
      <LanguageContext.Provider value={makeLangCtx("fa")}>
        <HeaderLanguageSelector />
      </LanguageContext.Provider>
    );

    expect(html).toContain('data-testid="header-language-trigger"');
    expect(html).toContain('data-active-language="fa"');
    expect(html).toContain('data-flag="iran"');
    expect(html).not.toContain('data-flag="uk"');
    expect(html).toContain('data-testid="header-language-chevron"');
    expect(html).toContain('aria-haspopup="menu"');
    expect(html).toContain('aria-expanded="false"');
    expect(html.match(/<button/g)?.length).toBe(1);
    expect(html).not.toContain('data-testid="header-language-dropdown"');
  });

  it("shows ONLY ONE flag button (UK flag + chevron) when English is active", () => {
    const html = renderToStaticMarkup(
      <LanguageContext.Provider value={makeLangCtx("en")}>
        <HeaderLanguageSelector />
      </LanguageContext.Provider>
    );

    expect(html).toContain('data-active-language="en"');
    expect(html).toContain('data-flag="uk"');
    expect(html).not.toContain('data-flag="iran"');
    expect(html.match(/<button/g)?.length).toBe(1);
  });

  it("renders anchored dropdown with English and فارسی options and checkmark only on active option", () => {
    const htmlEn = renderToStaticMarkup(
      <LanguageContext.Provider value={makeLangCtx("en")}>
        <HeaderLanguageSelector defaultOpen />
      </LanguageContext.Provider>
    );

    expect(htmlEn).toContain('data-testid="header-language-dropdown"');
    expect(htmlEn).toContain('role="menu"');
    expect(htmlEn).toContain('data-testid="header-language-option-en"');
    expect(htmlEn).toContain('data-testid="header-language-option-fa"');
    expect(htmlEn).toContain("English");
    expect(htmlEn).toContain("فارسی");
    expect(htmlEn).toContain('data-testid="header-language-check-en"');
    expect(htmlEn).not.toContain('data-testid="header-language-check-fa"');

    const htmlFa = renderToStaticMarkup(
      <LanguageContext.Provider value={makeLangCtx("fa")}>
        <HeaderLanguageSelector defaultOpen />
      </LanguageContext.Provider>
    );
    expect(htmlFa).toContain('data-testid="header-language-check-fa"');
    expect(htmlFa).not.toContain('data-testid="header-language-check-en"');
  });
});
