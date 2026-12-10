import React from "react";
import { useLanguage } from "../../context/LanguageContext";
import { ALLOWED_SPEED_OPTIONS } from "../../services/AudioService";
import { useSettingsDraft } from "./SettingsContext";
import {
  SETTINGS_CARD_CLASS,
  SettingsPageShell,
  SettingsSaveButton,
  SettingsSavedBanner,
  SettingsSubpageHeader,
} from "./SettingsUI";

export const SettingsAudioPage: React.FC = () => {
  const { t, isRTL, formatNumber } = useLanguage();
  const {
    settings,
    setSettings,
    cachedClipsCount,
    testingVoice,
    handleTestVoice,
    handleClearAudioCache,
    openAudioDiagnosticModal,
  } = useSettingsDraft();

  return (
    <SettingsPageShell>
      <SettingsSubpageHeader title={t.settings.categoryAudioTitle} />

      <main className="flex-1 px-4 pt-1.5 pb-4 flex flex-col gap-3.5">
        <SettingsSavedBanner />

        {/* 1. TTS Voice Providers & Test Playback */}
        <section className={`${SETTINGS_CARD_CLASS} space-y-3`}>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-[10px] bg-[#ECE9FF] dark:bg-[#2F2466] text-[#5B4AF4] dark:text-[#9E8FFF] flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-[18px]">
                  volume_up
                </span>
              </div>
              <h2
                className={`text-[13.5px] font-extrabold text-[#15192C] dark:text-white ${
                  isRTL ? "font-card-title-fa" : "font-sans"
                }`}
              >
                {t.settings.audioSettings}
              </h2>
            </div>
            <span className="text-[10.5px] font-bold text-[#5B4AF4] dark:text-[#A394FF]">
              Google · Edge TTS
            </span>
          </div>

          <div className="rounded-[14px] bg-[#F5F6FC] dark:bg-[#141826] border border-slate-200/70 dark:border-[#282F45] divide-y divide-slate-200/70 dark:divide-[#282F45]">
            {/* German Voice */}
            <div className="p-3 flex items-center justify-between gap-2.5">
              <div className="min-w-0">
                <span className="text-[12.5px] font-bold text-[#15192C] dark:text-white block leading-snug">
                  {t.settings.ttsEngineTitle}
                </span>
                <span className="text-[10.5px] text-slate-500 dark:text-[#9CA4BC] block mt-0.5 leading-snug">
                  {t.settings.ttsEngineDesc}
                </span>
              </div>
              <button
                type="button"
                onClick={() => handleTestVoice("de")}
                disabled={Boolean(testingVoice)}
                title={t.settings.testVoice}
                className="px-2.5 h-8 rounded-[10px] bg-white dark:bg-[#1E2438] text-[#5B4AF4] dark:text-[#A394FF] border border-slate-200/90 dark:border-[#343C58] hover:border-[#635BFF]/50 flex items-center gap-1 text-[11px] font-bold active:scale-95 transition-all cursor-pointer shrink-0 disabled:opacity-60"
              >
                <span
                  className={`material-symbols-outlined text-[16px] ${
                    testingVoice === "de" ? "animate-pulse" : ""
                  }`}
                >
                  {testingVoice === "de" ? "volume_up" : "play_arrow"}
                </span>
                <span>
                  {testingVoice === "de"
                    ? t.settings.voicePlaying
                    : t.settings.testGerman}
                </span>
              </button>
            </div>

            {/* Persian Voice */}
            <div className="p-3 flex items-center justify-between gap-2.5">
              <div className="min-w-0">
                <span className="text-[12.5px] font-bold text-[#15192C] dark:text-white block leading-snug">
                  {t.settings.persianTtsTitle}
                </span>
                <span className="text-[10.5px] text-slate-500 dark:text-[#9CA4BC] block mt-0.5 leading-snug">
                  {t.settings.persianTtsDesc}
                </span>
              </div>
              <button
                type="button"
                onClick={() => handleTestVoice("fa")}
                disabled={Boolean(testingVoice)}
                title={t.settings.testPersian}
                className="px-2.5 h-8 rounded-[10px] bg-white dark:bg-[#1E2438] text-[#5B4AF4] dark:text-[#A394FF] border border-slate-200/90 dark:border-[#343C58] hover:border-[#635BFF]/50 flex items-center gap-1 text-[11px] font-bold active:scale-95 transition-all cursor-pointer shrink-0 disabled:opacity-60"
              >
                <span
                  className={`material-symbols-outlined text-[16px] ${
                    testingVoice === "fa" ? "animate-pulse" : ""
                  }`}
                >
                  {testingVoice === "fa" ? "volume_up" : "play_arrow"}
                </span>
                <span>
                  {testingVoice === "fa"
                    ? t.settings.voicePlaying
                    : t.settings.testPersian}
                </span>
              </button>
            </div>
          </div>

          <p className="text-[10.5px] text-slate-500 dark:text-[#9CA4BC] leading-relaxed">
            {t.settings.audioOfflineNote}
          </p>
        </section>

        {/* 2. Playback Speed */}
        <section className={`${SETTINGS_CARD_CLASS} space-y-2.5`}>
          <div className="flex items-center justify-between text-[12.5px] font-bold">
            <span className="text-[#15192C] dark:text-white">
              {t.settings.speechRateLabel}
            </span>
            <span className="text-[#5B4AF4] dark:text-[#A394FF] tabular-nums">
              {settings.audio.speechRate === 1.0
                ? t.settings.speechRateNormal
                : `${settings.audio.speechRate}x`}
            </span>
          </div>

          <div className="grid grid-cols-4 gap-1.5">
            {ALLOWED_SPEED_OPTIONS.map((rate) => {
              const isSelected = settings.audio.speechRate === rate;
              return (
                <button
                  key={rate}
                  type="button"
                  onClick={() =>
                    setSettings({
                      ...settings,
                      audio: {
                        ...settings.audio,
                        speechRate: rate,
                      },
                    })
                  }
                  className={`py-2 px-1 rounded-[11px] border text-center transition-all active:scale-95 cursor-pointer text-[12px] font-bold tabular-nums ${
                    isSelected
                      ? "bg-[#635BFF] dark:bg-[#6D5DFB] text-white border-[#635BFF] dark:border-[#6D5DFB] shadow-[0_4px_12px_rgba(99,91,255,0.28)]"
                      : "bg-[#F5F6FC] dark:bg-[#141826] text-slate-600 dark:text-[#A4ACC2] border-slate-200/80 dark:border-[#2A314A] hover:text-[#15192C] dark:hover:text-white"
                  }`}
                >
                  <span>{rate === 1.0 ? "1.0x" : `${rate}x`}</span>
                </button>
              );
            })}
          </div>
        </section>

        {/* 3. Offline Audio Cache */}
        <section className={`${SETTINGS_CARD_CLASS}`}>
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <span className="text-[13px] font-extrabold text-[#15192C] dark:text-white block">
                {t.settings.audioCacheTitle}
              </span>
              <span className="text-[11px] text-slate-500 dark:text-[#9CA4BC] block mt-0.5 tabular-nums">
                {t.settings.audioClipsCached.replace(
                  "{count}",
                  formatNumber(cachedClipsCount)
                )}
              </span>
            </div>
            {cachedClipsCount > 0 && (
              <button
                type="button"
                onClick={handleClearAudioCache}
                className="px-3 h-8 rounded-[10px] bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/25 text-[11.5px] font-bold hover:bg-rose-500/15 active:scale-95 transition-all cursor-pointer shrink-0"
              >
                {t.settings.clearAudioCache}
              </button>
            )}
          </div>
        </section>

        {/* 4. Audio Diagnostic Tool */}
        <section className={`${SETTINGS_CARD_CLASS} space-y-3`}>
          <div className="flex items-start gap-2.5">
            <div className="w-8 h-8 rounded-[10px] bg-[#ECE9FF] dark:bg-[#2F2466] text-[#5B4AF4] dark:text-[#9E8FFF] flex items-center justify-center shrink-0 mt-0.5">
              <span className="material-symbols-outlined text-[18px]">
                troubleshoot
              </span>
            </div>
            <div className="min-w-0">
              <h2 className="text-[13px] font-extrabold text-[#15192C] dark:text-white leading-snug">
                {t.settings.audioDiagnosticsTitle}
              </h2>
              <p className="text-[10.5px] text-slate-500 dark:text-[#9CA4BC] leading-relaxed mt-0.5">
                {t.settings.audioDiagnosticsDesc}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={openAudioDiagnosticModal}
            className="w-full h-9.5 rounded-[12px] bg-[#ECE9FF] dark:bg-[#2F2466] text-[#5B4AF4] dark:text-[#B4A8FF] border border-indigo-200/70 dark:border-[#4D4199]/50 hover:brightness-95 font-bold text-[12.5px] flex items-center justify-center gap-1.5 active:scale-[0.98] transition-all cursor-pointer"
          >
            <span className="material-symbols-outlined text-[17px]">
              play_circle
            </span>
            <span>{t.settings.runDiagnostics}</span>
          </button>
        </section>

        <SettingsSaveButton />
      </main>
    </SettingsPageShell>
  );
};
