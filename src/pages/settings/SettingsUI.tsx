import React from "react";
import { useNavigate } from "react-router-dom";
import { useLanguage } from "../../context/LanguageContext";
import { useSettingsDraft } from "./SettingsContext";

export const SETTINGS_CARD_CLASS =
  "rounded-[20px] bg-white dark:bg-[#1A1F31] border border-slate-200/90 dark:border-[#2E354E] p-3.5 shadow-[0_6px_18px_rgba(15,23,42,0.04)] dark:shadow-[0_10px_24px_rgba(0,0,0,0.28)]";

export const SettingsPageShell: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const { isRTL } = useLanguage();
  return (
    <div
      className={`min-h-screen bg-[#F5F6FC] dark:bg-[#0D0F18] text-[#15192C] dark:text-[#F3F4F8] antialiased pb-24 flex flex-col relative overflow-x-hidden ${
        isRTL ? "font-body-fa" : "font-sans"
      }`}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-0 h-72 -z-10 bg-[radial-gradient(ellipse_at_top,_rgba(109,93,251,0.11),_transparent_70%)] dark:bg-[radial-gradient(ellipse_at_top,_rgba(92,74,228,0.16),_transparent_70%)]"
      />
      <div className="w-full max-w-[400px] mx-auto flex flex-col flex-1 relative">
        {children}
      </div>
    </div>
  );
};

interface SettingsSubpageHeaderProps {
  title: string;
  showSaveAction?: boolean;
}

export const SettingsSubpageHeader: React.FC<SettingsSubpageHeaderProps> = ({
  title,
  showSaveAction = true,
}) => {
  const navigate = useNavigate();
  const { t, isRTL } = useLanguage();
  const { handleSave, saving, hasUnsavedChanges } = useSettingsDraft();

  return (
    <header className="sticky top-0 z-30 bg-[#F5F6FC]/92 dark:bg-[#0D0F18]/92 backdrop-blur-md px-4 h-12 flex items-center justify-between gap-2">
      <div className="flex items-center gap-2 min-w-0">
        <button
          type="button"
          onClick={() => navigate("/settings")}
          aria-label={t.common.back}
          className="w-9 h-9 rounded-xl flex items-center justify-center text-slate-600 dark:text-[#B0B8CE] hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/60 dark:hover:bg-white/[0.06] active:scale-95 transition-all cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
        >
          <span className="material-symbols-outlined text-[20px]">
            {isRTL ? "arrow_forward" : "arrow_back"}
          </span>
        </button>

        <h1
          className={`text-[17px] font-extrabold text-[#15192C] dark:text-white tracking-tight leading-none truncate ${
            isRTL ? "font-card-title-fa" : "font-sans"
          }`}
        >
          {title}
        </h1>
      </div>

      {showSaveAction && (
        <button
          type="button"
          onClick={handleSave}
          disabled={saving}
          className={`h-8 px-3 rounded-[11px] text-[12px] font-bold flex items-center gap-1 active:scale-95 transition-all cursor-pointer shrink-0 ${
            hasUnsavedChanges
              ? "bg-gradient-to-r from-[#6E5EFB] to-[#5E4CF2] text-white shadow-[0_4px_12px_rgba(94,76,242,0.38)]"
              : "bg-white dark:bg-[#1A1F31] text-[#5B4AF4] dark:text-[#A394FF] border border-slate-200/90 dark:border-[#2E354E] hover:border-[#635BFF]/50"
          }`}
        >
          <span className="material-symbols-outlined text-[15px]">save</span>
          <span>{saving ? t.common.saving : t.common.save}</span>
        </button>
      )}
    </header>
  );
};

export const SettingsSavedBanner: React.FC = () => {
  const { savedSuccess, hasUnsavedChanges } = useSettingsDraft();
  const { t } = useLanguage();

  if (savedSuccess) {
    return (
      <div
        role="status"
        className="px-3.5 py-2.5 rounded-[14px] bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25 text-[12px] font-bold flex items-center gap-2"
      >
        <span className="material-symbols-outlined text-[17px]">check_circle</span>
        <span>{t.common.saved}</span>
      </div>
    );
  }

  if (hasUnsavedChanges) {
    return (
      <div className="px-3.5 py-2 rounded-[14px] bg-[#ECE9FF]/80 dark:bg-[#241E4B]/80 text-[#5B4AF4] dark:text-[#B4A8FF] border border-indigo-200/70 dark:border-[#4D4199]/50 text-[11.5px] font-semibold flex items-center gap-2">
        <span className="material-symbols-outlined text-[16px]">edit_note</span>
        <span>{t.settings.unsavedChangesHint}</span>
      </div>
    );
  }

  return null;
};

interface SettingsSwitchProps {
  id?: string;
  checked: boolean;
  onChange: () => void;
  ariaLabel?: string;
}

export const SettingsSwitch: React.FC<SettingsSwitchProps> = ({
  id,
  checked,
  onChange,
  ariaLabel,
}) => {
  const { isRTL } = useLanguage();

  return (
    <button
      type="button"
      id={id}
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      onClick={onChange}
      className={`w-10 h-[22px] rounded-full p-0.5 flex items-center transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#635BFF]/50 ${
        checked
          ? "bg-[#635BFF] dark:bg-[#6D5DFB]"
          : "bg-slate-300 dark:bg-[#323A52]"
      }`}
    >
      <div
        className={`w-[18px] h-[18px] rounded-full bg-white shadow-xs transition-all ${
          checked
            ? isRTL
              ? "mr-auto"
              : "ml-auto"
            : isRTL
            ? "ml-auto"
            : "mr-auto"
        }`}
      />
    </button>
  );
};

export const SettingsSaveButton: React.FC = () => {
  const { handleSave, saving } = useSettingsDraft();
  const { t } = useLanguage();

  return (
    <button
      type="button"
      onClick={handleSave}
      disabled={saving}
      className="w-full h-11 rounded-[14px] bg-gradient-to-r from-[#6E5EFB] to-[#5E4CF2] hover:from-[#7969FC] hover:to-[#6756F6] text-white font-extrabold text-[14px] shadow-[0_6px_18px_rgba(94,76,242,0.42)] border border-white/15 flex items-center justify-center gap-2 active:scale-[0.98] transition-all cursor-pointer disabled:opacity-60"
    >
      <span className="material-symbols-outlined text-[18px]">save</span>
      <span>{saving ? t.common.saving : t.common.save}</span>
    </button>
  );
};
