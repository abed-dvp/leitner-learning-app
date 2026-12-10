import React, { useRef, useState } from "react";
import type { CheckpointMusicTrackMeta } from "../../services/CheckpointMusicStorage";
import { isCustomCheckpointMusicId } from "../../services/CheckpointMusicStorage";
import {
  BUILT_IN_CHECKPOINT_MUSIC_OPTIONS,
  CHECKPOINT_MUSIC_SHUFFLE_ID,
  DEFAULT_CHECKPOINT_MUSIC_ID,
  normalizeCheckpointMusicTrackId,
} from "../../utils/checkpointMusic";

export interface CheckpointMusicControlProps {
  label: string;
  shuffleOptionLabel: string;
  builtInGroupLabel: string;
  personalGroupLabel: string;
  managePersonalMusicLabel: string;
  uploadButtonLabel: string;
  previewAriaLabel: string;
  stopPreviewAriaLabel: string;
  deleteAriaLabel: string;
  localOnlyNote: string;
  missingTrackNotice: string;
  enabled: boolean;
  selectedTrackId: string;
  uploadedTracks: CheckpointMusicTrackMeta[];
  previewingTrackId: string | null;
  isUploading?: boolean;
  errorMessages?: string[];
  isRTL?: boolean;
  defaultUploadedListExpanded?: boolean;
  onToggleEnabled: () => void;
  onSelectTrack: (trackId: string) => void;
  onTogglePreview: (trackId: string) => void;
  onUploadFiles: (files: File[]) => void;
  onDeleteTrack: (trackId: string) => void;
}

