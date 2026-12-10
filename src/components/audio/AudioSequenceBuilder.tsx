import React, { useState } from "react";
import { useLanguage } from "../../context/LanguageContext";
import type { AudioSequenceStep, AudioStepType } from "../../types";
import {
  AUDIO_STEP_TYPES,
  MAX_AUDIO_SEQUENCE_STEPS,
  addAudioStep,
  deleteAudioStep,
  moveAudioStep,
  toggleAudioStep,
  validateAudioSequence,
} from "../../utils/audioSequence";

export interface AudioSequenceBuilderProps {
  steps: AudioSequenceStep[];
  onChange: (nextSteps: AudioSequenceStep[]) => void;
  requireAtLeastOne?: boolean;
  compact?: boolean;
  showHeader?: boolean;
  headerExtra?: React.ReactNode;
  onStepToggled?: (step: AudioSequenceStep, nextEnabled: boolean) => void;
  onStepDeleted?: (step: AudioSequenceStep) => void;
}

export const AudioSequenceBuilder: React.FC<AudioSequenceBuilderProps> = ({
  steps,
  onChange,
  requireAtLeastOne = true,
  compact = false,
  showHeader = true,
  headerExtra,
  onStepToggled,
  onStepDeleted,
}) => {
  const { t, isRTL, formatNumber } = useLanguage();
  const [isAddPickerOpen, setIsAddPickerOpen] = useState(false);
  const [draggedIndex, setDraggedIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);

  const getStepLabel = (type: AudioStepType): string => {
    switch (type) {
      case "word":
        return t.quickReview.shortWordAudio;
      case "persianMeaning":
        return t.quickReview.shortMeaningAudio;
      case "partizipII":
        return t.quickReview.shortPartizipAudio;
      case "germanExample":
        return t.quickReview.shortExampleAudio;
      case "transformedExample":
        return t.quickReview.shortTransformedExampleAudio;
    }
  };

  const validation = validateAudioSequence(steps);
  const isAtMaxSteps = steps.length >= MAX_AUDIO_SEQUENCE_STEPS;

  const handleAdd = (type: AudioStepType) => {
    const next = addAudioStep(steps, type);
    onChange(next);
    setIsAddPickerOpen(false);
  };

  const handleToggle = (step: AudioSequenceStep) => {
    const nextEnabled = !step.enabled;
    const next = toggleAudioStep(steps, step.id);
    onChange(next);
    onStepToggled?.(step, nextEnabled);
  };

  const handleDelete = (step: AudioSequenceStep) => {
    const next = deleteAudioStep(steps, step.id);
    onChange(next);
    onStepDeleted?.(step);
  };

  const handleMove = (fromIndex: number, toIndex: number) => {
    const next = moveAudioStep(steps, fromIndex, toIndex);
    if (next !== steps) {
      onChange(next);
    }
  };

  const handleDragStart = (
    e: React.DragEvent<HTMLDivElement>,
    index: number
  ) => {
    setDraggedIndex(index);
    setDragOverIndex(index);
    try {
      e.dataTransfer.effectAllowed = "move";
      e.dataTransfer.setData("text/plain", String(index));
    } catch {}
  };

  const handleDragOver = (
    e: React.DragEvent<HTMLDivElement>,
    index: number
  ) => {
    e.preventDefault();
    try {
      e.dataTransfer.dropEffect = "move";
    } catch {}
    if (dragOverIndex !== index) {
      setDragOverIndex(index);
    }
  };

  const handleDrop = (
    e: React.DragEvent<HTMLDivElement>,
    targetIndex: number
  ) => {
    e.preventDefault();
    let sourceIndex = draggedIndex;
    if (sourceIndex === null) {
      try {
        const parsed = parseInt(e.dataTransfer.getData("text/plain"), 10);
        if (Number.isInteger(parsed)) sourceIndex = parsed;
      } catch {}
    }
    if (sourceIndex !== null && sourceIndex !== targetIndex) {
      handleMove(sourceIndex, targetIndex);
    }
    setDraggedIndex(null);
    setDragOverIndex(null);
  };

  const handleDragEnd = () => {
    setDraggedIndex(null);
    setDragOverIndex(null);
  };

  return (
    <div className={compact ? "space-y-2" : "space-y-2.5"}>
      {showHeader && (
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-[11.5px] font-bold text-slate-500 dark:text-[#9CA4BC] truncate">
              {t.audioSequence.title}
            </span>
            <span className="text-[11px] font-semibold text-slate-400 dark:text-[#7E87A3] tabular-nums shrink-0">
              {t.audioSequence.stepCountLabel
                .replace("{enabled}", formatNumber(validation.enabledCount))
                .replace("{total}", formatNumber(validation.totalCount))}
            </span>
          </div>
          {headerExtra && <div className="shrink-0">{headerExtra}</div>}
        </div>
      )}

      {steps.length === 0 ? (
        <div className="rounded-[12px] border border-dashed border-slate-200 dark:border-[#2E354E] bg-slate-50/70 dark:bg-[#141827]/70 px-3 py-3 text-center text-[11.5px] font-medium text-slate-500 dark:text-[#9CA4BC]">
          {t.audioSequence.emptyList}
        </div>
      ) : (
        <div className="space-y-1.5" data-testid="audio-sequence-list">
          {steps.map((step, index) => {
            const label = getStepLabel(step.type);
            const isDragging = draggedIndex === index;
            const isDropTarget =
              dragOverIndex === index &&
              draggedIndex !== null &&
              draggedIndex !== index;

            return (
              <div
                key={step.id}
                data-testid={`audio-step-row-${index}`}
                data-step-id={step.id}
                data-step-type={step.type}
                data-step-enabled={String(step.enabled)}
                draggable
                onDragStart={(e) => handleDragStart(e, index)}
                onDragOver={(e) => handleDragOver(e, index)}
                onDrop={(e) => handleDrop(e, index)}
                onDragEnd={handleDragEnd}
                className={`flex items-center gap-1.5 rounded-[12px] border px-2 transition-colors ${
                  compact ? "py-1.5" : "py-2"
                } ${
                  step.enabled
                    ? "bg-slate-50/85 dark:bg-[#141827] border-slate-200/80 dark:border-[#2C334D]"
                    : "bg-slate-100/50 dark:bg-[#111522]/60 border-slate-200/50 dark:border-[#23293E] opacity-55"
                } ${
                  isDropTarget
                    ? "ring-2 ring-[#635BFF] dark:ring-[#8075FF]"
                    : ""
                } ${isDragging ? "opacity-40" : ""}`}
              >
                {/* Drag handle */}
                <span
                  aria-hidden="true"
                  title={t.audioSequence.dragHandle}
                  className="material-symbols-outlined text-[16px] text-slate-400 dark:text-[#6E7795] cursor-grab active:cursor-grabbing shrink-0 select-none"
                >
                  drag_indicator
                </span>

                {/* Step position */}
                <span className="w-4 text-center text-[11px] font-extrabold text-slate-400 dark:text-[#8E96B0] tabular-nums shrink-0">
                  {formatNumber(index + 1)}
                </span>

                {/* Step type label */}
                <span
                  className={`flex-1 min-w-0 truncate ${
                    compact ? "text-[11.5px]" : "text-[12px]"
                  } font-bold ${
                    step.enabled
                      ? "text-[#15192C] dark:text-[#F4F6FF]"
                      : "text-slate-500 dark:text-[#8E96B0]"
                  }`}
                >
                  {label}
                </span>

                {/* Reorder + Toggle + Delete controls */}
                <div className="flex items-center gap-0.5 shrink-0">
                  <button
                    type="button"
                    data-testid={`audio-step-move-up-${index}`}
                    disabled={index === 0}
                    onClick={() => handleMove(index, index - 1)}
                    aria-label={`${t.audioSequence.moveUp}: ${label}`}
                    title={t.audioSequence.moveUp}
                    className="w-6.5 h-6.5 rounded-lg flex items-center justify-center text-slate-500 dark:text-[#9CA4BC] hover:bg-slate-200/70 dark:hover:bg-[#23293F] hover:text-[#15192C] dark:hover:text-white disabled:opacity-30 disabled:pointer-events-none transition cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-[16px]">
                      keyboard_arrow_up
                    </span>
                  </button>

                  <button
                    type="button"
                    data-testid={`audio-step-move-down-${index}`}
                    disabled={index === steps.length - 1}
                    onClick={() => handleMove(index, index + 1)}
                    aria-label={`${t.audioSequence.moveDown}: ${label}`}
                    title={t.audioSequence.moveDown}
                    className="w-6.5 h-6.5 rounded-lg flex items-center justify-center text-slate-500 dark:text-[#9CA4BC] hover:bg-slate-200/70 dark:hover:bg-[#23293F] hover:text-[#15192C] dark:hover:text-white disabled:opacity-30 disabled:pointer-events-none transition cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-[16px]">
                      keyboard_arrow_down
                    </span>
                  </button>

                  <button
                    type="button"
                    role="switch"
                    data-testid={`audio-step-toggle-${index}`}
                    aria-checked={step.enabled}
                    aria-label={`${
                      step.enabled
                        ? t.audioSequence.disableStep
                        : t.audioSequence.enableStep
                    }: ${label}`}
                    onClick={() => handleToggle(step)}
                    className={`w-9 h-5 rounded-full p-0.5 flex items-center transition-colors cursor-pointer shrink-0 mx-0.5 ${
                      step.enabled
                        ? "bg-[#635BFF] dark:bg-[#6A5AE0]"
                        : "bg-slate-300 dark:bg-[#343C58]"
                    }`}
                  >
                    <div
                      className={`w-4 h-4 rounded-full bg-white shadow-xs transform transition-transform ${
                        step.enabled
                          ? isRTL
                            ? "mr-auto"
                            : "ml-auto"
                          : isRTL
                          ? "ml-auto"
                          : "mr-auto"
                      }`}
                    />
                  </button>

                  <button
                    type="button"
                    data-testid={`audio-step-delete-${index}`}
                    onClick={() => handleDelete(step)}
                    aria-label={`${t.audioSequence.deleteStep}: ${label}`}
                    title={t.audioSequence.deleteStep}
                    className="w-6.5 h-6.5 rounded-lg flex items-center justify-center text-slate-400 dark:text-[#7E87A3] hover:text-rose-500 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 transition cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-[16px]">
                      delete_outline
                    </span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Validation / Empty Enabled Warning */}
      {!validation.isValid && requireAtLeastOne && (
        <p
          role="alert"
          data-testid="audio-sequence-validation-error"
          className="text-[11px] font-semibold text-rose-500 dark:text-rose-400 bg-rose-50/80 dark:bg-rose-500/10 border border-rose-200/70 dark:border-rose-500/25 rounded-[10px] px-2.5 py-1.5 flex items-center gap-1.5"
        >
          <span className="material-symbols-outlined text-[14px] shrink-0">
            error
          </span>
          <span>{t.audioSequence.allDisabledError}</span>
        </p>
      )}

      {!validation.isValid && !requireAtLeastOne && (
        <p
          data-testid="audio-sequence-study-note"
          className="text-[11px] font-medium text-slate-500 dark:text-[#9CA4BC] bg-slate-50 dark:bg-[#141827] border border-slate-200/70 dark:border-[#262C42] rounded-[10px] px-2.5 py-1.5 flex items-center gap-1.5"
        >
          <span className="material-symbols-outlined text-[14px] shrink-0 text-[#635BFF] dark:text-[#9E8FFF]">
            info
          </span>
          <span>{t.audioSequence.studyAllDisabledNote}</span>
        </p>
      )}

      {/* Add Step Control & Inline Picker */}
      {isAtMaxSteps ? (
        <p className="text-[11px] font-medium text-slate-500 dark:text-[#9CA4BC]">
          {t.audioSequence.maxStepsReached}
        </p>
      ) : (
        <div className="space-y-1.5">
          <button
            type="button"
            data-testid="add-audio-step-trigger"
            onClick={() => setIsAddPickerOpen((prev) => !prev)}
            aria-expanded={isAddPickerOpen}
            className="w-full h-8.5 rounded-[11px] border border-dashed border-[#635BFF]/45 dark:border-[#8075FF]/45 bg-[#ECE9FF]/45 dark:bg-[#2F2466]/35 hover:bg-[#ECE9FF]/80 dark:hover:bg-[#2F2466]/55 text-[#5B4AF4] dark:text-[#B4A8FF] text-[12px] font-bold flex items-center justify-center gap-1.5 transition cursor-pointer active:scale-[0.99]"
          >
            <span className="material-symbols-outlined text-[16px]">
              {isAddPickerOpen ? "close" : "add"}
            </span>
            <span>
              {isAddPickerOpen
                ? t.audioSequence.cancelAdd
                : t.audioSequence.addStep}
            </span>
          </button>

          {isAddPickerOpen && (
            <div
              data-testid="add-audio-step-picker"
              className="rounded-[12px] border border-indigo-200/70 dark:border-[#343C58] bg-slate-50 dark:bg-[#141827] p-2 space-y-1.5"
            >
              <p className="text-[10.5px] font-bold text-slate-500 dark:text-[#9CA4BC] px-0.5">
                {t.audioSequence.chooseTypeToAdd}
              </p>
              <div className="grid grid-cols-2 gap-1.5">
                {AUDIO_STEP_TYPES.map((type) => (
                  <button
                    key={type}
                    type="button"
                    data-testid={`add-audio-step-option-${type}`}
                    onClick={() => handleAdd(type)}
                    className={`h-8 px-2.5 rounded-[9px] bg-white dark:bg-[#1A1F31] border border-slate-200/90 dark:border-[#2E354E] hover:border-[#635BFF] dark:hover:border-[#8075FF] text-[#15192C] dark:text-[#F4F6FF] text-[11px] font-bold flex items-center justify-between gap-1 transition cursor-pointer active:scale-[0.98] ${
                      type === "transformedExample" ? "col-span-2" : ""
                    }`}
                  >
                    <span className="truncate">{getStepLabel(type)}</span>
                    <span className="material-symbols-outlined text-[15px] text-[#635BFF] dark:text-[#A394FF] shrink-0">
                      add_circle
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
