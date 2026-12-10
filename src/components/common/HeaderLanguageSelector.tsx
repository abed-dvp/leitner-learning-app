import React, { useEffect, useId, useRef, useState } from "react";
import { useLanguage } from "../../context/LanguageContext";
import type { FlashcardOutputLanguage } from "../../types";

/**
 * Crisp circular UK flag SVG (renders consistently across Windows, macOS, Android, iOS).
 */
export const UKFlagIcon: React.FC<{ className?: string }> = ({
  className = "w-5 h-5",
}) => {
  const clipId = useId();
  return (
    <svg
      viewBox="0 0 60 60"
      className={`${className} rounded-full shrink-0`}
      aria-hidden="true"
      data-flag="uk"
    >
      <clipPath id={clipId}>
        <circle cx="30" cy="30" r="30" />
      </clipPath>
      <g clipPath={`url(#${clipId})`}>
        <rect width="60" height="60" fill="#012169" />
        <path d="M0 0 L60 60 M60 0 L0 60" stroke="#FFFFFF" strokeWidth="12" />
        <path d="M0 0 L60 60 M60 0 L0 60" stroke="#C8102E" strokeWidth="6" />
        <path d="M30 0 V60 M0 30 H60" stroke="#FFFFFF" strokeWidth="18" />
        <path d="M30 0 V60 M0 30 H60" stroke="#C8102E" strokeWidth="10" />
      </g>
    </svg>
  );
};

/**
 * Crisp circular Iran flag SVG — clean tricolour stripes (green, white, red) with no center emblem.
 */
export const IranFlagIcon: React.FC<{ className?: string }> = ({
  className = "w-5 h-5",
}) => {
  const clipId = useId();
  return (
    <svg
      viewBox="0 0 60 60"
      className={`${className} rounded-full shrink-0`}
      aria-hidden="true"
      data-flag="iran"
    >
      <clipPath id={clipId}>
        <circle cx="30" cy="30" r="30" />
      </clipPath>
      <g clipPath={`url(#${clipId})`}>
        <rect y="0" width="60" height="20" fill="#239F40" />
        <rect y="20" width="60" height="20" fill="#FFFFFF" />
        <rect y="40" width="60" height="20" fill="#DA0000" />
      </g>
    </svg>
  );
};

const LANGUAGE_OPTIONS: Array<{
  code: FlashcardOutputLanguage;
  label: string;
}> = [
  { code: "en", label: "English" },
  { code: "fa", label: "فارسی" },
];

export interface HeaderLanguageSelectorProps {
  defaultOpen?: boolean;
}

/**
 * Compact Home-header language selector placed immediately beside the Light/Dark theme toggle.
 * Coordinates BOTH:
 * 1. App UI Language (immediate full interface translation + LTR/RTL direction switch)
 * 2. Default Flashcard Output Language for NEW flashcards (preserving existing mixed-language cards)
 */
