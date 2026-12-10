import React from "react";
import { useLanguage } from "../../context/LanguageContext";
import type { LeitnerBoxNumber, QuickReviewSource } from "../../types";

export type SessionSetupTabMode = "study" | "quick-review";

export interface SessionSetupTabsProps {
  activeTab: SessionSetupTabMode;
  onSelectTab: (tab: SessionSetupTabMode) => void;
}

export function parseStudyBoxParam(param: string | null): number[] | null {
  if (!param) return null;
  if (param === "all") return [];
  const boxNum = parseInt(param, 10);
  if (!isNaN(boxNum) && boxNum >= 1 && boxNum <= 5) {
    return [boxNum];
  }
  return null;
}

export function parseQuickReviewSourceParam(
  param: string | null
): QuickReviewSource | null {
  if (!param) return null;
  if (param === "starred") return "starred";
  if (param === "two_stars") return "two_stars";
  if (param === "all") return "all";
  const parsedBox = parseInt(param, 10);
  if (!isNaN(parsedBox) && parsedBox >= 1 && parsedBox <= 5) {
    return parsedBox as LeitnerBoxNumber;
  }
  return null;
}

export function buildQuickReviewSetupTargetUrl(opts: {
  rawBoxParam: string | null;
  boxOverrideActive: boolean;
  selectedBoxes: number[];
}): string {
  const { rawBoxParam, boxOverrideActive, selectedBoxes } = opts;
  if (rawBoxParam !== null || boxOverrideActive) {
    const carriedBox =
      selectedBoxes.length === 1
        ? String(selectedBoxes[0])
        : selectedBoxes.length === 0
        ? "all"
        : rawBoxParam;
    return carriedBox
      ? `/quick-review/setup?box=${carriedBox}`
      : "/quick-review/setup";
  }
  return "/quick-review/setup";
}

export function buildStudySetupTargetUrl(opts: {
  rawBoxParam: string | null;
  rawSourceParam: string | null;
  sourceOverrideActive: boolean;
  source: QuickReviewSource;
}): string {
  const { rawBoxParam, rawSourceParam, sourceOverrideActive, source } = opts;
  if (rawBoxParam !== null || rawSourceParam !== null || sourceOverrideActive) {
    if (typeof source === "number" && source >= 1 && source <= 5) {
      return `/study/setup?box=${source}`;
    }
    if (source === "all") {
      return "/study/setup?box=all";
    }
    const fallbackParsed = parseQuickReviewSourceParam(
      rawBoxParam ?? rawSourceParam
    );
    if (typeof fallbackParsed === "number" || fallbackParsed === "all") {
      return `/study/setup?box=${fallbackParsed}`;
    }
  }
  return "/study/setup";
}

export function validatePositiveWholeNumber(raw: string): {
  isValid: boolean;
  value: number | null;
} {
  const normalized = String(raw ?? "")
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .trim();
  if (!normalized || !/^\d+$/.test(normalized)) {
    return { isValid: false, value: null };
  }
  const num = Number(normalized);
  if (!Number.isSafeInteger(num) || num < 1) {
    return { isValid: false, value: null };
  }
  return { isValid: true, value: num };
}

export const SessionSetupTabs: React.FC<SessionSetupTabsProps> = ({
  activeTab,
  onSelectTab,
}) => {
  const { t, isRTL } = useLanguage();

  return (
    <div className="px-3.5 pt-2.5 pb-1">
      <div
        role="tablist"
        aria-label={t.studySetup.title}
        className="grid grid-cols-2 p-1 bg-white dark:bg-[#1A1F31] rounded-[16px] border border-slate-200/90 dark:border-[#2E354E] shadow-[0_4px_14px_rgba(15,23,42,0.04)] dark:shadow-[0_6px_18px_rgba(0,0,0,0.26)] gap-1"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "study"}
          data-testid="setup-tab-study"
          onClick={() => onSelectTab("study")}
          className={`h-9 rounded-[12px] text-[12.5px] transition-all flex items-center justify-center gap-1.5 cursor-pointer active:scale-[0.98] ${
            isRTL ? "font-card-title-fa" : "font-sans"
          } ${
            activeTab === "study"
              ? "bg-[#635BFF] dark:bg-[#6A5AE0] text-white font-extrabold shadow-[0_3px_10px_rgba(99,91,255,0.32)]"
              : "text-slate-500 dark:text-[#9CA4BC] hover:text-[#15192C] dark:hover:text-white font-semibold"
          }`}
        >
          <span className="material-symbols-outlined text-[16px]">school</span>
          <span className="truncate">{t.studySetup.tabStudyMode}</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "quick-review"}
          data-testid="setup-tab-quick-review"
          onClick={() => onSelectTab("quick-review")}
          className={`h-9 rounded-[12px] text-[12.5px] transition-all flex items-center justify-center gap-1.5 cursor-pointer active:scale-[0.98] ${
            isRTL ? "font-card-title-fa" : "font-sans"
          } ${
            activeTab === "quick-review"
              ? "bg-[#635BFF] dark:bg-[#6A5AE0] text-white font-extrabold shadow-[0_3px_10px_rgba(99,91,255,0.32)]"
              : "text-slate-500 dark:text-[#9CA4BC] hover:text-[#15192C] dark:hover:text-white font-semibold"
          }`}
        >
          <span className="material-symbols-outlined text-[16px]">bolt</span>
          <span className="truncate">{t.studySetup.tabQuickReview}</span>
        </button>
      </div>
    </div>
  );
};