export const CheckpointMusicControl: React.FC<CheckpointMusicControlProps> = ({
  label,
  shuffleOptionLabel,
  builtInGroupLabel,
  personalGroupLabel,
  managePersonalMusicLabel,
  uploadButtonLabel,
  previewAriaLabel,
  stopPreviewAriaLabel,
  deleteAriaLabel,
  localOnlyNote,
  missingTrackNotice,
  enabled,
  selectedTrackId,
  uploadedTracks,
  previewingTrackId,
  isUploading = false,
  errorMessages = [],
  isRTL = true,
  defaultUploadedListExpanded = false,
  onToggleEnabled,
  onSelectTrack,
  onTogglePreview,
  onUploadFiles,
  onDeleteTrack,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isUploadedListExpanded, setIsUploadedListExpanded] = useState(
    defaultUploadedListExpanded
  );

  const normalizedSelected = normalizeCheckpointMusicTrackId(selectedTrackId);
  const uploadedIdSet = new Set(uploadedTracks.map((track) => track.id));
  const isMissingSelectedCustomTrack =
    isCustomCheckpointMusicId(normalizedSelected) &&
    !uploadedIdSet.has(normalizedSelected);
  const effectiveSelectValue = isMissingSelectedCustomTrack
    ? DEFAULT_CHECKPOINT_MUSIC_ID
    : normalizedSelected;
  const isPreviewingSelected = previewingTrackId === effectiveSelectValue;

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    if (fileList && fileList.length > 0) {
      onUploadFiles(Array.from(fileList));
    }
    // Reset input value so selecting the same file again still triggers onChange
    e.target.value = "";
  };

  return (
    <div
      data-testid="checkpoint-music-control"
      className="pt-2 border-t border-slate-100 dark:border-[#252B40] space-y-2"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11.5px] font-bold text-[#15192C] dark:text-[#F4F6FF]">
          {label}
        </span>

        <button
          type="button"
          role="switch"
          data-testid="checkpoint-music-toggle"
          aria-label={label}
          aria-checked={enabled}
          onClick={onToggleEnabled}
          className={`w-10 h-5.5 rounded-full p-0.5 flex items-center transition-colors cursor-pointer shrink-0 ${
            enabled
              ? "bg-[#635BFF] dark:bg-[#6A5AE0]"
              : "bg-slate-300 dark:bg-[#343C58]"
          }`}
        >
          <div
            className={`w-4.5 h-4.5 rounded-full bg-white shadow-xs transform transition-transform ${
              enabled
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

      {enabled && (
        <div className="space-y-2">
          {/* Single compact dropdown (Built-in + Personal) + Play/Stop preview button */}
          <div className="flex items-center gap-1.5">
            <select
              data-testid="checkpoint-music-select"
              aria-label={label}
              value={effectiveSelectValue}
              onChange={(e) => onSelectTrack(e.target.value)}
              className="flex-1 min-w-0 h-8.5 px-2.5 rounded-[10px] bg-slate-50 dark:bg-[#141827] border border-slate-200/80 dark:border-[#2E354E] text-[12px] font-bold text-[#15192C] dark:text-white focus:border-[#635BFF] focus:outline-none cursor-pointer truncate"
            >
              <option value={CHECKPOINT_MUSIC_SHUFFLE_ID}>
                {shuffleOptionLabel}
              </option>
              <optgroup label={builtInGroupLabel}>
                {BUILT_IN_CHECKPOINT_MUSIC_OPTIONS.map((option) => (
                  <option key={option.id} value={option.id}>
                    {option.label}
                  </option>
                ))}
              </optgroup>
              {uploadedTracks.length > 0 && (
                <optgroup label={personalGroupLabel}>
                  {uploadedTracks.map((track) => (
                    <option key={track.id} value={track.id}>
                      {track.name}
                    </option>
                  ))}
                </optgroup>
              )}
            </select>

            <button
              type="button"
              data-testid="checkpoint-music-preview"
              onClick={() => onTogglePreview(effectiveSelectValue)}
              aria-label={
                isPreviewingSelected ? stopPreviewAriaLabel : previewAriaLabel
              }
              title={
                isPreviewingSelected ? stopPreviewAriaLabel : previewAriaLabel
              }
              className={`w-8.5 h-8.5 rounded-[10px] border flex items-center justify-center transition active:scale-95 cursor-pointer shrink-0 ${
                isPreviewingSelected
                  ? "bg-[#635BFF] dark:bg-[#6A5AE0] text-white border-[#635BFF] dark:border-[#6A5AE0]"
                  : "bg-[#ECE9FF] dark:bg-[#2F2466] text-[#5B4AF4] dark:text-[#A394FF] border-indigo-200/70 dark:border-[#4D4199]/50 hover:bg-[#E1DCFF] dark:hover:bg-[#3A2D7C]"
              }`}
            >
              <span
                aria-hidden="true"
                className="material-symbols-outlined text-[18px]"
              >
                {isPreviewingSelected ? "stop" : "play_arrow"}
              </span>
            </button>
          </div>

          {/* Compact Upload button */}
          <div className="flex items-center justify-between gap-2">
            <input
              ref={fileInputRef}
              data-testid="checkpoint-music-file-input"
              type="file"
              multiple
              accept="audio/*,.mp3,.m4a,.aac,.wav,.ogg"
              onChange={handleFileChange}
              className="hidden"
            />
            <button
              type="button"
              data-testid="checkpoint-music-upload-button"
              disabled={isUploading}
              onClick={() => fileInputRef.current?.click()}
              className="h-7.5 px-2.5 rounded-[9px] bg-slate-100/90 dark:bg-[#23293F] hover:bg-[#ECE9FF] dark:hover:bg-[#2F2466] text-[#5B4AF4] dark:text-[#A89BFF] border border-slate-200/80 dark:border-[#343C58] text-[11px] font-bold flex items-center gap-1 transition active:scale-[0.98] cursor-pointer disabled:opacity-50"
            >
              <span>{uploadButtonLabel}</span>
            </button>
          </div>

          {/* Missing track notice if selected track was uploaded on another device */}
          {isMissingSelectedCustomTrack && (
            <p
              data-testid="checkpoint-music-missing-notice"
              className="text-[10.5px] text-amber-600 dark:text-amber-400 font-medium leading-snug"
            >
              {missingTrackNotice}
            </p>
          )}

          {/* Upload / storage validation errors */}
          {errorMessages.length > 0 && (
            <div
              role="alert"
              data-testid="checkpoint-music-errors"
              className="space-y-0.5"
            >
              {errorMessages.map((msg, idx) => (
                <p
                  key={`${msg}-${idx}`}
                  className="text-[10.5px] text-rose-500 font-semibold flex items-start gap-1 leading-snug"
                >
                  <span
                    aria-hidden="true"
                    className="material-symbols-outlined text-[13px] mt-0.5 shrink-0"
                  >
                    error
                  </span>
                  <span>{msg}</span>
                </p>
              ))}
            </div>
          )}

          {/* Compact collapsible personal uploaded tracks management section */}
          {uploadedTracks.length > 0 && (
            <div
              data-testid="checkpoint-music-manage-section"
              className="rounded-[10px] bg-slate-50/90 dark:bg-[#141827] border border-slate-200/70 dark:border-[#2A314A] overflow-hidden"
            >
              <button
                type="button"
                data-testid="checkpoint-music-manage-toggle"
                aria-expanded={isUploadedListExpanded}
                aria-controls="checkpoint-music-uploaded-list"
                onClick={() =>
                  setIsUploadedListExpanded((prev) => !prev)
                }
                className="w-full flex items-center justify-between gap-2 px-2.5 py-2 text-[11px] font-bold text-[#15192C] dark:text-[#E2E7FA] hover:bg-slate-100/80 dark:hover:bg-[#1B2136] transition-colors cursor-pointer"
              >
                <span className="flex items-center gap-1 min-w-0 truncate">
                  <span className="truncate">{managePersonalMusicLabel}</span>
                  <span
                    data-testid="checkpoint-music-manage-count"
                    className="text-slate-500 dark:text-[#8E98B5] font-semibold shrink-0"
                  >
                    {`(${uploadedTracks.length})`}
                  </span>
                </span>
                <span
                  aria-hidden="true"
                  className={`material-symbols-outlined text-[16px] text-slate-400 dark:text-[#8E98B5] transition-transform duration-200 shrink-0 ${
                    isUploadedListExpanded ? "rotate-180" : ""
                  }`}
                >
                  expand_more
                </span>
              </button>

              {isUploadedListExpanded && (
                <ul
                  id="checkpoint-music-uploaded-list"
                  data-testid="checkpoint-music-uploaded-list"
                  className="border-t border-slate-200/60 dark:border-[#242B42] divide-y divide-slate-200/60 dark:divide-[#242B42]"
                >
                  {uploadedTracks.map((track) => {
                    const isSelected = effectiveSelectValue === track.id;
                    const isTrackPreviewing = previewingTrackId === track.id;
                    return (
                      <li
                        key={track.id}
                        data-testid={`checkpoint-music-track-item-${track.id}`}
                        className={`flex items-center justify-between gap-1.5 px-2.5 py-1.5 text-[11px] ${
                          isSelected
                            ? "bg-[#ECE9FF]/55 dark:bg-[#2F2466]/35"
                            : ""
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => onSelectTrack(track.id)}
                          className={`flex-1 min-w-0 text-start truncate font-semibold cursor-pointer ${
                            isSelected
                              ? "text-[#5B4AF4] dark:text-[#B4A8FF]"
                              : "text-[#15192C] dark:text-[#E2E7FA]"
                          }`}
                          title={track.name}
                        >
                          {track.name}
                        </button>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            data-testid={`checkpoint-music-track-preview-${track.id}`}
                            onClick={() => onTogglePreview(track.id)}
                            aria-label={
                              isTrackPreviewing
                                ? `${stopPreviewAriaLabel}: ${track.name}`
                                : `${previewAriaLabel}: ${track.name}`
                            }
                            title={
                              isTrackPreviewing
                                ? stopPreviewAriaLabel
                                : previewAriaLabel
                            }
                            className={`w-6.5 h-6.5 rounded-[7px] flex items-center justify-center transition cursor-pointer ${
                              isTrackPreviewing
                                ? "bg-[#635BFF] dark:bg-[#6A5AE0] text-white"
                                : "text-[#5B4AF4] dark:text-[#A394FF] hover:bg-[#ECE9FF] dark:hover:bg-[#2F2466]"
                            }`}
                          >
                            <span
                              aria-hidden="true"
                              className="material-symbols-outlined text-[15px]"
                            >
                              {isTrackPreviewing ? "stop" : "play_arrow"}
                            </span>
                          </button>

                          <button
                            type="button"
                            data-testid={`checkpoint-music-track-delete-${track.id}`}
                            onClick={() => onDeleteTrack(track.id)}
                            aria-label={`${deleteAriaLabel}: ${track.name}`}
                            title={deleteAriaLabel}
                            className="w-6.5 h-6.5 rounded-[7px] text-slate-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-500/15 flex items-center justify-center transition cursor-pointer"
                          >
                            <span
                              aria-hidden="true"
                              className="material-symbols-outlined text-[15px]"
                            >
                              delete
                            </span>
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          )}

          {/* Concise local-device-only storage note */}
          <p
            data-testid="checkpoint-music-local-note"
            className="text-[10px] text-slate-400 dark:text-[#8690AB] font-medium leading-snug"
          >
            {localOnlyNote}
          </p>
        </div>
      )}
    </div>
  );
};
