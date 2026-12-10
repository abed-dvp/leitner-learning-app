import React from "react";
import { useTheme } from "../../context/ThemeContext";
import { useLanguage } from "../../context/LanguageContext";
import { SUPPORTED_LANGUAGES } from "../../locales";
import { usePWAInstall } from "../../hooks/usePWAInstall";
import { useSettingsDraft } from "./SettingsContext";
import { resolveGlobalOutputLanguage } from "../../utils/cardLanguage";
import type { FlashcardOutputLanguage } from "../../types";
import {
  SETTINGS_CARD_CLASS,
  SettingsPageShell,
  SettingsSaveButton,
  SettingsSavedBanner,
  SettingsSubpageHeader,
} from "./SettingsUI";

export const SettingsGeneralPage: React.FC = () => {
  const { theme, setTheme } = useTheme();
  const { language, setLanguage, t, isRTL } = useLanguage();
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const {
    settings,
    hasUnsavedChanges,
    syncSavedAppearanceSnapshot,
    syncSavedLanguageSnapshot,
    updateFlashcardOutputLanguage,
  } = useSettingsDraft();
  const flashcardOutputLanguage = resolveGlobalOutputLanguage(settings);

  return (
    <SettingsPageShell>
      <SettingsSubpageHeader
        title={t.settings.categoryGeneralTitle}
        showSaveAction={hasUnsavedChanges}
      />

      <main className="flex-1 px-4 pt-1.5 pb-4 flex flex-col gap-3.5">
        <SettingsSavedBanner />

        {/* App Language */}
        <section className={`${SETTINGS_CARD_CLASS} space-y-2.5`}>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-[10px] bg-[#ECE9FF] dark:bg-[#2F2466] text-[#5B4AF4] dark:text-[#9E8FFF] flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-[18px]">
                  language
                </span>
              </div>
              <h2
                className={`text-[13.5px] font-extrabold text-[#15192C] dark:text-white ${
                  isRTL ? "font-card-title-fa" : "font-sans"
                }`}
              >
                {t.settings.appLanguage}
              </h2>
            </div>
            <span className="text-[11px] font-semibold text-slate-500 dark:text-[#9CA4BC]">
              {language === "fa"
                ? "فارسی"
                : language === "en"
                ? "English"
                : "Deutsch"}
            </span>
          </div>

          <div className="grid grid-cols-3 gap-2">
            {SUPPORTED_LANGUAGES.map((langOpt) => {
              const isSelected = language === langOpt.code;
              return (
                <button
                  key={langOpt.code}
                  type="button"
                  onClick={async () => {
                    await setLanguage(langOpt.code);
                    syncSavedLanguageSnapshot(langOpt.code);
                  }}
                  className={`py-2.5 px-2 rounded-[13px] border text-[12px] font-bold flex flex-col items-center gap-1 transition-all active:scale-95 cursor-pointer ${
                    isSelected
                      ? "bg-[#635BFF] dark:bg-[#6D5DFB] text-white border-[#635BFF] dark:border-[#6D5DFB] shadow-[0_4px_12px_rgba(99,91,255,0.28)]"
                      : "bg-[#F5F6FC] dark:bg-[#141826] text-slate-600 dark:text-[#A4ACC2] border-slate-200/80 dark:border-[#2A314A] hover:text-[#15192C] dark:hover:text-white"
                  }`}
                >
                  <span className="material-symbols-outlined text-[18px]">
                    {langOpt.code === "fa"
                      ? "translate"
                      : langOpt.code === "en"
                      ? "language"
                      : "public"}
                  </span>
                  <span>{langOpt.name}</span>
                </button>
              );
            })}
          </div>
        </section>

        {/* Flashcard Output Language (independent of App Language; applies to new cards only) */}
        <section
          data-testid="flashcard-output-language-section"
          className={`${SETTINGS_CARD_CLASS} space-y-2.5`}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-8 h-8 rounded-[10px] bg-[#ECE9FF] dark:bg-[#2F2466] text-[#5B4AF4] dark:text-[#9E8FFF] flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-[18px]">
                  translate
                </span>
              </div>
              <div className="min-w-0">
                <h2
                  className={`text-[13.5px] font-extrabold text-[#15192C] dark:text-white leading-tight ${
                    isRTL ? "font-card-title-fa" : "font-sans"
                  }`}
                >
                  {t.settings.flashcardOutputLanguage}
                </h2>
              </div>
            </div>
            <span className="text-[11px] font-semibold text-slate-500 dark:text-[#9CA4BC] shrink-0">
              {flashcardOutputLanguage === "en"
                ? t.settings.outputLangEn
                : t.settings.outputLangFa}
            </span>
          </div>

          <p className="text-[11px] text-slate-500 dark:text-[#9CA4BC] leading-relaxed">
            {t.settings.flashcardOutputLanguageDesc}
          </p>

          <div className="grid grid-cols-2 gap-2">
            {(
              [
                {
                  code: "fa" as FlashcardOutputLanguage,
                  label: t.settings.outputLangFa,
                  native: "فارسی",
                },
                {
                  code: "en" as FlashcardOutputLanguage,
                  label: t.settings.outputLangEn,
                  native: "English",
                },
              ] as const
            ).map((opt) => {
              const isSelected = flashcardOutputLanguage === opt.code;
              return (
                <button
                  key={opt.code}
                  type="button"
                  data-testid={`output-lang-${opt.code}`}
                  aria-pressed={isSelected}
                  onClick={() => updateFlashcardOutputLanguage(opt.code)}
                  className={`py-2.5 px-3 rounded-[13px] border text-[12px] font-bold flex items-center justify-center gap-1.5 transition-all active:scale-95 cursor-pointer ${
                    isSelected
                      ? "bg-[#635BFF] dark:bg-[#6D5DFB] text-white border-[#635BFF] dark:border-[#6D5DFB] shadow-[0_4px_12px_rgba(99,91,255,0.28)]"
                      : "bg-[#F5F6FC] dark:bg-[#141826] text-slate-600 dark:text-[#A4ACC2] border-slate-200/80 dark:border-[#2A314A] hover:text-[#15192C] dark:hover:text-white"
                  }`}
                >
                  <span>{opt.label}</span>
                  {opt.label !== opt.native && (
                    <span className="text-[10.5px] opacity-80">({opt.native})</span>
                  )}
                </button>
              );
            })}
          </div>
        </section>

        {/* Appearance / Theme */}
        <section className={`${SETTINGS_CARD_CLASS} space-y-2.5`}>
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-[10px] bg-[#ECE9FF] dark:bg-[#2F2466] text-[#5B4AF4] dark:text-[#9E8FFF] flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-[18px]">
                palette
              </span>
            </div>
            <h2
              className={`text-[13.5px] font-extrabold text-[#15192C] dark:text-white ${
                isRTL ? "font-card-title-fa" : "font-sans"
              }`}
            >
              {t.settings.appearance}
            </h2>
          </div>

          <div className="grid grid-cols-3 gap-2">
            {(
              [
                {
                  id: "light",
                  label: t.common.lightMode,
                  icon: "light_mode",
                },
                {
                  id: "dark",
                  label: t.common.darkMode,
                  icon: "dark_mode",
                },
                {
                  id: "system",
                  label: t.common.systemMode,
                  icon: "brightness_auto",
                },
              ] as const
            ).map((opt) => {
              const isSelected = theme === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={async () => {
                    await setTheme(opt.id);
                    syncSavedAppearanceSnapshot(opt.id);
                  }}
                  className={`py-2.5 px-2 rounded-[13px] border text-[12px] font-bold flex flex-col items-center gap-1 transition-all active:scale-95 cursor-pointer ${
                    isSelected
                      ? "bg-[#635BFF] dark:bg-[#6D5DFB] text-white border-[#635BFF] dark:border-[#6D5DFB] shadow-[0_4px_12px_rgba(99,91,255,0.28)]"
                      : "bg-[#F5F6FC] dark:bg-[#141826] text-slate-600 dark:text-[#A4ACC2] border-slate-200/80 dark:border-[#2A314A] hover:text-[#15192C] dark:hover:text-white"
                  }`}
                >
                  <span className="material-symbols-outlined text-[18px]">
                    {opt.icon}
                  </span>
                  <span>{opt.label}</span>
                </button>
              );
            })}
          </div>
        </section>

        {/* Optional PWA Install Action */}
        {isInstallable && (
          <section className={`${SETTINGS_CARD_CLASS}`}>
            <div className="flex items-center justify-between gap-2.5">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-[11px] bg-[#ECE9FF] dark:bg-[#2F2466] text-[#5B4AF4] dark:text-[#9E8FFF] flex items-center justify-center shrink-0">
                  <span className="material-symbols-outlined text-[19px]">
                    install_mobile
                  </span>
                </div>
                <div className="min-w-0">
                  <h2
                    className={`text-[13px] font-extrabold text-[#15192C] dark:text-white truncate ${
                      isRTL ? "font-card-title-fa" : "font-sans"
                    }`}
                  >
                    {t.settings.installApp}
                  </h2>
                  <p className="text-[11px] text-slate-500 dark:text-[#9CA4BC] truncate">
                    {t.settings.installAppDesc}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => install()}
                className="px-3 h-8.5 rounded-[11px] bg-[#635BFF] hover:bg-[#5549F0] text-white text-[12px] font-bold shadow-xs transition-all active:scale-95 cursor-pointer flex items-center gap-1 shrink-0"
              >
                <span className="material-symbols-outlined text-[15px]">
                  download
                </span>
                <span>{t.settings.installButton}</span>
              </button>
            </div>
          </section>
        )}

        {isIOS && !isInstalled && (
          <section className={`${SETTINGS_CARD_CLASS} space-y-1.5`}>
            <div className="flex items-center gap-2">
              <span className="material-symbols-outlined text-[#5B4AF4] dark:text-[#9E8FFF] text-[18px]">
                ios_share
              </span>
              <h2
                className={`text-[13px] font-extrabold text-[#15192C] dark:text-white ${
                  isRTL ? "font-card-title-fa" : "font-sans"
                }`}
              >
                {language === "de"
                  ? "Auf iPhone & iPad installieren"
                  : isRTL
                  ? "نصب روی آیفون و آیپد"
                  : "Install on iPhone & iPad"}
              </h2>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-[#9CA4BC] leading-relaxed">
              {language === "de"
                ? "Tippen Sie in Safari auf die Teilen-Schaltfläche und wählen Sie 'Zum Home-Bildschirm hinzufügen'."
                : isRTL
                ? "برای نصب روی دستگاه‌های اپل، دکمه اشتراک‌گذاری (Share) در مرورگر سافاری را لمس کرده و گزینه «Add to Home Screen» را انتخاب کنید."
                : "To install on Apple devices, tap the Share button in Safari and select 'Add to Home Screen'."}
            </p>
          </section>
        )}

        {hasUnsavedChanges && (
          <div className="pt-1">
            <SettingsSaveButton />
          </div>
        )}
      </main>
    </SettingsPageShell>
  );
};
