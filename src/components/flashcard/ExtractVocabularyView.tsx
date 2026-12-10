import React, { useState, useRef, useEffect } from "react";
import {
  GeminiService,
  getUserFacingErrorMessage,
  type UserFacingError,
} from "../../services/GeminiService";
import { extractGermanVocabularyFromText } from "../../utils/germanVocabularyExtractor";
import { useLanguage } from "../../context/LanguageContext";

interface ExtractedCandidate {
  id: string;
  term: string;
  selected: boolean;
  isEditing?: boolean;
}

interface ExtractVocabularyViewProps {
  onConfirmSelection: (terms: string[]) => void;
  onCancel: () => void;
}

export const ExtractVocabularyView: React.FC<ExtractVocabularyViewProps> = ({
  onConfirmSelection,
  onCancel,
}) => {
  const { language, isRTL, formatNumber } = useLanguage();
  const [activeTab, setActiveTab] = useState<"image" | "text">("text");

  // Pasted Text State
  const [pastedText, setPastedText] = useState("");

  // Image State
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [imageMime, setImageMime] = useState<string>("image/jpeg");
  const [imageFileName, setImageFileName] = useState<string>("");
  const [isDragOver, setIsDragOver] = useState(false);

  // Loading & Error States
  const [isExtracting, setIsExtracting] = useState(false);
  const [userError, setUserError] = useState<UserFacingError | null>(null);

  // Candidates & Selection State
  const [candidates, setCandidates] = useState<ExtractedCandidate[]>([]);
  const [step, setStep] = useState<"input" | "selection">("input");
  const [searchQuery, setSearchQuery] = useState("");
  const [newTermInput, setNewTermInput] = useState("");
  const [editingTermId, setEditingTermId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState("");

  // Refs for file/camera inputs
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const imageDropZoneRef = useRef<HTMLDivElement | null>(null);

  const handleTakePhoto = () => {
    if (fileInputRef.current) {
      fileInputRef.current.setAttribute("capture", "environment");
      fileInputRef.current.click();
      setTimeout(() => {
        fileInputRef.current?.removeAttribute("capture");
      }, 500);
    }
  };

  const handleSelectFile = () => {
    if (fileInputRef.current) {
      fileInputRef.current.removeAttribute("capture");
      fileInputRef.current.click();
    }
  };

  // Helper to load image file into state
  const processImageFile = (file: File) => {
    if (!file.type.startsWith("image/")) {
      setUserError({
        type: "general",
        title:
          language === "de"
            ? "Ungültiges Format"
            : isRTL
            ? "فرمت نامعتبر"
            : "Invalid Format",
        message:
          language === "de"
            ? "Bitte wählen Sie eine Bilddatei (PNG, JPG, WebP)."
            : isRTL
            ? "لطفاً یک فایل تصویری (PNG, JPG, WebP) انتخاب کنید."
            : "Please select an image file (PNG, JPG, WebP).",
      });
      return;
    }

    setImageFileName(
      file.name ||
        (language === "de"
          ? "Eingefügtes Bild"
          : isRTL
          ? "تصویر چسبانده‌شده"
          : "Pasted Image")
    );
    setImageMime(file.type || "image/jpeg");

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setImagePreview(reader.result);
        setUserError(null);
      }
    };
    reader.readAsDataURL(file);
  };

  // Process File selection from input
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    processImageFile(file);
    e.target.value = "";
  };

  // Paste image directly from system clipboard button
  const handlePasteImageFromClipboard = async () => {
    try {
      setUserError(null);
      if (!navigator.clipboard?.read) {
        setUserError({
          type: "general",
          title:
            language === "de"
              ? "Tastenkürzel zum Einfügen"
              : isRTL
              ? "کلید میانبر پیست"
              : "Paste Shortcut",
          message:
            language === "de"
              ? "Drücken Sie Strg+V oder Cmd+V, um den Screenshot einzufügen."
              : isRTL
              ? "برای چسباندن اسکرین‌شات، کلیدهای Ctrl+V یا Cmd+V را فشار دهید."
              : "Press Ctrl+V or Cmd+V to paste your screenshot.",
        });
        return;
      }

      const clipboardItems = await navigator.clipboard.read();
      let foundImage = false;

      for (const item of clipboardItems) {
        for (const type of item.types) {
          if (type.startsWith("image/")) {
            const blob = await item.getType(type);
            const file = new File(
              [blob],
              `screenshot_${Date.now()}.${type.split("/")[1] || "png"}`,
              { type }
            );
            processImageFile(file);
            foundImage = true;
            break;
          }
        }
        if (foundImage) break;
      }

      if (!foundImage) {
        setUserError({
          type: "general",
          title:
            language === "de"
              ? "Kein Bild in der Zwischenablage"
              : isRTL
              ? "تصویری در کلیپ‌بورد یافت نشد"
              : "No Image Found in Clipboard",
          message:
            language === "de"
              ? "Kopieren Sie zuerst einen Screenshot oder ein Bild und drücken Sie dann Strg+V."
              : isRTL
              ? "ابتدا اسکرین‌شات بگیرید (یا عکسی را کپی کنید)، سپس دکمه چسباندن را بزنید یا Ctrl+V را فشار دهید."
              : "Copy an image or screenshot first, then click Paste or press Ctrl+V.",
        });
      }
    } catch (err: any) {
      console.warn("Clipboard image reading error or permission denied:", err);
      setUserError({
        type: "general",
        title:
          language === "de"
            ? "Zwischenablagen-Zugriff"
            : isRTL
            ? "دسترسی به کلیپ‌بورد"
            : "Clipboard Access",
        message:
          language === "de"
            ? "Bitte verwenden Sie Strg+V (oder Cmd+V auf Mac), um den Screenshot einzufügen."
            : isRTL
            ? "لطفاً برای چسباندن اسکرین‌شات از کلیدهای ترکیبی Ctrl+V (یا Cmd+V در مک) استفاده کنید."
            : "Please use Ctrl+V (or Cmd+V on Mac) to paste the screenshot.",
      });
    }
  };

  // Global window paste listener for screenshots when on input step
  useEffect(() => {
    const handleWindowPaste = (e: ClipboardEvent) => {
      if (step !== "input") return;

      const items = e.clipboardData?.items;
      if (!items) return;

      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        if (item.type.startsWith("image/")) {
          const file = item.getAsFile();
          if (file) {
            e.preventDefault();
            setActiveTab("image");
            processImageFile(file);
            return;
          }
        }
      }
    };

    window.addEventListener("paste", handleWindowPaste);
    return () => {
      window.removeEventListener("paste", handleWindowPaste);
    };
  }, [step]);

  // Drag and Drop handlers for image
  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(false);

    const file = e.dataTransfer.files?.[0];
    if (file && file.type.startsWith("image/")) {
      processImageFile(file);
    }
  };

  // Extract from Image using server-side Gemini Vision
  const handleExtractFromImage = async () => {
    if (!imagePreview || isExtracting) return;

    if (typeof navigator !== "undefined" && !navigator.onLine) {
      setUserError({
        type: "offline",
        title:
          language === "de"
            ? "Keine Internetverbindung"
            : isRTL
            ? "عدم اتصال به اینترنت"
            : "No Internet Connection",
        message:
          language === "de"
            ? "Für die Bildextraktion wird eine Internetverbindung benötigt."
            : isRTL
            ? "برای استخراج واژگان از تصویر به اینترنت نیاز دارید."
            : "Internet connection is required to extract vocabulary from an image.",
      });
      return;
    }

    setIsExtracting(true);
    setUserError(null);

    try {
      const terms = await GeminiService.extractVocabularyFromImage(
        imagePreview,
        imageMime
      );
      if (!terms || terms.length === 0) {
        setUserError({
          type: "general",
          title:
            language === "de"
              ? "Keine Wörter gefunden"
              : isRTL
              ? "واژه‌ای یافت نشد"
              : "No Words Found",
          message:
            language === "de"
              ? "Kein eindeutiger deutscher Text im Bild erkannt. Bitte versuchen Sie ein anderes Bild oder fügen Sie den Text manuell ein."
              : isRTL
              ? "متن آلمانی واضحی در تصویر پیدا نشد. لطفاً تصویر دیگری را امتحان کنید یا متن را دستی بچسبانید."
              : "No clear German text found in the image. Please try another image or paste text manually.",
        });
        setIsExtracting(false);
        return;
      }

      const candidateList: ExtractedCandidate[] = terms.map((term, idx) => ({
        id: `img_cand_${Date.now()}_${idx}`,
        term,
        selected: true,
      }));

      setCandidates(candidateList);
      setStep("selection");
    } catch (err: any) {
      console.error("[ExtractVocabulary] Image extraction error:", err);
      const userErr = getUserFacingErrorMessage(err);
      setUserError(userErr);
    } finally {
      setIsExtracting(false);
    }
  };

  // Extract from Pasted Text locally (0 API calls)
  const handleExtractFromText = () => {
    const text = pastedText.trim();
    if (!text || isExtracting) return;

    setUserError(null);
    const terms = extractGermanVocabularyFromText(text);

    if (!terms || terms.length === 0) {
      const fallback = text
        .split(/[\n,;•-]+/)
        .map((val) => val.trim())
        .filter((val) => val.length >= 2);

      const uniqueFallback: string[] = Array.from(new Set<string>(fallback));
      if (uniqueFallback.length === 0) {
        setUserError({
          type: "general",
          title:
            language === "de"
              ? "Keine Wörter gefunden"
              : isRTL
              ? "واژه‌ای یافت نشد"
              : "No Words Found",
          message:
            language === "de"
              ? "Bitte geben Sie deutschen Text oder eine Vokabelliste ein."
              : isRTL
              ? "لطفاً متن آلمانی یا لیستی از واژگان را وارد کنید."
              : "Please enter German text or a vocabulary list.",
        });
        return;
      }

      const candidateList: ExtractedCandidate[] = uniqueFallback.map(
        (term: string, idx: number) => ({
          id: `txt_cand_${Date.now()}_${idx}`,
          term,
          selected: true,
        })
      );
      setCandidates(candidateList);
      setStep("selection");
      return;
    }

    const candidateList: ExtractedCandidate[] = terms.map((term, idx) => ({
      id: `txt_cand_${Date.now()}_${idx}`,
      term,
      selected: true,
    }));

    setCandidates(candidateList);
    setStep("selection");
  };

  // Paste from clipboard helper
  const handlePasteFromClipboard = async () => {
    try {
      if (navigator.clipboard?.readText) {
        const clipText = await navigator.clipboard.readText();
        if (clipText) {
          setPastedText((prev) => (prev ? `${prev}\n${clipText}` : clipText));
        }
      }
    } catch (err) {
      console.warn("Clipboard access not available or denied:", err);
    }
  };

  // Selection helpers
  const toggleCandidate = (id: string) => {
    setCandidates((prev) =>
      prev.map((c) => (c.id === id ? { ...c, selected: !c.selected } : c))
    );
  };

  const selectAll = () => {
    setCandidates((prev) => prev.map((c) => ({ ...c, selected: true })));
  };

  const deselectAll = () => {
    setCandidates((prev) => prev.map((c) => ({ ...c, selected: false })));
  };

  const removeCandidate = (id: string) => {
    setCandidates((prev) => prev.filter((c) => c.id !== id));
  };

  const startEditCandidate = (cand: ExtractedCandidate) => {
    setEditingTermId(cand.id);
    setEditingText(cand.term);
  };

  const saveEditCandidate = (id: string) => {
    const trimmed = editingText.trim();
    if (trimmed) {
      setCandidates((prev) =>
        prev.map((c) => (c.id === id ? { ...c, term: trimmed } : c))
      );
    }
    setEditingTermId(null);
    setEditingText("");
  };

  const handleAddNewCandidate = () => {
    const trimmed = newTermInput.trim();
    if (!trimmed) return;

    const newCand: ExtractedCandidate = {
      id: `manual_cand_${Date.now()}`,
      term: trimmed,
      selected: true,
    };

    setCandidates((prev) => [newCand, ...prev]);
    setNewTermInput("");
  };

  const selectedCandidates = candidates.filter((c) => c.selected);
  const selectedCount = selectedCandidates.length;

  const filteredCandidates = candidates.filter((c) =>
    c.term.toLowerCase().includes(searchQuery.toLowerCase().trim())
  );

  const handleConfirm = () => {
    const terms = selectedCandidates.map((c) => c.term);
    if (terms.length > 0) {
      onConfirmSelection(terms);
    }
  };

  return (
    <div className="flex flex-col gap-3.5 animate-in fade-in duration-150">
      {/* Hidden File Input (Lazy Camera / Gallery) */}
      <input
        type="file"
        ref={fileInputRef}
        accept="image/*"
        className="hidden"
        onChange={handleFileChange}
      />

      {/* Step 1: Input Choice (Text vs Image) */}
      {step === "input" && (
        <div className="flex flex-col gap-3">
          {/* Sub-Mode Segment Switcher */}
          <div className="grid grid-cols-2 p-1 rounded-[14px] bg-white dark:bg-[#1A1F31] border border-slate-200/90 dark:border-[#2E354E] shadow-[0_4px_14px_rgba(15,23,42,0.03)] dark:shadow-[0_6px_18px_rgba(0,0,0,0.22)] gap-1">
            <button
              type="button"
              onClick={() => {
                setActiveTab("text");
                setUserError(null);
              }}
              className={`h-8.5 rounded-[10px] text-[12px] flex items-center justify-center gap-1.5 transition-all cursor-pointer active:scale-[0.98] ${
                activeTab === "text"
                  ? "bg-[#ECE9FF] dark:bg-[#2F2466] text-[#5B4AF4] dark:text-[#C0B6FF] font-extrabold border border-[#635BFF]/20 dark:border-[#7B6CF6]/30"
                  : "text-slate-500 dark:text-[#9CA4BC] hover:text-[#15192C] dark:hover:text-white font-semibold"
              }`}
            >
              <span className="material-symbols-outlined text-[15px]">
                content_paste
              </span>
              <span>
                {language === "de"
                  ? "Text einfügen"
                  : isRTL
                  ? "چسباندن متن"
                  : "Paste Text"}
              </span>
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab("image");
                setUserError(null);
              }}
              className={`h-8.5 rounded-[10px] text-[12px] flex items-center justify-center gap-1.5 transition-all cursor-pointer active:scale-[0.98] ${
                activeTab === "image"
                  ? "bg-[#ECE9FF] dark:bg-[#2F2466] text-[#5B4AF4] dark:text-[#C0B6FF] font-extrabold border border-[#635BFF]/20 dark:border-[#7B6CF6]/30"
                  : "text-slate-500 dark:text-[#9CA4BC] hover:text-[#15192C] dark:hover:text-white font-semibold"
              }`}
            >
              <span className="material-symbols-outlined text-[15px]">
                photo_camera
              </span>
              <span>
                {language === "de"
                  ? "Bild / Foto"
                  : isRTL
                  ? "تصویر یا عکس"
                  : "Image / Photo"}
              </span>
            </button>
          </div>

          {/* TAB 1: PASTED TEXT */}
          {activeTab === "text" && (
            <section className="rounded-[20px] bg-white dark:bg-[#1A1F31] border border-slate-200/90 dark:border-[#2E354E] p-3.5 shadow-[0_6px_18px_rgba(15,23,42,0.04)] dark:shadow-[0_10px_24px_rgba(0,0,0,0.28)] flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <div className="w-7.5 h-7.5 rounded-[10px] bg-[#ECE9FF] dark:bg-[#2F2466] text-[#5B4AF4] dark:text-[#A394FF] flex items-center justify-center shrink-0">
                    <span className="material-symbols-outlined text-[17px]">
                      notes
                    </span>
                  </div>
                  <label
                    htmlFor="extract-text-textarea"
                    className={`text-[13px] font-extrabold text-[#15192C] dark:text-white truncate ${
                      isRTL ? "font-card-title-fa" : "font-sans"
                    }`}
                  >
                    {language === "de"
                      ? "Deutschen Text eingeben"
                      : isRTL
                      ? "متن آلمانی را وارد کنید"
                      : "Enter German Text"}
                  </label>
                </div>

                <button
                  type="button"
                  onClick={handlePasteFromClipboard}
                  className="shrink-0 h-7.5 px-2.5 rounded-[9px] bg-[#ECE9FF] dark:bg-[#2F2466] hover:brightness-95 text-[#5B4AF4] dark:text-[#B4A8FF] font-bold text-[11px] flex items-center gap-1 transition cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[14px]">
                    content_paste
                  </span>
                  <span>
                    {language === "de"
                      ? "Einfügen"
                      : isRTL
                      ? "چسباندن"
                      : "Paste"}
                  </span>
                </button>
              </div>

              <textarea
                id="extract-text-textarea"
                dir="ltr"
                rows={6}
                value={pastedText}
                onChange={(e) => setPastedText(e.target.value)}
                placeholder="Ein Beispieltext aus einem Buch, Artikel oder einer Vokabelliste hier einfügen..."
                className="w-full rounded-[13px] bg-[#F5F6FC] dark:bg-[#121625] border border-slate-200/90 dark:border-[#2A314A] p-3 text-[13.5px] font-body-md text-[#15192C] dark:text-white leading-relaxed focus:outline-none focus:border-[#635BFF] dark:focus:border-[#8075FF] focus:ring-2 focus:ring-[#635BFF]/15 dark:focus:ring-[#8075FF]/20 transition-all resize-none placeholder:text-slate-400/75 dark:placeholder:text-[#66708A]"
              />

              <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-[#8E96B0]">
                <span>
                  {language === "de"
                    ? "Sofortige Offline-Verarbeitung ohne Datenverbrauch"
                    : isRTL
                    ? "پردازش آنی و آفلاین بدون مصرف حجم اینترنت"
                    : "Instant offline extraction without data usage"}
                </span>
                {pastedText && (
                  <button
                    type="button"
                    onClick={() => setPastedText("")}
                    className="text-rose-600 dark:text-rose-400 hover:underline font-bold cursor-pointer shrink-0"
                  >
                    {language === "de"
                      ? "Löschen"
                      : isRTL
                      ? "پاک کردن"
                      : "Clear"}
                  </button>
                )}
              </div>

              {/* Extract from text action button */}
              <button
                type="button"
                id="extract-from-text-btn"
                onClick={handleExtractFromText}
                disabled={!pastedText.trim()}
                className="w-full h-11 rounded-[14px] bg-gradient-to-r from-[#635BFF] via-[#6C5CE7] to-[#7C6BF8] dark:from-[#6A5AE0] dark:via-[#635BFF] dark:to-[#7B6CF6] text-white flex items-center justify-center gap-2 font-extrabold text-[13px] shadow-[0_8px_20px_-4px_rgba(99,91,255,0.44)] dark:shadow-[0_8px_20px_-4px_rgba(99,91,255,0.36)] hover:brightness-105 active:scale-[0.985] transition-all cursor-pointer disabled:opacity-45 disabled:shadow-none disabled:cursor-not-allowed"
              >
                <span className="material-symbols-outlined text-[18px]">
                  filter_list
                </span>
                <span>
                  {language === "de"
                    ? "Wortschatz erkennen & extrahieren"
                    : isRTL
                    ? "شناسایی و استخراج واژگان"
                    : "Extract Vocabulary"}
                </span>
              </button>
            </section>
          )}

          {/* TAB 2: IMAGE (Camera & Upload & Paste Screenshot) */}
          {activeTab === "image" && (
            <section className="rounded-[20px] bg-white dark:bg-[#1A1F31] border border-slate-200/90 dark:border-[#2E354E] p-3.5 shadow-[0_6px_18px_rgba(15,23,42,0.04)] dark:shadow-[0_10px_24px_rgba(0,0,0,0.28)] flex flex-col gap-3">
              {!imagePreview ? (
                <div
                  ref={imageDropZoneRef}
                  onDragOver={handleDragOver}
                  onDragLeave={handleDragLeave}
                  onDrop={handleDrop}
                  className={`rounded-[15px] border-2 border-dashed p-4 flex flex-col items-center justify-center gap-3 text-center transition-all ${
                    isDragOver
                      ? "border-[#635BFF] dark:border-[#8075FF] bg-[#ECE9FF]/60 dark:bg-[#2F2466]/45 scale-[1.005]"
                      : "border-slate-300/90 dark:border-[#343C58] bg-[#F5F6FC]/70 dark:bg-[#121625]/70"
                  }`}
                >
                  <div className="w-13 h-13 rounded-[16px] bg-gradient-to-br from-[#ECE9FF] to-[#E0DAFF] dark:from-[#2F2466] dark:to-[#211A4D] border border-[#635BFF]/15 dark:border-[#7B6CF6]/25 text-[#5B4AF4] dark:text-[#A89AFF] flex items-center justify-center shadow-[0_6px_16px_rgba(99,91,255,0.14)]">
                    <span className="material-symbols-outlined text-[28px]">
                      {isDragOver ? "file_download" : "document_scanner"}
                    </span>
                  </div>

                  <div className="space-y-1 max-w-[300px]">
                    <p
                      className={`text-[14.5px] font-extrabold text-[#15192C] dark:text-white ${
                        isRTL ? "font-card-title-fa" : "font-sans"
                      }`}
                    >
                      {language === "de"
                        ? "Foto, Screenshot oder Vokabelblatt"
                        : isRTL
                        ? "عکس، اسکرین‌شات یا برگه لغت"
                        : "Photo, Screenshot or Vocabulary Sheet"}
                    </p>
                    <p className="text-[12px] text-slate-500 dark:text-[#9CA4BC] leading-relaxed">
                      {language === "de" ? (
                        <>
                          Foto aufnehmen, Screenshot{" "}
                          <span className="font-bold text-[#5B4AF4] dark:text-[#A394FF]">
                            einfügen (Strg+V)
                          </span>{" "}
                          oder Datei hierher ziehen
                        </>
                      ) : isRTL ? (
                        <>
                          می‌توانید عکس بگیرید، اسکرین‌شات را{" "}
                          <span className="font-bold text-[#5B4AF4] dark:text-[#A394FF]">
                            پیست (Ctrl+V)
                          </span>{" "}
                          کنید یا فایل را بکشید و رها کنید
                        </>
                      ) : (
                        <>
                          Take photo,{" "}
                          <span className="font-bold text-[#5B4AF4] dark:text-[#A394FF]">
                            paste screenshot (Ctrl+V)
                          </span>{" "}
                          or drag & drop file
                        </>
                      )}
                    </p>
                  </div>

                  <div className="grid grid-cols-3 gap-2 w-full pt-1">
                    {/* 1. Paste Screenshot Button */}
                    <button
                      type="button"
                      id="paste-screenshot-btn"
                      onClick={handlePasteImageFromClipboard}
                      className="h-10 px-2 rounded-[12px] bg-gradient-to-r from-[#635BFF] to-[#7466FF] dark:from-[#6A5AE0] dark:to-[#7B6CF6] text-white font-bold text-[11.5px] flex items-center justify-center gap-1 shadow-[0_4px_12px_rgba(99,91,255,0.3)] hover:brightness-105 active:scale-95 transition cursor-pointer whitespace-nowrap"
                      title={
                        language === "de"
                          ? "Screenshot aus Zwischenablage einfügen (Strg+V)"
                          : isRTL
                          ? "چسباندن اسکرین‌شات از حافظه موقت (Ctrl+V)"
                          : "Paste screenshot from clipboard (Ctrl+V)"
                      }
                    >
                      <span className="material-symbols-outlined text-[16px]">
                        content_paste
                      </span>
                      <span className="truncate">
                        {language === "de"
                          ? "Einfügen"
                          : isRTL
                          ? "پیست عکس"
                          : "Paste"}
                      </span>
                    </button>

                    {/* 2. Take Photo with Camera */}
                    <button
                      type="button"
                      onClick={handleTakePhoto}
                      className="h-10 px-2 rounded-[12px] bg-white dark:bg-[#1E2438] border border-slate-200/90 dark:border-[#343C58] text-[#15192C] dark:text-white font-bold text-[11.5px] flex items-center justify-center gap-1 hover:border-[#635BFF]/50 dark:hover:border-[#6A5AE0]/60 active:scale-95 transition cursor-pointer whitespace-nowrap"
                    >
                      <span className="material-symbols-outlined text-[16px] text-[#5B4AF4] dark:text-[#A394FF]">
                        photo_camera
                      </span>
                      <span className="truncate">
                        {language === "de"
                          ? "Kamera"
                          : isRTL
                          ? "دوربین"
                          : "Camera"}
                      </span>
                    </button>

                    {/* 3. Upload File from gallery/device */}
                    <button
                      type="button"
                      onClick={handleSelectFile}
                      className="h-10 px-2 rounded-[12px] bg-white dark:bg-[#1E2438] border border-slate-200/90 dark:border-[#343C58] text-[#15192C] dark:text-white font-bold text-[11.5px] flex items-center justify-center gap-1 hover:border-[#635BFF]/50 dark:hover:border-[#6A5AE0]/60 active:scale-95 transition cursor-pointer whitespace-nowrap"
                    >
                      <span className="material-symbols-outlined text-[16px] text-[#5B4AF4] dark:text-[#A394FF]">
                        upload_file
                      </span>
                      <span className="truncate">
                        {language === "de"
                          ? "Datei"
                          : isRTL
                          ? "انتخاب فایل"
                          : "File"}
                      </span>
                    </button>
                  </div>

                  <div className="text-[11px] text-slate-400 dark:text-[#7F88A4] flex items-center gap-1.5">
                    <span className="material-symbols-outlined text-[14px]">
                      keyboard
                    </span>
                    <span>
                      {language === "de"
                        ? "Sie können auch überall Strg+V drücken"
                        : isRTL
                        ? "همچنین می‌توانید در هر کجای این صفحه کلیدهای Ctrl+V را بزنید"
                        : "You can also press Ctrl+V anywhere on this page"}
                    </span>
                  </div>
                </div>
              ) : (
                <div className="flex flex-col gap-3">
                  <div className="relative rounded-[14px] overflow-hidden bg-[#0E111B] border border-slate-200/80 dark:border-[#2E354E] max-h-56 flex items-center justify-center">
                    <img
                      src={imagePreview}
                      alt={
                        language === "de"
                          ? "Bildvorschau"
                          : isRTL
                          ? "پیش‌نمایش تصویر"
                          : "Image Preview"
                      }
                      className="w-full h-auto object-contain max-h-56"
                    />
                    <div className="absolute top-2.5 right-2.5 bg-slate-950/80 backdrop-blur-md rounded-[9px] px-2.5 py-1 text-[11px] text-white flex items-center gap-1.5 border border-white/10">
                      <span className="material-symbols-outlined text-[14px] text-[#A89AFF]">
                        image
                      </span>
                      <span className="truncate max-w-[160px]">
                        {imageFileName ||
                          (language === "de"
                            ? "Ausgewähltes Bild"
                            : isRTL
                            ? "تصویر انتخاب‌شده"
                            : "Selected Image")}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <button
                        type="button"
                        onClick={handlePasteImageFromClipboard}
                        className="h-8 px-2.5 rounded-[10px] bg-[#ECE9FF] dark:bg-[#2F2466] text-[#5B4AF4] dark:text-[#B4A8FF] font-bold text-[11.5px] flex items-center gap-1 hover:brightness-95 transition cursor-pointer"
                        title={
                          language === "de"
                            ? "Neuen Screenshot einfügen"
                            : isRTL
                            ? "پیست اسکرین‌شات جدید"
                            : "Paste New Screenshot"
                        }
                      >
                        <span className="material-symbols-outlined text-[15px]">
                          content_paste
                        </span>
                        <span>
                          {language === "de"
                            ? "Neu einfügen"
                            : isRTL
                            ? "پیست جدید"
                            : "Paste New"}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={handleTakePhoto}
                        className="h-8 px-2.5 rounded-[10px] bg-[#F5F6FC] dark:bg-[#23293F] border border-slate-200/80 dark:border-[#343C58] text-[#15192C] dark:text-white font-semibold text-[11.5px] flex items-center gap-1 hover:border-[#635BFF]/40 transition cursor-pointer"
                      >
                        <span className="material-symbols-outlined text-[15px]">
                          photo_camera
                        </span>
                        <span>
                          {language === "de"
                            ? "Foto"
                            : isRTL
                            ? "عکس"
                            : "Photo"}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={handleSelectFile}
                        className="h-8 px-2.5 rounded-[10px] bg-[#F5F6FC] dark:bg-[#23293F] border border-slate-200/80 dark:border-[#343C58] text-[#15192C] dark:text-white font-semibold text-[11.5px] flex items-center gap-1 hover:border-[#635BFF]/40 transition cursor-pointer"
                      >
                        <span className="material-symbols-outlined text-[15px]">
                          upload_file
                        </span>
                        <span>
                          {language === "de"
                            ? "Datei ändern"
                            : isRTL
                            ? "تغییر فایل"
                            : "Change File"}
                        </span>
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        setImagePreview(null);
                        setImageFileName("");
                      }}
                      className="text-rose-600 dark:text-rose-400 hover:underline text-[12px] font-bold cursor-pointer"
                    >
                      {language === "de"
                        ? "Entfernen"
                        : isRTL
                        ? "حذف"
                        : "Remove"}
                    </button>
                  </div>

                  {/* Extract Vision Button */}
                  <button
                    type="button"
                    id="extract-from-image-btn"
                    onClick={handleExtractFromImage}
                    disabled={isExtracting}
                    className="w-full h-11.5 rounded-[15px] bg-gradient-to-r from-[#635BFF] via-[#6C5CE7] to-[#7C6BF8] dark:from-[#6A5AE0] dark:via-[#635BFF] dark:to-[#7B6CF6] text-white flex items-center justify-center gap-2 font-extrabold text-[13.5px] shadow-[0_8px_22px_-4px_rgba(99,91,255,0.45)] hover:brightness-105 active:scale-[0.985] transition-all cursor-pointer disabled:opacity-45"
                  >
                    {isExtracting ? (
                      <div className="flex items-center gap-2">
                        <span className="w-4 h-4 rounded-full border-2 border-white border-t-transparent animate-spin" />
                        <span className="text-[13px]">
                          {language === "de"
                            ? "Wörter werden intelligent extrahiert..."
                            : isRTL
                            ? "در حال استخراج هوشمند واژگان..."
                            : "Extracting vocabulary..."}
                        </span>
                      </div>
                    ) : (
                      <>
                        <span className="material-symbols-outlined text-[19px] text-amber-200">
                          auto_awesome
                        </span>
                        <span>
                          {language === "de"
                            ? "Wörter aus Bild extrahieren"
                            : isRTL
                            ? "استخراج واژگان از تصویر"
                            : "Extract Vocabulary from Image"}
                        </span>
                      </>
                    )}
                  </button>
                </div>
              )}
            </section>
          )}

          {/* User error display */}
          {userError && (
            <div className="rounded-[18px] bg-white dark:bg-[#1A1F31] border border-rose-200 dark:border-rose-500/35 p-3.5 shadow-[0_4px_14px_rgba(15,23,42,0.03)] flex items-start gap-2.5">
              <div className="w-8 h-8 rounded-[10px] bg-rose-500/12 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-[18px]">
                  {userError.type === "offline" ? "wifi_off" : "error"}
                </span>
              </div>
              <div className="flex flex-col gap-0.5">
                <p className="text-[12.5px] font-extrabold text-[#15192C] dark:text-white">
                  {userError.title}
                </p>
                <p className="text-[11.5px] text-slate-500 dark:text-[#9CA4BC] leading-relaxed">
                  {userError.message}
                </p>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Step 2: Candidates Selection Screen */}
      {step === "selection" && (
        <div className="flex flex-col gap-3.5 animate-in fade-in duration-150">
          {/* Header Bar with Count and Controls */}
          <section className="rounded-[20px] bg-white dark:bg-[#1A1F31] border border-slate-200/90 dark:border-[#2E354E] p-3.5 shadow-[0_6px_18px_rgba(15,23,42,0.04)] dark:shadow-[0_10px_24px_rgba(0,0,0,0.28)] flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-[12px] bg-[#ECE9FF] dark:bg-[#2F2466] text-[#5B4AF4] dark:text-[#A394FF] flex items-center justify-center font-extrabold text-[13.5px] tabular-nums shrink-0">
                  {formatNumber(candidates.length)}
                </div>
                <div className="min-w-0">
                  <h3
                    className={`text-[14px] font-extrabold text-[#15192C] dark:text-white truncate ${
                      isRTL ? "font-card-title-fa" : "font-sans"
                    }`}
                  >
                    {language === "de"
                      ? "Erkannte Wörter"
                      : isRTL
                      ? "واژگان شناسایی‌شده"
                      : "Identified Vocabulary"}
                  </h3>
                  <p className="text-[11.5px] text-slate-500 dark:text-[#9CA4BC] tabular-nums">
                    {language === "de"
                      ? `${formatNumber(selectedCount)} Wörter zum Erstellen ausgewählt`
                      : isRTL
                      ? `${formatNumber(selectedCount)} واژه برای ساخت فلش‌کارت انتخاب شده است`
                      : `${formatNumber(selectedCount)} words selected`}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setStep("input")}
                className="shrink-0 h-8 px-2.5 rounded-[10px] bg-[#F5F6FC] dark:bg-[#23293F] border border-slate-200/80 dark:border-[#343C58] text-slate-600 dark:text-[#B0B8D0] hover:text-[#15192C] dark:hover:text-white text-[11.5px] font-bold flex items-center gap-1 transition cursor-pointer"
              >
                <span className="material-symbols-outlined text-[15px]">
                  edit_note
                </span>
                <span>
                  {language === "de"
                    ? "Eingabe ändern"
                    : isRTL
                    ? "تغییر ورودی"
                    : "Change Input"}
                </span>
              </button>
            </div>

            {/* Selection Controls Row: Select All, Deselect, Search */}
            <div className="flex items-center justify-between gap-2 pt-2.5 border-t border-slate-100 dark:border-[#282F45]">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={selectAll}
                  className="h-7.5 px-2.5 rounded-[9px] bg-[#ECE9FF] dark:bg-[#2F2466] text-[#5B4AF4] dark:text-[#B4A8FF] font-bold text-[11px] hover:brightness-95 transition cursor-pointer"
                >
                  {language === "de"
                    ? "Alle auswählen"
                    : isRTL
                    ? "انتخاب همه"
                    : "Select All"}
                </button>
                <button
                  type="button"
                  onClick={deselectAll}
                  className="h-7.5 px-2.5 rounded-[9px] bg-[#F5F6FC] dark:bg-[#23293F] text-slate-600 dark:text-[#B0B8D0] hover:text-[#15192C] dark:hover:text-white font-semibold text-[11px] transition cursor-pointer"
                >
                  {language === "de"
                    ? "Aufheben"
                    : isRTL
                    ? "لغو انتخاب"
                    : "Deselect All"}
                </button>
              </div>

              {candidates.length > 6 && (
                <div className="flex-1 max-w-[155px] flex items-center bg-[#F5F6FC] dark:bg-[#121625] rounded-[10px] px-2.5 h-8 border border-slate-200/80 dark:border-[#2A314A] focus-within:border-[#635BFF]">
                  <span className="material-symbols-outlined text-[15px] text-slate-400 dark:text-[#8E96B0] shrink-0">
                    search
                  </span>
                  <input
                    type="text"
                    dir="ltr"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={
                      language === "de"
                        ? "Suchen..."
                        : isRTL
                        ? "جستجو..."
                        : "Search..."
                    }
                    className="w-full bg-transparent text-[12px] text-[#15192C] dark:text-white focus:outline-none px-1.5 placeholder:text-slate-400 dark:placeholder:text-[#66708A]"
                  />
                </div>
              )}
            </div>

            {/* Quick Add Custom Candidate Form */}
            <div className="flex items-center gap-2 pt-2.5 border-t border-slate-100 dark:border-[#282F45]">
              <input
                type="text"
                dir="ltr"
                value={newTermInput}
                onChange={(e) => setNewTermInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    handleAddNewCandidate();
                  }
                }}
                placeholder={
                  language === "de"
                    ? "+ Weiteres Wort zur Liste hinzufügen..."
                    : isRTL
                    ? "+ افزودن واژه دیگر به لیست..."
                    : "+ Add another word to list..."
                }
                className="flex-1 h-9 bg-[#F5F6FC] dark:bg-[#121625] rounded-[11px] px-3 text-[12.5px] font-body-md text-[#15192C] dark:text-white focus:outline-none focus:border-[#635BFF] border border-slate-200/90 dark:border-[#2A314A] placeholder:text-slate-400 dark:placeholder:text-[#66708A]"
              />
              <button
                type="button"
                onClick={handleAddNewCandidate}
                disabled={!newTermInput.trim()}
                className="h-9 px-3.5 rounded-[11px] bg-[#635BFF] dark:bg-[#6A5AE0] text-white text-[12px] font-bold flex items-center justify-center transition active:scale-95 disabled:opacity-40 cursor-pointer"
              >
                {language === "de"
                  ? "Hinzufügen"
                  : isRTL
                  ? "افزودن"
                  : "Add"}
              </button>
            </div>
          </section>

          {/* Candidates List */}
          <div className="rounded-[20px] bg-white dark:bg-[#1A1F31] border border-slate-200/90 dark:border-[#2E354E] p-2.5 shadow-[0_6px_18px_rgba(15,23,42,0.04)] dark:shadow-[0_10px_24px_rgba(0,0,0,0.28)] max-h-[380px] overflow-y-auto space-y-1.5">
            {filteredCandidates.length === 0 ? (
              <div className="py-8 text-center text-slate-500 dark:text-[#9CA4BC] text-[12.5px] font-medium">
                {language === "de"
                  ? "Keine Einträge vorhanden."
                  : isRTL
                  ? "موردی برای نمایش وجود ندارد."
                  : "No items to display."}
              </div>
            ) : (
              filteredCandidates.map((cand) => {
                const isEditing = editingTermId === cand.id;

                return (
                  <div
                    key={cand.id}
                    className={`flex items-center justify-between px-3 py-2.5 rounded-[14px] border transition-all duration-100 ${
                      cand.selected
                        ? "bg-[#ECE9FF]/55 dark:bg-[#2F2466]/45 border-[#635BFF]/30 dark:border-[#7B6CF6]/40"
                        : "bg-[#F5F6FC]/70 dark:bg-[#121625]/70 border-slate-200/70 dark:border-[#282F45] opacity-75"
                    }`}
                  >
                    <div
                      className="flex items-center gap-2.5 flex-1 cursor-pointer select-none overflow-hidden"
                      onClick={() => !isEditing && toggleCandidate(cand.id)}
                    >
                      <div
                        className={`w-5 h-5 rounded-[7px] flex items-center justify-center transition shrink-0 ${
                          cand.selected
                            ? "bg-[#635BFF] dark:bg-[#6A5AE0] text-white"
                            : "border border-slate-300 dark:border-[#464F70] bg-white dark:bg-[#1A1F31]"
                        }`}
                      >
                        {cand.selected && (
                          <span className="material-symbols-outlined text-[14px] font-bold">
                            check
                          </span>
                        )}
                      </div>

                      {isEditing ? (
                        <input
                          type="text"
                          dir="ltr"
                          value={editingText}
                          onChange={(e) => setEditingText(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") saveEditCandidate(cand.id);
                          }}
                          autoFocus
                          className="flex-1 bg-white dark:bg-[#121625] border border-[#635BFF] rounded-[9px] px-2.5 py-1 text-[13.5px] font-bold text-[#15192C] dark:text-white focus:outline-none"
                        />
                      ) : (
                        <span
                          dir="ltr"
                          className={`text-[14px] font-extrabold font-card-title-de truncate ${
                            cand.selected
                              ? "text-[#15192C] dark:text-white"
                              : "text-slate-500 dark:text-[#8E96B0]"
                          }`}
                        >
                          {cand.term}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      {isEditing ? (
                        <button
                          type="button"
                          onClick={() => saveEditCandidate(cand.id)}
                          className="w-8 h-8 rounded-[9px] bg-[#635BFF] dark:bg-[#6A5AE0] text-white flex items-center justify-center hover:brightness-105 transition cursor-pointer"
                          title={
                            language === "de"
                              ? "Speichern"
                              : isRTL
                              ? "ذخیره"
                              : "Save"
                          }
                        >
                          <span className="material-symbols-outlined text-[16px]">
                            done
                          </span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => startEditCandidate(cand)}
                          className="w-8 h-8 rounded-[9px] text-slate-500 dark:text-[#9CA4BC] hover:text-[#15192C] dark:hover:text-white hover:bg-slate-200/60 dark:hover:bg-white/[0.06] flex items-center justify-center transition cursor-pointer"
                          title={
                            language === "de"
                              ? "Wort bearbeiten"
                              : isRTL
                              ? "ویرایش واژه"
                              : "Edit word"
                          }
                        >
                          <span className="material-symbols-outlined text-[16px]">
                            edit
                          </span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => removeCandidate(cand.id)}
                        className="w-8 h-8 rounded-[9px] text-slate-400 dark:text-[#8E96B0] hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-500/10 flex items-center justify-center transition cursor-pointer"
                        title={
                          language === "de"
                            ? "Wort entfernen"
                            : isRTL
                            ? "حذف واژه"
                            : "Delete word"
                        }
                      >
                        <span className="material-symbols-outlined text-[16px]">
                          close
                        </span>
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Primary Action Bar */}
          <div className="flex flex-col gap-2 pt-0.5">
            <button
              type="button"
              id="confirm-extracted-vocab-btn"
              onClick={handleConfirm}
              disabled={selectedCount === 0}
              className="w-full h-11.5 rounded-[15px] bg-gradient-to-r from-[#635BFF] via-[#6C5CE7] to-[#7C6BF8] dark:from-[#6A5AE0] dark:via-[#635BFF] dark:to-[#7B6CF6] text-white flex items-center justify-center gap-2 font-extrabold text-[13.5px] shadow-[0_8px_22px_-4px_rgba(99,91,255,0.45)] hover:brightness-105 active:scale-[0.985] transition-all cursor-pointer disabled:opacity-40 disabled:shadow-none disabled:cursor-not-allowed"
            >
              <span className="material-symbols-outlined text-[19px] text-amber-200">
                auto_awesome
              </span>
              <span>
                {selectedCount > 0
                  ? language === "de"
                    ? `${formatNumber(selectedCount)} Flashcards erstellen`
                    : isRTL
                    ? `ساخت ${formatNumber(selectedCount)} فلش‌کارت`
                    : `Create ${formatNumber(selectedCount)} Flashcards`
                  : language === "de"
                  ? "Mindestens 1 Wort auswählen"
                  : isRTL
                  ? "حداقل ۱ واژه را انتخاب کنید"
                  : "Select at least 1 word"}
              </span>
            </button>

            <button
              type="button"
              onClick={onCancel}
              className="w-full h-10 rounded-[13px] border border-slate-200/90 dark:border-[#2E354E] bg-white dark:bg-[#1A1F31] text-slate-600 dark:text-[#B0B8D0] hover:text-[#15192C] dark:hover:text-white font-bold text-[12.5px] flex items-center justify-center transition cursor-pointer"
            >
              {language === "de"
                ? "Abbrechen & Zurück"
                : isRTL
                ? "انصراف و بازگشت"
                : "Cancel & Return"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
