import React from "react";
import { useLanguage } from "../../context/LanguageContext";
import { TemplateEditor } from "../../components/settings/TemplateEditor";
import type { ImagePlacement } from "../../types";
import { useSettingsDraft } from "./SettingsContext";
import {
  SETTINGS_CARD_CLASS,
  SettingsPageShell,
  SettingsSaveButton,
  SettingsSavedBanner,
  SettingsSubpageHeader,
} from "./SettingsUI";

export const SettingsFlashcardPage: React.FC = () => {
  const { t, isRTL } = useLanguage();
  const { settings, setSettings, template, setTemplate } = useSettingsDraft();

  const imagePlacementOptions: {
    id: ImagePlacement;
    label: string;
    desc: string;
  }[] = [
    {
      id: "afterPrimaryMeaning",
      label: t.settings.placementAfterPrimaryMeaning,
      desc: t.settings.placementAfterPrimaryMeaningDesc,
    },
    {
      id: "beforeExample",
      label: t.settings.placementBeforeExample,
      desc: t.settings.placementBeforeExampleDesc,
    },
    {
      id: "afterExample",
      label: t.settings.placementAfterExample,
      desc: t.settings.placementAfterExampleDesc,
    },
    {
      id: "endOfCard",
      label: t.settings.placementEndOfCard,
      desc: t.settings.placementEndOfCardDesc,
    },
  ];

  return (
    <SettingsPageShell>
      <SettingsSubpageHeader title={t.settings.categoryFlashcardTitle} />

      <main className="flex-1 px-4 pt-1.5 pb-4 flex flex-col gap-3.5">
        <SettingsSavedBanner />

        {/* Memory Image Placement */}
        <section className={`${SETTINGS_CARD_CLASS} space-y-2.5`}>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-[10px] bg-[#ECE9FF] dark:bg-[#2F2466] text-[#5B4AF4] dark:text-[#9E8FFF] flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-[18px]">
                  photo_library
                </span>
              </div>
              <h2
                className={`text-[13.5px] font-extrabold text-[#15192C] dark:text-white ${
                  isRTL ? "font-card-title-fa" : "font-sans"
                }`}
              >
                {t.settings.imagePlacement}
              </h2>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            {imagePlacementOptions.map((opt) => {
              const isSelected =
                (settings.imagePlacement || "afterPrimaryMeaning") === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() =>
                    setSettings({
                      ...settings,
                      imagePlacement: opt.id,
                    })
                  }
                  className={`p-2.5 rounded-[14px] border ${
                    isRTL ? "text-right" : "text-left"
                  } transition-all active:scale-[0.98] cursor-pointer flex flex-col gap-1 ${
                    isSelected
                      ? "bg-[#ECE9FF]/80 dark:bg-[#2F2466]/70 border-[#635BFF] dark:border-[#6D5DFB] text-[#5B4AF4] dark:text-white shadow-2xs"
                      : "bg-[#F5F6FC] dark:bg-[#141826] text-slate-600 dark:text-[#A4ACC2] border-slate-200/80 dark:border-[#2A314A] hover:text-[#15192C] dark:hover:text-white"
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span
                      className={`text-[12px] font-bold leading-snug ${
                        isSelected
                          ? "text-[#5B4AF4] dark:text-white"
                          : "text-[#15192C] dark:text-white"
                      }`}
                    >
                      {opt.label}
                    </span>
                    {isSelected && (
                      <span className="material-symbols-outlined text-[15px] text-[#5B4AF4] dark:text-[#A394FF] shrink-0">
                        check_circle
                      </span>
                    )}
                  </div>
                  <span className="text-[10px] text-slate-500 dark:text-[#9CA4BC] leading-snug">
                    {opt.desc}
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        {/* Front/Back Display, Section Ordering, and Collapsible Live Preview */}
        {template && (
          <TemplateEditor
            template={template}
            onChange={setTemplate}
            showAiInstructions={false}
            collapsiblePreview={true}
            defaultPreviewExpanded={false}
          />
        )}

        <SettingsSaveButton />
      </main>
    </SettingsPageShell>
  );
};
