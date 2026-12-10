import React, { useEffect, useState } from "react";
import { AudioService, type AudioPlaybackState } from "../../services/AudioService";
import { useLanguage } from "../../context/LanguageContext";

interface AudioButtonProps {
  text: string;
  className?: string;
  size?: "sm" | "md" | "lg";
  title?: string;
  language?: string;
}

export const AudioButton: React.FC<AudioButtonProps> = ({
  text,
  className = "",
  size = "md",
  title,
  language = "de",
}) => {
  const { t, isRTL } = useLanguage();
  const [playbackState, setPlaybackState] = useState<AudioPlaybackState>("idle");

  const cleanText = (text || "").trim().toLowerCase();

  // Listen to centralized AudioService lifecycle events
  useEffect(() => {
    // Sync initial state if this audio is already playing
    const current = AudioService.getCurrentState();
    if (
      current.state !== "idle" &&
      current.text.trim().toLowerCase() === cleanText
    ) {
      setPlaybackState(current.state);
    } else {
      setPlaybackState("idle");
    }

    const unsubscribe = AudioService.subscribe((event) => {
      if (event.text.trim().toLowerCase() === cleanText) {
        if (event.state === "loading" || event.state === "playing") {
          setPlaybackState(event.state);
        } else {
          setPlaybackState("idle");
        }
      } else {
        // Another audio item started, this button goes back to idle
        setPlaybackState("idle");
      }
    });

    return unsubscribe;
  }, [cleanText]);

  const isLoading = playbackState === "loading";
  const isPlaying = playbackState === "playing";

  const defaultTitle =
    language === "fa"
      ? isRTL
        ? "پخش صوت فارسی"
        : "Play Persian audio"
      : language === "en"
      ? isRTL
        ? "پخش صوت انگلیسی"
        : "Play English audio"
      : t.common.pronunciation;
  const resolvedTitle =
    isLoading
      ? t.common.audioLoading
      : isPlaying
      ? t.common.audioPlaying
      : title || defaultTitle;

  const handleClick = async (e: React.MouseEvent) => {
    e.stopPropagation();

    // Synchronously prime mobile audio engine during direct user gesture
    AudioService.unlockAudio();

    // If currently active for this exact text, toggle stop
    if (isPlaying || isLoading) {
      AudioService.stop();
      return;
    }

    try {
      await AudioService.speak({ text, language });
    } catch {
      // AudioService handles errors and transitions back to idle
    }
  };

  const sizeClasses = {
    sm: "w-8 h-8 rounded-[10px] text-[16px]",
    md: "w-10 h-10 rounded-[12px] text-[20px]",
    lg: "w-11 h-11 rounded-[14px] text-[22px]",
  }[size];

  const iconFontSize = size === "sm" ? "17px" : size === "lg" ? "22px" : "20px";

  return (
    <button
      type="button"
      onClick={handleClick}
      onTouchStart={() => AudioService.unlockAudio()}
      aria-label={resolvedTitle}
      title={resolvedTitle}
      aria-busy={isLoading}
      className={`${sizeClasses} bg-[#ECE9FF]/80 dark:bg-[#2B235D] flex items-center justify-center text-[#5B4AF4] dark:text-[#A89AFF] hover:bg-[#E1DCFF] dark:hover:bg-[#352B72] active:scale-95 transition-all border border-indigo-200/70 dark:border-[#4D4199]/50 shrink-0 cursor-pointer ${
        isPlaying ? "ring-2 ring-[#6D5DFB]/45 bg-[#E1DCFF] dark:bg-[#392E7A]" : ""
      } ${className}`}
    >
      {isLoading ? (
        <span
          className="material-symbols-outlined animate-spin text-[#5B4AF4] dark:text-[#A89AFF]"
          style={{ fontSize: iconFontSize }}
        >
          progress_activity
        </span>
      ) : (
        <span
          className={`material-symbols-outlined ${isPlaying ? "text-[#5B4AF4] dark:text-[#B9ADFF] animate-pulse" : ""}`}
          style={{
            fontSize: iconFontSize,
            fontVariationSettings: isPlaying ? "'FILL' 1" : undefined,
          }}
        >
          volume_up
        </span>
      )}
    </button>
  );
};
