import React from "react";
import { useLanguage } from "../../context/LanguageContext";
import { useSettingsDraft } from "./SettingsContext";
import {
  SETTINGS_CARD_CLASS,
  SettingsPageShell,
  SettingsSaveButton,
  SettingsSavedBanner,
  SettingsSubpageHeader,
} from "./SettingsUI";

export const SettingsAdvancedPage: React.FC = () => {
  const { t, isRTL, direction, formatNumber } = useLanguage();
  const {
    template,
    setTemplate,
    handleExportData,
    handleImportData,
    openAuditModal,
  } = useSettingsDraft();

  return (
    <SettingsPageShell>
      <SettingsSubpageHeader title={t.settings.categoryAdvancedTitle} />

      <main className="flex-1 px-4 pt-1.5 pb-4 flex flex-col gap-3.5">
        <SettingsSavedBanner />

        {/* 1. JSON Backup Export & Import */}
        <section className={`${SETTINGS_CARD_CLASS} space-y-2.5`}>
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-[10px] bg-[#ECE9FF] dark:bg-[#2F2466] text-[#5B4AF4] dark:text-[#9E8FFF] flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-[18px]">
                cloud_sync
              </span>
            </div>
            <div>
              <h2
                className={`text-[13.5px] font-extrabold text-[#15192C] dark:text-white leading-tight ${
                  isRTL ? "font-card-title-fa" : "font-sans"
                }`}
              >
                {t.settings.backupExport}
              </h2>
              <p className="text-[10.5px] text-slate-500 dark:text-[#9CA4BC] mt-0.5">
                {t.settings.backupExportDesc}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 pt-0.5">
            <button
              type="button"
              onClick={handleExportData}
              className="h-9.5 rounded-[12px] bg-[#F5F6FC] dark:bg-[#141826] text-[12px] font-bold text-[#15192C] dark:text-white border border-slate-200/90 dark:border-[#2E354E] hover:border-[#635BFF]/50 flex items-center justify-center gap-1.5 transition-all active:scale-95 cursor-pointer"
            >
              <span className="material-symbols-outlined text-[16px] text-[#5B4AF4] dark:text-[#A394FF]">
                download
              </span>
              <span>{t.settings.exportJson}</span>
            </button>

            <label className="h-9.5 rounded-[12px] bg-[#F5F6FC] dark:bg-[#141826] text-[12px] font-bold text-[#15192C] dark:text-white border border-slate-200/90 dark:border-[#2E354E] hover:border-[#635BFF]/50 flex items-center justify-center gap-1.5 transition-all active:scale-95 cursor-pointer">
              <span className="material-symbols-outlined text-[16px] text-[#5B4AF4] dark:text-[#A394FF]">
                upload
              </span>
              <span>{t.settings.importJson}</span>
              <input
                type="file"
                accept=".json"
                onChange={handleImportData}
                className="hidden"
              />
            </label>
          </div>
        </section>

        {/* 2. Custom AI Card Generation Instructions */}
        {template && (
          <section className={`${SETTINGS_CARD_CLASS} space-y-2.5`}>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <div className="w-8 h-8 rounded-[10px] bg-[#ECE9FF] dark:bg-[#2F2466] text-[#5B4AF4] dark:text-[#9E8FFF] flex items-center justify-center shrink-0">
                  <span className="material-symbols-outlined text-[18px]">
                    psychology
                  </span>
                </div>
                <h2
                  className={`text-[13px] font-extrabold text-[#15192C] dark:text-white truncate ${
                    isRTL ? "font-card-title-fa" : "font-sans"
                  }`}
                >
                  {t.settings.aiInstructionsTitle}
                </h2>
              </div>
              <span className="text-[11px] font-bold text-[#5B4AF4] dark:text-[#A394FF] shrink-0 tabular-nums">
                v{formatNumber(template.version || 1)}
              </span>
            </div>

            <p className="text-[10.5px] text-slate-500 dark:text-[#9CA4BC] leading-relaxed">
              {t.settings.aiInstructionsDesc}
            </p>

            <textarea
              dir={direction}
              rows={3}
              value={template.generationInstructions || ""}
              onChange={(e) =>
                setTemplate({
                  ...template,
                  generationInstructions: e.target.value,
                  updatedAt: new Date().toISOString(),
                })
              }
              placeholder={t.settings.aiInstructionsPlaceholder}
              className="w-full bg-[#F5F6FC] dark:bg-[#141826] text-[#15192C] dark:text-white rounded-[13px] p-3 text-[12px] border border-slate-200/90 dark:border-[#2E354E] focus:outline-none focus:border-[#635BFF] dark:focus:border-[#6D5DFB] placeholder:text-slate-400 dark:placeholder:text-[#6E7791]"
            />
          </section>
        )}

        {/* 3. Grammar Accuracy Audit */}
        <section className={`${SETTINGS_CARD_CLASS} space-y-2.5`}>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-8 h-8 rounded-[10px] bg-[#ECE9FF] dark:bg-[#2F2466] text-[#5B4AF4] dark:text-[#9E8FFF] flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-[18px]">
                  fact_check
                </span>
              </div>
              <h2
                className={`text-[13px] font-extrabold text-[#15192C] dark:text-white truncate ${
                  isRTL ? "font-card-title-fa" : "font-sans"
                }`}
              >
                {t.settings.grammarAuditTitle}
              </h2>
            </div>
            <span className="text-[10.5px] text-emerald-600 dark:text-emerald-400 font-bold shrink-0">
              {t.settings.grammarAuditBadge}
            </span>
          </div>

          <p className="text-[10.5px] text-slate-500 dark:text-[#9CA4BC] leading-relaxed">
            {t.settings.grammarAuditDesc}
          </p>

          <button
            type="button"
            onClick={openAuditModal}
            className="w-full h-9.5 rounded-[12px] bg-[#ECE9FF] dark:bg-[#2F2466] text-[#5B4AF4] dark:text-[#B4A8FF] border border-indigo-200/70 dark:border-[#4D4199]/50 hover:brightness-95 text-[12.5px] font-bold flex items-center justify-center gap-1.5 transition-all active:scale-[0.98] cursor-pointer"
          >
            <span className="material-symbols-outlined text-[17px]">
              fact_check
            </span>
            <span>{t.settings.grammarAuditButton}</span>
          </button>
        </section>

        <SettingsSaveButton />
      </main>
    </SettingsPageShell>
  );
};