export const HeaderLanguageSelector: React.FC<HeaderLanguageSelectorProps> = ({
  defaultOpen = false,
}) => {
  const { language, isRTL, setAppAndOutputLanguage } = useLanguage();
  const activeLanguage: FlashcardOutputLanguage =
    language === "fa" ? "fa" : "en";

  const [open, setOpen] = useState(defaultOpen);
  const [focusedIndex, setFocusedIndex] = useState<number>(0);

  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const menuId = useId();

  // Dismiss on outside click / touch or Escape
  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (event: MouseEvent | TouchEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };

    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("touchstart", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("touchstart", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  // Sync focused index with active option when menu opens
  useEffect(() => {
    if (!open) return;
    const activeIdx = LANGUAGE_OPTIONS.findIndex(
      (opt) => opt.code === activeLanguage
    );
    setFocusedIndex(activeIdx >= 0 ? activeIdx : 0);
  }, [open, activeLanguage]);

  const handleSelect = async (code: FlashcardOutputLanguage) => {
    setOpen(false);
    triggerRef.current?.focus();
    await setAppAndOutputLanguage(code);
  };

  const handleTriggerKeyDown = (
    event: React.KeyboardEvent<HTMLButtonElement>
  ) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      setOpen(true);
      const nextIdx =
        event.key === "ArrowUp" ? LANGUAGE_OPTIONS.length - 1 : 0;
      setFocusedIndex(nextIdx);
      requestAnimationFrame(() => optionRefs.current[nextIdx]?.focus());
    }
  };

  const handleMenuKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const count = LANGUAGE_OPTIONS.length;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      const next = (focusedIndex + 1) % count;
      setFocusedIndex(next);
      optionRefs.current[next]?.focus();
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      const prev = (focusedIndex - 1 + count) % count;
      setFocusedIndex(prev);
      optionRefs.current[prev]?.focus();
    } else if (event.key === "Home") {
      event.preventDefault();
      setFocusedIndex(0);
      optionRefs.current[0]?.focus();
    } else if (event.key === "End") {
      event.preventDefault();
      setFocusedIndex(count - 1);
      optionRefs.current[count - 1]?.focus();
    } else if (event.key === "Tab") {
      setOpen(false);
    }
  };

  const ariaLabel = isRTL
    ? `تغییر زبان برنامه و فلش‌کارت‌ها (${activeLanguage === "en" ? "انگلیسی" : "فارسی"})`
    : `App & Flashcard Language (${activeLanguage === "en" ? "English" : "Persian"})`;

  return (
    <div
      ref={containerRef}
      className="relative z-40"
      data-testid="header-language-selector"
    >
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        onKeyDown={handleTriggerKeyDown}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={ariaLabel}
        title={ariaLabel}
        data-testid="header-language-trigger"
        data-active-language={activeLanguage}
        className="h-9 px-1.5 rounded-xl flex items-center justify-center gap-1 text-slate-600 dark:text-[#B0B8CE] hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/60 dark:hover:bg-white/[0.06] active:scale-95 transition-all duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
      >
        <span className="rounded-full ring-1 ring-slate-300/80 dark:ring-white/20 flex items-center justify-center overflow-hidden shadow-2xs">
          {activeLanguage === "en" ? (
            <UKFlagIcon className="w-[20px] h-[20px]" />
          ) : (
            <IranFlagIcon className="w-[20px] h-[20px]" />
          )}
        </span>
        <svg
          width="12"
          height="12"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
          data-testid="header-language-chevron"
          className={`shrink-0 opacity-70 transition-transform duration-150 ${
            open ? "rotate-180" : ""
          }`}
        >
          <path d="M6 9l6 6 6-6" />
        </svg>
      </button>

      {open && (
        <div
          id={menuId}
          role="menu"
          aria-label={isRTL ? "انتخاب زبان" : "Select Language"}
          onKeyDown={handleMenuKeyDown}
          data-testid="header-language-dropdown"
          className="absolute end-0 mt-2 w-36 rounded-2xl bg-white dark:bg-[#1C2134] border border-slate-200/90 dark:border-[#343C58] shadow-[0_12px_32px_rgba(15,23,42,0.16)] dark:shadow-[0_14px_34px_rgba(0,0,0,0.55)] p-1.5 z-50"
        >
          {LANGUAGE_OPTIONS.map((opt, index) => {
            const isSelected = activeLanguage === opt.code;
            return (
              <button
                key={opt.code}
                ref={(el) => {
                  optionRefs.current[index] = el;
                }}
                type="button"
                role="menuitemradio"
                aria-checked={isSelected}
                data-testid={`header-language-option-${opt.code}`}
                onClick={() => handleSelect(opt.code)}
                dir="ltr"
                className={`w-full px-2.5 py-2 rounded-xl flex items-center justify-between gap-2 text-[13px] font-semibold transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 ${
                  isSelected
                    ? "bg-primary/10 dark:bg-primary/20 text-primary dark:text-[#B6ACFF]"
                    : "text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06]"
                }`}
              >
                <span className="flex items-center gap-2 min-w-0">
                  {opt.code === "en" ? (
                    <UKFlagIcon className="w-4 h-4 ring-1 ring-black/10 dark:ring-white/15" />
                  ) : (
                    <IranFlagIcon className="w-4 h-4 ring-1 ring-black/10 dark:ring-white/15" />
                  )}
                  <span
                    className={
                      opt.code === "fa"
                        ? "font-body-fa text-[13px]"
                        : "font-sans text-[13px]"
                    }
                  >
                    {opt.label}
                  </span>
                </span>
                {isSelected && (
                  <svg
                    width="14"
                    height="14"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.6"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                    data-testid={`header-language-check-${opt.code}`}
                    className="shrink-0"
                  >
                    <path d="M20 6L9 17l-5-5" />
                  </svg>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
