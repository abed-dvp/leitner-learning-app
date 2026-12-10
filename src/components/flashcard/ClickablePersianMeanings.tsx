import React, { useState, useEffect, useRef } from "react";
import {
  parsePersianMeanings,
  removePersianMeaningAt,
} from "../../utils/persianMeaningParser";
import { useLanguage } from "../../context/LanguageContext";

interface ClickablePersianMeaningsProps {
  value: string;
  disabled?: boolean;
  onUpdate: (nextMeaning: string) => void;
  onActiveChange?: (isActive: boolean) => void;
  inline?: boolean;
}

const UNDO_TIMEOUT_MS = 5000;
const LAST_MEANING_NOTICE_MS = 2600;

export const ClickablePersianMeanings: React.FC<ClickablePersianMeaningsProps> = ({
  value,
  disabled = false,
  onUpdate,
  onActiveChange,
  inline = false,
}) => {
  const { t, direction, isRTL } = useLanguage();
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const [undoState, setUndoState] = useState<{
    previousValue: string;
    removedText: string;
  } | null>(null);

  const containerRef = useRef<HTMLSpanElement | HTMLDivElement | null>(null);
  const undoRef = useRef<HTMLSpanElement | null>(null);
  const undoTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const noticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const segments = parsePersianMeanings(value);
  const canDelete = segments.length > 1;

  // Notify parent (e.g. Quick Review Auto Mode) when contextual UI or Undo is open
  const isActive = selectedIndex !== null || undoState !== null;
  useEffect(() => {
    if (onActiveChange) {
      onActiveChange(isActive);
    }
  }, [isActive, onActiveChange]);

  // Cleanup timers on unmount
  useEffect(() => {
    return () => {
      if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
      if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
      if (onActiveChange) onActiveChange(false);
    };
  }, []);

  // Dismiss contextual menu or undo banner on outside click/tap or Escape key
  useEffect(() => {
    if (selectedIndex === null && undoState === null) return;

    const handleOutsidePointer = (e: MouseEvent | TouchEvent) => {
      if (!(e.target instanceof Node)) return;

      if (
        selectedIndex !== null &&
        containerRef.current &&
        !containerRef.current.contains(e.target)
      ) {
        if (noticeTimerRef.current) {
          clearTimeout(noticeTimerRef.current);
          noticeTimerRef.current = null;
        }
        setSelectedIndex(null);
      }

      if (
        undoState !== null &&
        (!undoRef.current || !undoRef.current.contains(e.target))
      ) {
        if (undoTimerRef.current) {
          clearTimeout(undoTimerRef.current);
          undoTimerRef.current = null;
        }
        setUndoState(null);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        if (noticeTimerRef.current) {
          clearTimeout(noticeTimerRef.current);
          noticeTimerRef.current = null;
        }
        if (undoTimerRef.current) {
          clearTimeout(undoTimerRef.current);
          undoTimerRef.current = null;
        }
        setSelectedIndex(null);
        setUndoState(null);
      }
    };

    document.addEventListener("mousedown", handleOutsidePointer, true);
    document.addEventListener("touchstart", handleOutsidePointer, true);
    window.addEventListener("keydown", handleKeyDown, true);

    return () => {
      document.removeEventListener("mousedown", handleOutsidePointer, true);
      document.removeEventListener("touchstart", handleOutsidePointer, true);
      window.removeEventListener("keydown", handleKeyDown, true);
    };
  }, [selectedIndex, undoState]);

  // If the underlying value no longer contains the selected index, clear selection
  useEffect(() => {
    if (selectedIndex !== null && selectedIndex >= segments.length) {
      setSelectedIndex(null);
    }
  }, [value, selectedIndex, segments.length]);

  const clearNoticeTimer = () => {
    if (noticeTimerRef.current) {
      clearTimeout(noticeTimerRef.current);
      noticeTimerRef.current = null;
    }
  };

  const clearUndoTimer = () => {
    if (undoTimerRef.current) {
      clearTimeout(undoTimerRef.current);
      undoTimerRef.current = null;
    }
  };

  const openMenuForIndex = (idx: number) => {
    clearNoticeTimer();
    if (selectedIndex === idx) {
      setSelectedIndex(null);
      return;
    }
    setSelectedIndex(idx);
    // Auto-dismiss non-deletable notice after a short moment
    if (segments.length <= 1) {
      noticeTimerRef.current = setTimeout(() => {
        setSelectedIndex(null);
      }, LAST_MEANING_NOTICE_MS);
    }
  };

  const handleSegmentClick = (e: React.MouseEvent, idx: number) => {
    e.stopPropagation();
    openMenuForIndex(idx);
  };

  const handleSegmentKeyDown = (e: React.KeyboardEvent, idx: number) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      e.stopPropagation();
      openMenuForIndex(idx);
    }
  };

  const handleConfirmDelete = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (selectedIndex === null) return;

    const result = removePersianMeaningAt(value, selectedIndex);
    setSelectedIndex(null);
    clearNoticeTimer();

    if (!result.changed || !result.removedText) {
      return;
    }

    const previousValue = value;
    onUpdate(result.nextMeaning);

    clearUndoTimer();
    setUndoState({
      previousValue,
      removedText: result.removedText,
    });

    undoTimerRef.current = setTimeout(() => {
      setUndoState(null);
      undoTimerRef.current = null;
    }, UNDO_TIMEOUT_MS);
  };

  const handleUndo = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!undoState) return;
    const restoreValue = undoState.previousValue;
    clearUndoTimer();
    setUndoState(null);
    onUpdate(restoreValue);
  };

  const handleDismissMenu = (e: React.MouseEvent) => {
    e.stopPropagation();
    clearNoticeTimer();
    setSelectedIndex(null);
  };

  const handleDismissUndo = (e: React.MouseEvent) => {
    e.stopPropagation();
    clearUndoTimer();
    setUndoState(null);
  };

  // Fallback for disabled mode or unparseable empty text: render verbatim
  if (disabled || segments.length === 0) {
    return <>{value}</>;
  }

  const WrapperTag = inline ? "span" : "div";

  return (
    <WrapperTag
      ref={containerRef as any}
      data-meaning-text={value}
      className={inline ? "inline" : "relative"}
      onTouchStart={(e) => e.stopPropagation()}
      onTouchEnd={(e) => e.stopPropagation()}
    >
      {segments.map((seg, idx) => {
        const isSelected = selectedIndex === idx;
        return (
          <React.Fragment key={`${idx}-${seg.text}`}>
            <span
              role="button"
              tabIndex={0}
              onClick={(e) => handleSegmentClick(e, idx)}
              onKeyDown={(e) => handleSegmentKeyDown(e, idx)}
              onTouchStart={(e) => e.stopPropagation()}
              onTouchEnd={(e) => e.stopPropagation()}
              className={`cursor-pointer rounded-sm transition-colors ${
                isSelected
                  ? "bg-rose-500/15 text-rose-700 dark:text-rose-300"
                  : ""
              }`}
            >
              {seg.text}
            </span>
            {seg.separatorAfter && <span>{seg.separatorAfter}</span>}
          </React.Fragment>
        );
      })}

      {/* Small contextual delete popover when a meaning is tapped */}
      {selectedIndex !== null && segments[selectedIndex] && (
        <span
          role="dialog"
          aria-label={t.flashcardLabels.deleteThisMeaning}
          dir={direction}
          onClick={(e) => e.stopPropagation()}
          onTouchStart={(e) => e.stopPropagation()}
          onTouchEnd={(e) => e.stopPropagation()}
          className={`absolute top-full mt-1.5 z-40 ${
            isRTL ? "right-0" : "left-0"
          } inline-flex items-center gap-1.5 px-2 py-1.5 rounded-xl bg-surface-container-lowest border border-outline-variant/40 shadow-lg text-[11.5px] font-medium whitespace-nowrap max-w-[calc(100vw-3rem)] ${
            isRTL ? "font-body-fa" : "font-sans"
          }`}
        >
          {canDelete ? (
            <>
              <button
                type="button"
                onClick={handleConfirmDelete}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-rose-500/12 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 font-bold transition-colors active:scale-95 cursor-pointer"
              >
                <span className="material-symbols-outlined text-[14px]">delete</span>
                <span>{t.flashcardLabels.deleteThisMeaning}</span>
              </button>
              <button
                type="button"
                onClick={handleDismissMenu}
                className="inline-flex items-center justify-center px-2 py-1 rounded-lg text-secondary hover:text-on-surface hover:bg-surface-container-low transition-colors active:scale-95 cursor-pointer"
              >
                {t.common.cancel}
              </button>
            </>
          ) : (
            <>
              <span className="text-secondary px-1 text-[11px]">
                {t.flashcardLabels.cannotDeleteLastMeaning}
              </span>
              <button
                type="button"
                onClick={handleDismissMenu}
                aria-label={t.common.close}
                className="w-5 h-5 inline-flex items-center justify-center rounded-md text-secondary hover:text-on-surface hover:bg-surface-container-low transition-colors cursor-pointer"
              >
                <span className="material-symbols-outlined text-[14px]">close</span>
              </button>
            </>
          )}
        </span>
      )}

      {/* Brief Undo action after deletion */}
      {undoState && selectedIndex === null && (
        <span
          ref={undoRef}
          role="status"
          dir={direction}
          onClick={(e) => e.stopPropagation()}
          onTouchStart={(e) => e.stopPropagation()}
          onTouchEnd={(e) => e.stopPropagation()}
          className={`absolute top-full mt-1.5 z-40 ${
            isRTL ? "right-0" : "left-0"
          } inline-flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-surface-container-lowest border border-indigo-200/70 dark:border-outline-variant/40 shadow-lg text-[11.5px] font-medium whitespace-nowrap ${
            isRTL ? "font-body-fa" : "font-sans"
          }`}
        >
          <span className="text-secondary">{t.flashcardLabels.meaningDeleted}</span>
          <button
            type="button"
            onClick={handleUndo}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-primary/12 hover:bg-primary/20 text-primary font-bold transition-colors active:scale-95 cursor-pointer"
          >
            <span className="material-symbols-outlined text-[14px]">undo</span>
            <span>{t.flashcardLabels.undo}</span>
          </button>
          <button
            type="button"
            onClick={handleDismissUndo}
            aria-label={t.common.close}
            className="w-5 h-5 inline-flex items-center justify-center rounded-md text-secondary hover:text-on-surface hover:bg-surface-container-low transition-colors cursor-pointer"
          >
            <span className="material-symbols-outlined text-[13px]">close</span>
          </button>
        </span>
      )}
    </WrapperTag>
  );
};
