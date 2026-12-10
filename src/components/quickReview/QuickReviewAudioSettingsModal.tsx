import React from "react";
import type { AudioSequenceStep, QuickReviewAudioSettings } from "../../types";
import {
  getEffectiveAudioSequence,
  validateAudioSequence,
} from "../../utils/audioSequence";
import { AudioSequenceBuilder } from "../audio/AudioSequenceBuilder";
import { useLanguage } from "../../context/LanguageContext";

export interface QuickReviewAudioSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  settings: QuickReviewAudioSettings;
  onUpdateSequence: (sequence: AudioSequenceStep[]) => void;
  onStepToggled?: (step: AudioSequenceStep, nextEnabled: boolean) => void;
  onStepDeleted?: (step: AudioSequenceStep) => void;
  onChangeInterval?: (intervalSeconds: number) => void;
  keepScreenAwake?: boolean;
  onToggleKeepScreenAwake?: () => void;
  backgroundPlayback?: boolean;
  onToggleBackgroundPlayback?: () => void;
}

export const QuickReviewAudioSettingsModal: React.FC<
  QuickReviewAudioSettingsModalProps
> = ({
  isOpen,
  onClose,
  settings,
  onUpdateSequence,
  onStepToggled,
  onStepDeleted,
  onChangeInterval,
  keepScreenAwake = true,
  onToggleKeepScreenAwake,
  backgroundPlayback = false,
  onToggleBackgroundPlayback,
}) => {
  const { t, direction, isRTL, formatNumber } = useLanguage();
  if (!isOpen) return null;

  const sequence = getEffectiveAudioSequence(settings);
  const sequenceValidation = validateAudioSequence(sequence);

  const handleSafeClose = () => {
    if (!sequenceValidation.isValid) return;
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/45 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 antialiased animate-in fade-in duration-150"
      onClick={handleSafeClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="quick-review-audio-modal-title"
    >
      <div
        className="w-full max-w-[372px] max-h-[88dvh] overflow-y-auto bg-surface-container-lowest text-on-surface rounded-2xl p-4 border border-indigo-100/60 dark:border-outline-variant/30 shadow-xl space-y-3.5"
        onClick={(e) => e.stopPropagation()}
        dir={direction}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-indigo-100/40 dark:border-outline-variant/20 pb-2.5">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-lg bg-primary/10 flex items-center justify-center text-primary shrink-0">
              <span className="material-symbols-outlined text-[18px]">
                volume_up
              </span>
            </div>
            <div>
              <h2
                id="quick-review-audio-modal-title"
                className={`text-[13px] font-bold text-on-surface ${
                  isRTL ? "font-card-title-fa" : "font-sans"
                }`}
              >
                {t.quickReview.audioModalTitle}
              </h2>
              <p className="text-[10px] text-secondary">
                {t.quickReview.audioPlaylist}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleSafeClose}
            disabled={!sequenceValidation.isValid}
            aria-label={t.common.close}
            className="w-7 h-7 flex items-center justify-center rounded-lg text-secondary hover:text-on-surface hover:bg-surface-container-low transition cursor-pointer disabled:opacity-35 disabled:pointer-events-none"
          >
            <span className="material-symbols-outlined text-[18px]">close</span>
          </button>
        </div>

        {/* Ordered Audio Sequence Builder */}
        <div className="space-y-3 pt-0.5">
          <AudioSequenceBuilder
            compact
            requireAtLeastOne
            steps={sequence}
            onChange={onUpdateSequence}
            onStepToggled={onStepToggled}
            onStepDeleted={onStepDeleted}
          />

          {/* Interval between audio items */}
          {onChangeInterval !== undefined && (
            <div className="border-t border-indigo-100/40 dark:border-outline-variant/20 pt-2.5 space-y-2">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-[12px] font-bold text-on-surface">
                    {t.quickReview.audioInterval}
                  </p>
                  <p className="text-[10px] text-secondary">
                    {t.quickReview.audioIntervalSubtitle}
                  </p>
                </div>
                <span className="text-[11px] font-bold text-primary bg-primary/10 px-2 py-0.5 rounded-md shrink-0 tabular-nums">
                  {formatNumber(settings.intervalSeconds ?? 1)}{" "}
                  {t.quickReview.seconds}
                </span>
              </div>
              <div className="grid grid-cols-4 gap-1.5 pt-0.5">
                {[0.5, 1, 1.5, 2].map((sec) => {
                  const isSelected = (settings.intervalSeconds ?? 1) === sec;
                  return (
                    <button
                      key={sec}
                      type="button"
                      onClick={() => onChangeInterval(sec)}
                      className={`h-7 rounded-lg text-[11px] font-bold border transition cursor-pointer flex items-center justify-center tabular-nums ${
                        isSelected
                          ? "bg-primary-container text-white border-primary-container shadow-xs"
                          : "bg-surface-container-lowest text-secondary border-indigo-100/60 dark:border-outline-variant/30 hover:bg-surface-container-low"
                      }`}
                    >
                      {formatNumber(sec)} {t.quickReview.seconds}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Keep Screen Awake */}
          {onToggleKeepScreenAwake !== undefined && (
            <div className="flex items-center justify-between gap-2 border-t border-indigo-100/40 dark:border-outline-variant/20 pt-2.5">
              <div>
                <p className="text-[12px] font-bold text-on-surface flex items-center gap-1.5">
                  <span className="material-symbols-outlined text-[15px] text-primary-container">
                    {keepScreenAwake ? "lightbulb" : "lightbulb_outline"}
                  </span>
                  <span>{t.studySetup.keepAwake}</span>
                </p>
                <p className="text-[10px] text-secondary">
                  {t.studySetup.keepAwakeSub}
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-label={t.studySetup.keepAwake}
                aria-checked={keepScreenAwake}
                onClick={onToggleKeepScreenAwake}
                className={`w-10 h-5.5 rounded-full p-0.5 flex items-center transition cursor-pointer shrink-0 ${
                  keepScreenAwake
                    ? "bg-primary-container"
                    : "bg-outline-variant/60"
                }`}
              >
                <div
                  className={`w-4.5 h-4.5 rounded-full bg-surface-container-lowest shadow-xs transform transition ${
                    keepScreenAwake
                      ? isRTL
                        ? "mr-auto"
                        : "ml-auto"
                      : isRTL
                      ? "ml-auto"
                      : "mr-auto"
                  }`}
                />
              </button>
            </div>
          )}

          {/* Background Playback (Continue with Screen Locked) */}
          {onToggleBackgroundPlayback !== undefined && (
            <div className="flex items-center justify-between gap-2 border-t border-indigo-100/40 dark:border-outline-variant/20 pt-2.5">
              <div>
                <p className="text-[12px] font-bold text-on-surface flex items-center gap-1.5">
                  <span className="material-symbols-outlined text-[15px] text-primary-container">
                    {backgroundPlayback ? "headphones" : "lock_clock"}
                  </span>
                  <span>{t.quickReview.backgroundPlayback}</span>
                </p>
                <p className="text-[10px] text-secondary">
                  {t.quickReview.backgroundPlaybackSub}
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-label={t.quickReview.backgroundPlayback}
                aria-checked={backgroundPlayback}
                onClick={onToggleBackgroundPlayback}
                className={`w-10 h-5.5 rounded-full p-0.5 flex items-center transition cursor-pointer shrink-0 ${
                  backgroundPlayback
                    ? "bg-primary-container"
                    : "bg-outline-variant/60"
                }`}
              >
                <div
                  className={`w-4.5 h-4.5 rounded-full bg-surface-container-lowest shadow-xs transform transition ${
                    backgroundPlayback
                      ? isRTL
                        ? "mr-auto"
                        : "ml-auto"
                      : isRTL
                      ? "ml-auto"
                      : "mr-auto"
                  }`}
                />
              </button>
            </div>
          )}
        </div>

        {/* Confirm button */}
        <div className="pt-1 border-t border-indigo-100/40 dark:border-outline-variant/20 flex flex-col gap-2">
          <button
            type="button"
            disabled={!sequenceValidation.isValid}
            onClick={handleSafeClose}
            className="w-full h-8.5 rounded-xl bg-primary-container text-on-primary font-bold text-[12px] flex items-center justify-center transition active:scale-95 cursor-pointer hover:bg-primary shadow-2xs disabled:opacity-45 disabled:pointer-events-none"
          >
            {t.common.confirm}
          </button>
        </div>
      </div>
    </div>
  );
};
