import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { PersianAudioDiagnosticModal } from "../components/settings/PersianAudioDiagnosticModal";
import { TaskHeader } from "../components/common/TaskHeader";
import { useLanguage } from "../context/LanguageContext";

export const AudioDiagnosticsPage: React.FC = () => {
  const navigate = useNavigate();
  const { direction, language, isRTL } = useLanguage();
  const [isOpen, setIsOpen] = useState(true);

  const copy =
    language === "de"
      ? {
          title: "Audio-Diagnose",
          subtitle: "Hardware- und Software-Prüfung für die mobile Audiowiedergabe",
          heading: "Mobile Audio-Diagnose & Test-Tool",
          description:
            "Dieses Tool führt mehrstufige Tests für Audio-Hardware, Browser-Codecs, TTS-Server-Netzwerk sowie Web-Audio- und Blob-Wiedergabe durch, um Wiedergabeprobleme zu erkennen.",
          openButton: "Diagnose-Testfenster öffnen",
        }
      : isRTL
      ? {
          title: "عیب‌یابی صوت",
          subtitle: "بررسی سخت‌افزاری و نرم‌افزاری پخش صدا روی موبایل",
          heading: "ابزار تست و عیب‌یابی صوت روی موبایل",
          description:
            "این ابزار با انجام آزمایش‌های مرحله‌ای روی سخت‌افزار، کُدک‌های صوتی، شبکه سرور و متدهای پخش Web Audio و Blob، دلیل عدم پخش صوت را استخراج می‌کند.",
          openButton: "باز کردن پنجره تست عیب‌یابی",
        }
      : {
          title: "Audio Diagnostics",
          subtitle: "Inspect hardware and browser audio playback on mobile and desktop",
          heading: "Audio Playback Diagnostic Tool",
          description:
            "This tool runs step-by-step tests on audio hardware, browser codecs, TTS server connectivity, and Web Audio / Blob playback methods to pinpoint playback issues.",
          openButton: "Open Diagnostic Test Window",
        };

  return (
    <div className="flex-1 flex flex-col bg-background pb-20" dir={direction}>
      <TaskHeader
        title={copy.title}
        subtitle={copy.subtitle}
        onBack={() => navigate(-1)}
      />

      <div className="flex-1 max-w-xl w-full mx-auto p-4 flex flex-col items-center justify-center text-center gap-4">
        <div className="w-16 h-16 rounded-2xl bg-primary/10 flex items-center justify-center text-primary">
          <span className="material-symbols-outlined text-[36px]">hearing</span>
        </div>

        <h1 className="text-base font-bold text-on-surface">
          {copy.heading}
        </h1>
        <p className="text-xs text-secondary max-w-md leading-relaxed">
          {copy.description}
        </p>

        <button
          type="button"
          onClick={() => setIsOpen(true)}
          className="mt-2 h-11 px-6 rounded-xl bg-primary-container text-on-primary font-bold text-xs flex items-center gap-2 hover:bg-primary transition shadow-md cursor-pointer active:scale-95"
        >
          <span className="material-symbols-outlined text-[20px]">play_circle</span>
          <span>{copy.openButton}</span>
        </button>
      </div>

      <PersianAudioDiagnosticModal
        isOpen={isOpen}
        onClose={() => {
          setIsOpen(false);
          navigate(-1);
        }}
      />
    </div>
  );
};
