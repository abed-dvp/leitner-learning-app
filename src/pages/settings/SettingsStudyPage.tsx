import React from "react";
import { useLanguage } from "../../context/LanguageContext";
import type {
  AudioSequenceStep,
  LeitnerIntervals,
  VisualRewardLevel,
} from "../../types";
import { AudioSequenceBuilder } from "../../components/audio/AudioSequenceBuilder";
import {
  deriveAudioBooleansFromSequence,
  resolveStudyRevealAudioSequence,
} from "../../utils/audioSequence";
import { useSettingsDraft } from "./SettingsContext";
import {
  SETTINGS_CARD_CLASS,
  SettingsPageShell,
  SettingsSaveButton,
  SettingsSavedBanner,
  SettingsSubpageHeader,
  SettingsSwitch,
} from "./SettingsUI";

export const SettingsStudyPage: React.FC = () => {
  const { t, isRTL, formatNumber, language } = useLanguage();
  const { settings, setSettings, applyIntervalPreset } = useSettingsDraft();

  const isSpacedPreset =
    settings.leitnerIntervals[1] === 1 &&
    settings.leitnerIntervals[2] === 3 &&
    settings.leitnerIntervals[3] === 7 &&
    settings.leitnerIntervals[4] === 14 &&
    settings.leitnerIntervals[5] === 30;

  const isClassicPreset =
    settings.leitnerIntervals[1] === 1 &&
    settings.leitnerIntervals[2] === 2 &&
    settings.leitnerIntervals[3] === 4 &&
    settings.leitnerIntervals[4] === 8 &&
    settings.leitnerIntervals[5] === 16;

  const studyToggles: Array<{
    id: string;
    label: string;
    sub?: string;
    checked: boolean;
    icon?: string;
    onToggle: () => void;
  }> = [
    {
      id: "toggle-allow-early-review",
      label: t.settings.allowEarlyReview,
      sub: t.settings.allowEarlyReviewDesc,
      checked: settings.study.allowEarlyReview,
      onToggle: () =>
        setSettings({
          ...settings,
          study: {
            ...settings.study,
            allowEarlyReview: !settings.study.allowEarlyReview,
          },
        }),
    },
    {
      id: "toggle-autoplay-on-card-appearance",
      label: t.studySetup.autoPlayCard,
      sub: t.studySetup.autoPlayCardSub,
      checked: settings.study.autoPlayAudioOnCardAppearance,
      onToggle: () =>
        setSettings({
          ...settings,
          study: {
            ...settings.study,
            autoPlayAudioOnCardAppearance:
              !settings.study.autoPlayAudioOnCardAppearance,
          },
        }),
    },
    {
      id: "toggle-keep-screen-awake",
      label: t.settings.keepScreenAwakeSetting,
      sub: t.settings.keepScreenAwakeSettingDesc,
      checked: settings.keepScreenAwake ?? true,
      icon:
        settings.keepScreenAwake ?? true ? "lightbulb" : "lightbulb_outline",
      onToggle: () => {
        const nextVal = !(settings.keepScreenAwake ?? true);
        setSettings({
          ...settings,
          keepScreenAwake: nextVal,
          study: {
            ...settings.study,
            keepScreenAwake: nextVal,
          },
        });
      },
    },
  ];

  const revealAudioSequence = resolveStudyRevealAudioSequence(settings.study);

  const handleUpdateRevealSequence = (nextSequence: AudioSequenceStep[]) => {
    const derived = deriveAudioBooleansFromSequence(nextSequence);
    setSettings({
      ...settings,
      study: {
        ...settings.study,
        revealAudioSequence: nextSequence,
        autoPlayAudioOnReveal: derived.word,
        autoPlayGrammarFormOnReveal: derived.partizipII,
        autoPlayPersianMeaningOnReveal: derived.persianMeaning,
        autoPlayExampleOnReveal: derived.germanExample,
        autoPlayTransformedExampleOnReveal: derived.transformedExample,
      },
    });
  };

  const currentRewardLevel: VisualRewardLevel = settings.visualRewards || "full";

  return (
    <SettingsPageShell>
      <SettingsSubpageHeader title={t.settings.categoryStudyTitle} />

      <main className="flex-1 px-4 pt-1.5 pb-4 flex flex-col gap-3.5">
        <SettingsSavedBanner />

        {/* 1. Leitner Box Intervals */}
        <section className={`${SETTINGS_CARD_CLASS} space-y-3`}>
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-[10px] bg-[#ECE9FF] dark:bg-[#2F2466] text-[#5B4AF4] dark:text-[#9E8FFF] flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-[18px]">
                schedule
              </span>
            </div>
            <h2
              className={`text-[13.5px] font-extrabold text-[#15192C] dark:text-white ${
                isRTL ? "font-card-title-fa" : "font-sans"
              }`}
            >
              {t.settings.intervalsTitle}
            </h2>
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => applyIntervalPreset("spaced")}
              className={`py-2 px-2 rounded-[11px] border text-[11px] font-bold transition-all active:scale-95 cursor-pointer ${
                isSpacedPreset
                  ? "bg-[#ECE9FF] dark:bg-[#2F2466] text-[#5B4AF4] dark:text-[#B4A8FF] border-[#635BFF]/40"
                  : "bg-[#F5F6FC] dark:bg-[#141826] text-slate-600 dark:text-[#A4ACC2] border-slate-200/80 dark:border-[#2A314A] hover:text-[#15192C] dark:hover:text-white"
              }`}
            >
              {t.settings.optimalIntervals}
            </button>
            <button
              type="button"
              onClick={() => applyIntervalPreset("classic")}
              className={`py-2 px-2 rounded-[11px] border text-[11px] font-bold transition-all active:scale-95 cursor-pointer ${
                isClassicPreset
                  ? "bg-[#ECE9FF] dark:bg-[#2F2466] text-[#5B4AF4] dark:text-[#B4A8FF] border-[#635BFF]/40"
                  : "bg-[#F5F6FC] dark:bg-[#141826] text-slate-600 dark:text-[#A4ACC2] border-slate-200/80 dark:border-[#2A314A] hover:text-[#15192C] dark:hover:text-white"
              }`}
            >
              {t.settings.classicIntervals}
            </button>
          </div>

          <div className="grid grid-cols-5 gap-1.5">
            {[1, 2, 3, 4, 5].map((boxNum) => (
              <div key={boxNum} className="flex flex-col items-center gap-1">
                <span className="text-[10.5px] font-bold text-slate-500 dark:text-[#9CA4BC]">
                  {t.common.box} {formatNumber(boxNum)}
                </span>
                <div className="flex items-center justify-center bg-[#F5F6FC] dark:bg-[#141826] border border-slate-200/90 dark:border-[#2E354E] focus-within:border-[#635BFF] rounded-[11px] p-1.5 w-full">
                  <input
                    type="number"
                    min={1}
                    max={180}
                    aria-label={`${t.common.box} ${boxNum}`}
                    value={
                      settings.leitnerIntervals[
                        boxNum as keyof LeitnerIntervals
                      ]
                    }
                    onChange={(e) => {
                      const val = parseInt(e.target.value, 10);
                      if (!isNaN(val) && val > 0) {
                        setSettings({
                          ...settings,
                          leitnerIntervals: {
                            ...settings.leitnerIntervals,
                            [boxNum]: val,
                          },
                        });
                      }
                    }}
                    className="w-full text-center text-[13px] font-extrabold bg-transparent text-[#5B4AF4] dark:text-[#A394FF] focus:outline-none tabular-nums"
                  />
                </div>
                <span className="text-[10px] text-slate-500 dark:text-[#9CA4BC]">
                  {isRTL ? "روز" : language === "de" ? "Tage" : "days"}
                </span>
              </div>
            ))}
          </div>
        </section>

        {/* 2. Study Behavior & Automatic Study Audio */}
        <section className={`${SETTINGS_CARD_CLASS} space-y-2.5`}>
          <div className="flex items-center gap-2 pb-1">
            <div className="w-8 h-8 rounded-[10px] bg-[#ECE9FF] dark:bg-[#2F2466] text-[#5B4AF4] dark:text-[#9E8FFF] flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-[18px]">
                psychology
              </span>
            </div>
            <h2
              className={`text-[13.5px] font-extrabold text-[#15192C] dark:text-white ${
                isRTL ? "font-card-title-fa" : "font-sans"
              }`}
            >
              {t.settings.studySettings}
            </h2>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-[#282F45]">
            {studyToggles.map((item) => (
              <div
                key={item.id}
                className="flex items-center justify-between gap-3 py-2.5 first:pt-0.5 last:pb-0.5"
              >
                <div className="min-w-0">
                  <p className="text-[12.5px] font-bold text-[#15192C] dark:text-white flex items-center gap-1.5 leading-snug">
                    {item.icon && (
                      <span className="material-symbols-outlined text-[15px] text-[#5B4AF4] dark:text-[#9E8FFF] shrink-0">
                        {item.icon}
                      </span>
                    )}
                    <span>{item.label}</span>
                  </p>
                  {item.sub && (
                    <p className="text-[10.5px] text-slate-500 dark:text-[#9CA4BC] leading-snug mt-0.5">
                      {item.sub}
                    </p>
                  )}
                </div>
                <SettingsSwitch
                  id={item.id}
                  checked={item.checked}
                  ariaLabel={item.label}
                  onChange={item.onToggle}
                />
              </div>
            ))}
          </div>

          <div className="pt-2.5 border-t border-slate-100 dark:border-[#282F45] space-y-2">
            <span className="text-[11px] font-bold text-slate-400 dark:text-[#8E96B0] block">
              {t.studySetup.audioTriggerRevealGroup}
            </span>
            <AudioSequenceBuilder
              requireAtLeastOne={false}
              showHeader
              steps={revealAudioSequence}
              onChange={handleUpdateRevealSequence}
            />
          </div>
        </section>

        {/* 3. Visual Rewards */}
        <section className={`${SETTINGS_CARD_CLASS} space-y-2.5`}>
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-[10px] bg-[#ECE9FF] dark:bg-[#2F2466] text-[#5B4AF4] dark:text-[#9E8FFF] flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-[18px]">
                auto_awesome
              </span>
            </div>
            <h2
              className={`text-[13.5px] font-extrabold text-[#15192C] dark:text-white ${
                isRTL ? "font-card-title-fa" : "font-sans"
              }`}
            >
              {t.settings.visualRewardsTitle}
            </h2>
          </div>

          <div className="grid grid-cols-3 gap-2">
            {(
              [
                {
                  id: "full",
                  label: t.settings.visualRewardsFull,
                  icon: "celebration",
                },
                {
                  id: "subtle",
                  label: t.settings.visualRewardsSubtle,
                  icon: "sentiment_satisfied",
                },
                {
                  id: "off",
                  label: t.settings.visualRewardsOff,
                  icon: "block",
                },
              ] as const
            ).map((opt) => {
              const isSelected = currentRewardLevel === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() =>
                    setSettings({
                      ...settings,
                      visualRewards: opt.id as VisualRewardLevel,
                    })
                  }
                  className={`py-2 px-2 rounded-[13px] border text-[11.5px] font-bold flex flex-col items-center gap-1 transition-all active:scale-95 cursor-pointer ${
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

          <p className="px-2.5 py-2 rounded-[11px] bg-[#F5F6FC] dark:bg-[#141826] border border-slate-200/60 dark:border-[#282F45] text-[10.5px] text-slate-500 dark:text-[#9CA4BC]">
            {currentRewardLevel === "full" && t.settings.visualRewardsFullDesc}
            {currentRewardLevel === "subtle" &&
              t.settings.visualRewardsSubtleDesc}
            {currentRewardLevel === "off" && t.settings.visualRewardsOffDesc}
          </p>
        </section>

        <SettingsSaveButton />
      </main>
    </SettingsPageShell>
  );
};
