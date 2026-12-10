import React, { useState, useRef, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import {
  GeminiService,
  getUserFacingErrorMessage,
} from "../../services/GeminiService";
import { FlashcardService } from "../../services/FlashcardService";
import { flashcardRepo } from "../../repositories";
import { FlashcardRenderer } from "./FlashcardRenderer";
import { normalizeClozeString } from "../../utils/flashcardValidator";
import { useLanguage } from "../../context/LanguageContext";
import { isCardOutputRTL } from "../../utils/cardLanguage";
import type { CardTemplate, FlashcardOutput } from "../../types";

const CONCURRENCY_LIMIT = 2;

export interface BulkItem {
  id: string;
  term: string;
  status: "idle" | "generating" | "success" | "failed";
  card?: FlashcardOutput;
  error?: string;
  isDuplicate?: boolean;
  duplicateInfo?: string;
}

interface BulkAddViewProps {
  template: CardTemplate | null;
  onSwitchToSingle: () => void;
  onSwitchToExtract?: () => void;
  initialTerms?: string[];
  initialAutoStart?: boolean;
}

export function parseBulkInput(input: string): string[] {
  const rawLines = input.split(/\r?\n/);
  const seen = new Set<string>();
  const uniqueTerms: string[] = [];

  for (const line of rawLines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const lower = trimmed.toLowerCase();
    if (!seen.has(lower)) {
      seen.add(lower);
      uniqueTerms.push(trimmed);
    }
  }

  return uniqueTerms;
}

function normalizeTermForDup(t: string): string {
  return t
    .trim()
    .toLowerCase()
    .replace(/^(der|die|das|ein|eine)\s+/i, "")
    .replace(/[.,!?;:«»"']/g, "")
    .trim();
}

export const BulkAddView: React.FC<BulkAddViewProps> = ({
  template,
  onSwitchToSingle,
  onSwitchToExtract,
  initialTerms,
  initialAutoStart = false,
}) => {
  const { language, isRTL, formatNumber } = useLanguage();
  const navigate = useNavigate();

  const [rawText, setRawText] = useState("");
  const [items, setItems] = useState<BulkItem[]>([]);
  const [isProcessingAll, setIsProcessingAll] = useState(false);
  const [isSavingAll, setIsSavingAll] = useState(false);
  const [saveBanner, setSaveBanner] = useState<{
    type: "success" | "warning" | "error";
    message: string;
  } | null>(null);

  // Preview & Edit modal state for an individual successful item
  const [previewItem, setPreviewItem] = useState<BulkItem | null>(null);
  const [editFormData, setEditFormData] = useState<FlashcardOutput | null>(null);
  const [isEditingCard, setIsEditingCard] = useState(false);

  const abortControllerRef = useRef<AbortController | null>(null);
  const hasAutoStartedRef = useRef(false);

  useEffect(() => {
    return () => {
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
    };
  }, []);

  // Initialize from initialTerms if provided
  useEffect(() => {
    if (initialTerms && initialTerms.length > 0 && items.length === 0) {
      const newItems: BulkItem[] = initialTerms.map((term, index) => ({
        id: `bulk_item_${Date.now()}_${index}_${Math.random().toString(36).substring(2, 6)}`,
        term,
        status: "idle",
      }));
      setItems(newItems);
      setRawText(initialTerms.join("\n"));
    }
  }, [initialTerms]);

  // Compute parsed terms count from input
  const parsedTerms = parseBulkInput(rawText);

  // Auto-start generation when requested
  useEffect(() => {
    if (
      initialAutoStart &&
      !hasAutoStartedRef.current &&
      items.length > 0 &&
      !isProcessingAll &&
      items.some((i) => i.status === "idle")
    ) {
      hasAutoStartedRef.current = true;
      handleGenerateAll();
    }
  }, [items, initialAutoStart, isProcessingAll]);

  // Generate a single item by ID
  const processSingleItem = async (
    itemId: string,
    currentItems: BulkItem[] = items
  ) => {
    const target = currentItems.find((i) => i.id === itemId);
    if (!target) return;

    // Check offline status
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      setItems((prev) =>
        prev.map((i) =>
          i.id === itemId
            ? {
                ...i,
                status: "failed",
                error:
                  language === "de"
                    ? "Keine Internetverbindung."
                    : isRTL
                    ? "ارتباط اینترنت قطع است."
                    : "No internet connection.",
              }
            : i
        )
      );
      return;
    }

    setItems((prev) =>
      prev.map((i) =>
        i.id === itemId
          ? { ...i, status: "generating", error: undefined, isDuplicate: false }
          : i
      )
    );

    try {
      const generated = await GeminiService.generateFlashcard(
        target.term,
        template?.generationInstructions
      );

      setItems((prev) =>
        prev.map((i) =>
          i.id === itemId
            ? {
                ...i,
                status: "success",
                card: generated,
                error: undefined,
              }
            : i
        )
      );
    } catch (err: any) {
      console.error(`[BulkAdd] Generation failed for term "${target.term}":`, err);
      const userErr = getUserFacingErrorMessage(err);
      setItems((prev) =>
        prev.map((i) =>
          i.id === itemId
            ? {
                ...i,
                status: "failed",
                error:
                  userErr.title ||
                  userErr.message ||
                  (language === "de"
                    ? "Generierungsfehler"
                    : isRTL
                    ? "خطا در تولید"
                    : "Generation Error"),
              }
            : i
        )
      );
    }
  };

  // Generate All with Concurrency Limit = 2
  const handleGenerateAll = async () => {
    if (isProcessingAll || isSavingAll) return;
    setSaveBanner(null);

    let currentItems = [...items];

    // If items list is empty, initialize from rawText input
    if (currentItems.length === 0) {
      if (parsedTerms.length === 0) return;
      currentItems = parsedTerms.map((term, index) => ({
        id: `bulk_${Date.now()}_${index}_${Math.random().toString(36).substring(2, 6)}`,
        term,
        status: "idle",
      }));
      setItems(currentItems);
    }

    // Filter items that need generation (idle or failed)
    const pendingIds = currentItems
      .filter((i) => i.status === "idle" || i.status === "failed")
      .map((i) => i.id);

    if (pendingIds.length === 0) return;

    setIsProcessingAll(true);
    abortControllerRef.current = new AbortController();

    // Concurrency queue
    const queue = [...pendingIds];

    const worker = async () => {
      while (queue.length > 0) {
        if (abortControllerRef.current?.signal.aborted) break;
        const nextId = queue.shift();
        if (!nextId) break;
        await processSingleItem(nextId, currentItems);
      }
    };

    const activeWorkers = Math.min(CONCURRENCY_LIMIT, queue.length);
    const workerPromises = Array.from({ length: activeWorkers }, () => worker());

    await Promise.all(workerPromises);
    setIsProcessingAll(false);
  };

  // Remove individual item
  const handleRemoveItem = (id: string) => {
    setItems((prev) => prev.filter((i) => i.id !== id));
    if (previewItem?.id === id) {
      setPreviewItem(null);
      setIsEditingCard(false);
    }
  };

  // Open preview modal for successful item
  const handleOpenPreview = (item: BulkItem) => {
    if (!item.card) return;
    setPreviewItem(item);
    setEditFormData(JSON.parse(JSON.stringify(item.card)));
    setIsEditingCard(false);
  };

  // Save edits made to a card
  const handleSaveCardEdit = () => {
    if (!previewItem || !editFormData) return;
    const normalizedCloze = normalizeClozeString(editFormData.exampleCloze);
    const updatedCard: FlashcardOutput = {
      ...editFormData,
      exampleCloze: normalizedCloze,
    };

    setItems((prev) =>
      prev.map((i) => (i.id === previewItem.id ? { ...i, card: updatedCard } : i))
    );
    setPreviewItem((prev) => (prev ? { ...prev, card: updatedCard } : null));
    setIsEditingCard(false);
  };

  // Save All Successful Cards with Duplicate Detection
  const handleSaveAll = async () => {
    const readyItems = items.filter((i) => i.status === "success" && i.card);
    if (readyItems.length === 0 || isSavingAll) return;

    setIsSavingAll(true);
    setSaveBanner(null);

    try {
      // 1. Fetch existing cards for duplicate check
      const allExistingCards = await flashcardRepo.getAll();
      const existingTerms = new Set<string>();

      for (const c of allExistingCards) {
        if (c.canonicalForm)
          existingTerms.add(normalizeTermForDup(c.canonicalForm));
        if (c.term) existingTerms.add(normalizeTermForDup(c.term));
      }

      const duplicateIds = new Set<string>();
      const savedIds = new Set<string>();

      // 2. Identify duplicates and save non-duplicates
      for (const item of readyItems) {
        const card = item.card!;
        const candCanonical = normalizeTermForDup(
          card.canonicalForm || card.term
        );
        const candTerm = normalizeTermForDup(card.term);

        if (existingTerms.has(candCanonical) || existingTerms.has(candTerm)) {
          duplicateIds.add(item.id);
        } else {
          // Save using canonical FlashcardService logic
          // Box 1, due today, Firestore synced
          await FlashcardService.createNewFlashcard(card);
          existingTerms.add(candCanonical);
          existingTerms.add(candTerm);
          savedIds.add(item.id);
        }
      }

      const savedCount = savedIds.size;
      const dupCount = duplicateIds.size;

      // 3. Update items list: Remove saved items, keep duplicates and failed ones
      setItems((prev) =>
        prev
          .filter((i) => !savedIds.has(i.id))
          .map((i) => {
            if (duplicateIds.has(i.id)) {
              return {
                ...i,
                isDuplicate: true,
                duplicateInfo:
                  language === "de"
                    ? "Bereits im Leitner-Kasten vorhanden"
                    : isRTL
                    ? "قبلاً در جعبه وجود دارد"
                    : "Already in Leitner Box",
              };
            }
            return i;
          })
      );

      // 4. Provide transparent user feedback
      if (savedCount > 0 && dupCount === 0) {
        setSaveBanner({
          type: "success",
          message:
            language === "de"
              ? `${formatNumber(savedCount)} Flashcards wurden erfolgreich in Kasten 1 gespeichert.`
              : isRTL
              ? `${formatNumber(savedCount)} فلش‌کارت با موفقیت در جعبه ۱ ذخیره شد.`
              : `${formatNumber(savedCount)} flashcards saved to Box 1.`,
        });
        setRawText("");
      } else if (savedCount > 0 && dupCount > 0) {
        setSaveBanner({
          type: "warning",
          message:
            language === "de"
              ? `${formatNumber(savedCount)} Karten gespeichert. ${formatNumber(dupCount)} Duplikate übersprungen.`
              : isRTL
              ? `${formatNumber(savedCount)} کارت ذخیره شد. ${formatNumber(dupCount)} کارت به دلیل تکراری بودن ذخیره نشدند.`
              : `${formatNumber(savedCount)} cards saved. ${formatNumber(dupCount)} duplicates skipped.`,
        });
      } else if (savedCount === 0 && dupCount > 0) {
        setSaveBanner({
          type: "error",
          message:
            language === "de"
              ? `Keine Karten gespeichert; alle Wörter (${formatNumber(dupCount)}) sind bereits vorhanden.`
              : isRTL
              ? `هیچ کارتی ذخیره نشد؛ تمامی واژه‌ها (${formatNumber(dupCount)} مورد) قبلاً در سیستم ثبت شده‌اند.`
              : `No cards saved; all ${formatNumber(dupCount)} words already exist in the system.`,
        });
      }
    } catch (err) {
      console.error("[BulkAdd] Failed to save cards:", err);
      setSaveBanner({
        type: "error",
        message:
          language === "de"
            ? "Fehler beim Speichern einiger Karten. Bitte versuchen Sie es erneut."
            : isRTL
            ? "خطا در ذخیره‌سازی برخی کارت‌ها. لطفاً دوباره تلاش کنید."
            : "Error saving some cards. Please try again.",
      });
    } finally {
      setIsSavingAll(false);
    }
  };

  // Progress metrics: simple numeric only (e.g. 7 / 12)
  const totalCount = items.length;
  const completedCount = items.filter(
    (i) => i.status === "success" || i.status === "failed"
  ).length;
  const readyCount = items.filter((i) => i.status === "success" && i.card).length;

  return (
    <div className="flex flex-col gap-3.5">
      {/* Save / Status Banner */}
      {saveBanner && (
        <div
          className={`p-3.5 rounded-[18px] border text-[12.5px] font-bold flex items-center justify-between gap-2.5 shadow-[0_4px_14px_rgba(15,23,42,0.04)] animate-fade-in ${
            saveBanner.type === "success"
              ? "bg-emerald-50 dark:bg-emerald-500/12 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-500/30"
              : saveBanner.type === "warning"
              ? "bg-amber-50 dark:bg-amber-500/12 text-amber-800 dark:text-amber-200 border-amber-200 dark:border-amber-500/30"
              : "bg-rose-50 dark:bg-rose-500/12 text-rose-800 dark:text-rose-300 border-rose-200 dark:border-rose-500/30"
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            <span className="material-symbols-outlined text-[19px] shrink-0">
              {saveBanner.type === "success"
                ? "check_circle"
                : saveBanner.type === "warning"
                ? "warning"
                : "error"}
            </span>
            <span className="leading-snug">{saveBanner.message}</span>
          </div>
          {saveBanner.type === "success" && items.length === 0 && (
            <button
              type="button"
              onClick={() => navigate("/cards")}
              className="px-3 h-8 rounded-[10px] bg-[#635BFF] dark:bg-[#6A5AE0] text-white text-[11.5px] font-bold shrink-0 hover:brightness-105 transition cursor-pointer"
            >
              {language === "de"
                ? "Karten anzeigen"
                : isRTL
                ? "مشاهده کارت‌ها"
                : "View Cards"}
            </button>
          )}
        </div>
      )}

      {/* Bulk Input Area */}
      {items.length === 0 && (
        <div className="flex flex-col gap-3.5">
          {/* Primary Multiline Input Card */}
          <section className="rounded-[20px] bg-white dark:bg-[#1A1F31] border border-slate-200/90 dark:border-[#2E354E] p-3.5 shadow-[0_6px_18px_rgba(15,23,42,0.04)] dark:shadow-[0_10px_24px_rgba(0,0,0,0.28)] flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <div className="w-7.5 h-7.5 rounded-[10px] bg-[#ECE9FF] dark:bg-[#2F2466] text-[#5B4AF4] dark:text-[#A394FF] flex items-center justify-center shrink-0">
                  <span className="material-symbols-outlined text-[17px]">
                    playlist_add
                  </span>
                </div>
                <label
                  htmlFor="bulk-words-textarea"
                  className={`text-[12.5px] font-extrabold text-[#15192C] dark:text-white leading-snug ${
                    isRTL ? "font-card-title-fa" : "font-sans"
                  }`}
                >
                  {language === "de"
                    ? "Deutsche Wörter (ein Wort pro Zeile)"
                    : isRTL
                    ? "واژه‌ها یا عبارات آلمانی (هر سطر یک واژه)"
                    : "German words or phrases (one per line)"}
                </label>
              </div>
              {parsedTerms.length > 0 && (
                <span className="shrink-0 text-[11px] font-bold text-[#5B4AF4] dark:text-[#A394FF] bg-[#ECE9FF] dark:bg-[#241E4B] px-2 py-0.5 rounded-[8px] tabular-nums">
                  {formatNumber(parsedTerms.length)}{" "}
                  {language === "de" ? "Wörter" : isRTL ? "واژه" : "words"}
                </span>
              )}
            </div>

            <textarea
              id="bulk-words-textarea"
              dir="ltr"
              rows={6}
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
              placeholder={`Engpass\nschwören\nentgegenkommen\nwohlwollend\nmittlerweile`}
              className="w-full rounded-[13px] bg-[#F5F6FC] dark:bg-[#121625] border border-slate-200/90 dark:border-[#2A314A] p-3 text-[14px] font-medium text-[#15192C] dark:text-white focus:outline-none focus:border-[#635BFF] dark:focus:border-[#8075FF] focus:ring-2 focus:ring-[#635BFF]/15 dark:focus:ring-[#8075FF]/20 resize-none leading-relaxed placeholder:text-slate-400/75 dark:placeholder:text-[#66708A] transition-all font-body-md"
            />

            {/* Prominent Purple Gradient Generate All Button */}
            <button
              type="button"
              id="bulk-generate-all-button"
              onClick={handleGenerateAll}
              disabled={parsedTerms.length === 0 || isProcessingAll}
              className="w-full h-11 rounded-[14px] bg-gradient-to-r from-[#635BFF] via-[#6C5CE7] to-[#7C6BF8] dark:from-[#6A5AE0] dark:via-[#635BFF] dark:to-[#7B6CF6] text-white flex items-center justify-center gap-2 font-extrabold text-[13px] shadow-[0_8px_20px_-4px_rgba(99,91,255,0.44)] dark:shadow-[0_8px_20px_-4px_rgba(99,91,255,0.36)] hover:brightness-105 active:scale-[0.985] transition-all duration-150 cursor-pointer disabled:opacity-45 disabled:shadow-none disabled:cursor-not-allowed"
            >
              <span className="material-symbols-outlined text-[18px] text-amber-200">
                auto_awesome
              </span>
              <span className={isRTL ? "font-body-fa" : "font-sans"}>
                {parsedTerms.length > 0
                  ? language === "de"
                    ? `Alle generieren (${formatNumber(parsedTerms.length)} Wörter)`
                    : isRTL
                    ? `تولید همه (${formatNumber(parsedTerms.length)} واژه)`
                    : `Generate All (${formatNumber(parsedTerms.length)} words)`
                  : language === "de"
                  ? "Alle generieren"
                  : isRTL
                  ? "تولید همه"
                  : "Generate All"}
              </span>
            </button>
          </section>

          {/* Secondary Navigation Panel (Exact Home-screen scale) */}
          <section className="rounded-[20px] bg-white dark:bg-[#1A1F31] border border-slate-200/90 dark:border-[#2E354E] shadow-[0_6px_18px_rgba(15,23,42,0.04)] dark:shadow-[0_10px_24px_rgba(0,0,0,0.28)] overflow-hidden">
            {onSwitchToExtract && (
              <>
                <button
                  type="button"
                  id="switch-to-extract-button"
                  onClick={onSwitchToExtract}
                  className="w-full px-3.5 h-[54px] flex items-center justify-between gap-3 hover:bg-slate-50 dark:hover:bg-white/[0.03] active:bg-slate-100 dark:active:bg-white/[0.05] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#635BFF]/50"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-[38px] h-[38px] rounded-[11px] bg-[#ECE9FF] dark:bg-[#2F2466] text-[#5B4AF4] dark:text-[#9E8FFF] flex items-center justify-center shrink-0">
                      <span className="material-symbols-outlined text-[19px]">
                        document_scanner
                      </span>
                    </div>
                    <span
                      className={`text-[13.5px] font-extrabold text-[#15192C] dark:text-white truncate ${
                        isRTL ? "text-right" : "text-left"
                      }`}
                    >
                      {language === "de"
                        ? "Aus Text oder Bild extrahieren"
                        : isRTL
                        ? "استخراج واژگان از تصویر یا متن"
                        : "Extract from Text or Image"}
                    </span>
                  </div>
                  <span
                    className={`material-symbols-outlined text-[18px] text-slate-400 dark:text-[#9CA4BC] shrink-0 ${
                      isRTL ? "rotate-180" : ""
                    }`}
                  >
                    chevron_right
                  </span>
                </button>
                <div className="h-px bg-slate-100 dark:bg-[#282F45] mx-3.5" />
              </>
            )}

            <button
              type="button"
              id="switch-to-single-add-button"
              onClick={onSwitchToSingle}
              className="w-full px-3.5 h-[54px] flex items-center justify-between gap-3 hover:bg-slate-50 dark:hover:bg-white/[0.03] active:bg-slate-100 dark:active:bg-white/[0.05] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#635BFF]/50"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-[38px] h-[38px] rounded-[11px] bg-[#ECE9FF] dark:bg-[#2F2466] text-[#5B4AF4] dark:text-[#9E8FFF] flex items-center justify-center shrink-0">
                  <span className="material-symbols-outlined text-[19px]">
                    edit_square
                  </span>
                </div>
                <span
                  className={`text-[13.5px] font-extrabold text-[#15192C] dark:text-white truncate ${
                    isRTL ? "text-right" : "text-left"
                  }`}
                >
                  {language === "de"
                    ? "Einzelnes Wort hinzufügen"
                    : isRTL
                    ? "افزودن تکی واژه"
                    : "Add Single Word"}
                </span>
              </div>
              <span
                className={`material-symbols-outlined text-[18px] text-slate-400 dark:text-[#9CA4BC] shrink-0 ${
                  isRTL ? "rotate-180" : ""
                }`}
              >
                chevron_right
              </span>
            </button>
          </section>
        </div>
      )}

      {/* Generated Items List View */}
      {items.length > 0 && (
        <div className="flex flex-col gap-3">
          {/* Header & Simple Numeric Progress */}
          <div className="flex items-center justify-between px-1 gap-2">
            <div className="flex items-center gap-2">
              <span className="text-[13.5px] font-extrabold text-[#15192C] dark:text-white">
                {language === "de"
                  ? "Wortliste"
                  : isRTL
                  ? "فهرست واژه‌ها"
                  : "Word List"}
              </span>
              <span
                className="text-[12px] font-bold text-[#5B4AF4] dark:text-[#A394FF] bg-[#ECE9FF] dark:bg-[#241E4B] px-2.5 py-0.5 rounded-[9px] tabular-nums"
                dir="ltr"
              >
                {formatNumber(completedCount)} / {formatNumber(totalCount)}
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              {items.some((i) => i.status === "idle" || i.status === "failed") && (
                <button
                  type="button"
                  onClick={handleGenerateAll}
                  disabled={isProcessingAll || isSavingAll}
                  className="h-8 px-2.5 rounded-[10px] bg-[#ECE9FF] dark:bg-[#241E4B] text-[#5B4AF4] dark:text-[#A394FF] text-[11.5px] font-bold hover:brightness-95 transition flex items-center gap-1 cursor-pointer disabled:opacity-50"
                >
                  <span className="material-symbols-outlined text-[15px]">
                    refresh
                  </span>
                  <span>
                    {language === "de"
                      ? "Fehlgeschlagene"
                      : isRTL
                      ? "تلاش برای ناموفق‌ها"
                      : "Retry Failed"}
                  </span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  if (
                    readyCount > 0 &&
                    !window.confirm(
                      language === "de"
                        ? "Möchten Sie die aktuelle Liste löschen und das Eingabefeld wieder öffnen?"
                        : isRTL
                        ? "آیا مایلید فهرست فعلی پاک شده و کادر ورودی باز شود؟"
                        : "Clear the current list and return to the input box?"
                    )
                  ) {
                    return;
                  }
                  setItems([]);
                  setSaveBanner(null);
                }}
                disabled={isProcessingAll || isSavingAll}
                className="h-8 px-2 rounded-[10px] text-[11.5px] font-semibold text-slate-500 dark:text-[#9CA4BC] hover:text-rose-600 dark:hover:text-rose-400 transition cursor-pointer disabled:opacity-50"
              >
                {language === "de"
                  ? "Alle löschen"
                  : isRTL
                  ? "پاک کردن همه"
                  : "Clear All"}
              </button>
            </div>
          </div>

          {/* Items Compact List */}
          <div className="flex flex-col gap-2">
            {items.map((item) => (
              <div
                key={item.id}
                id={`bulk-item-${item.id}`}
                className={`rounded-[18px] bg-white dark:bg-[#1A1F31] border px-3.5 py-3 flex items-center justify-between gap-2.5 shadow-[0_4px_14px_rgba(15,23,42,0.03)] dark:shadow-[0_6px_18px_rgba(0,0,0,0.22)] transition ${
                  item.isDuplicate
                    ? "border-amber-400/60 dark:border-amber-500/45"
                    : item.status === "failed"
                    ? "border-rose-300/80 dark:border-rose-500/45"
                    : item.status === "success"
                    ? "border-emerald-300/70 dark:border-emerald-500/35"
                    : "border-slate-200/90 dark:border-[#2E354E]"
                }`}
              >
                {/* Term & Info */}
                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                  <div className="shrink-0">
                    {item.status === "generating" ? (
                      <span className="w-4.5 h-4.5 rounded-full border-2 border-[#635BFF] dark:border-[#8075FF] border-t-transparent animate-spin block" />
                    ) : item.status === "success" ? (
                      <span className="material-symbols-outlined text-[19px] text-emerald-600 dark:text-emerald-400 block">
                        check_circle
                      </span>
                    ) : item.status === "failed" ? (
                      <span className="material-symbols-outlined text-[19px] text-rose-600 dark:text-rose-400 block">
                        error
                      </span>
                    ) : (
                      <span className="material-symbols-outlined text-[19px] text-slate-400 dark:text-[#7F88A4] block">
                        hourglass_empty
                      </span>
                    )}
                  </div>

                  <div className="flex flex-col gap-0.5 min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span
                        dir="ltr"
                        className="font-card-title-de font-extrabold text-[14.5px] text-[#15192C] dark:text-white tracking-tight"
                      >
                        {item.term}
                      </span>

                      {item.status === "generating" && (
                        <span className="text-[10.5px] font-bold text-[#5B4AF4] dark:text-[#A394FF] bg-[#ECE9FF] dark:bg-[#241E4B] px-2 py-0.5 rounded-[7px]">
                          {language === "de"
                            ? "Wird generiert..."
                            : isRTL
                            ? "در حال تولید..."
                            : "Generating..."}
                        </span>
                      )}
                      {item.status === "success" && !item.isDuplicate && (
                        <span className="text-[10.5px] font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-500/12 px-2 py-0.5 rounded-[7px]">
                          {language === "de"
                            ? "Bereit"
                            : isRTL
                            ? "آماده"
                            : "Ready"}
                        </span>
                      )}
                      {item.isDuplicate && (
                        <span className="text-[10.5px] font-bold text-amber-700 dark:text-amber-300 bg-amber-500/15 px-2 py-0.5 rounded-[7px]">
                          {language === "de"
                            ? "Duplikat"
                            : isRTL
                            ? "تکراری"
                            : "Duplicate"}
                        </span>
                      )}
                      {item.status === "failed" && (
                        <span className="text-[10.5px] font-bold text-rose-700 dark:text-rose-300 bg-rose-500/12 px-2 py-0.5 rounded-[7px]">
                          {language === "de"
                            ? "Fehlgeschlagen"
                            : isRTL
                            ? "ناموفق"
                            : "Failed"}
                        </span>
                      )}
                    </div>

                    {item.status === "success" && item.card && (
                      <p className="text-[12.5px] text-slate-600 dark:text-[#B0B8D0] truncate">
                        {item.card.primaryMeaning}
                      </p>
                    )}
                    {item.isDuplicate && (
                      <p className="text-[11.5px] text-amber-700 dark:text-amber-300 truncate">
                        {item.duplicateInfo ||
                          (language === "de"
                            ? "Bereits vorhanden"
                            : isRTL
                            ? "قبلاً در سیستم ثبت شده است"
                            : "Already exists")}
                      </p>
                    )}
                    {item.status === "failed" && (
                      <p className="text-[11.5px] text-rose-600 dark:text-rose-400 truncate">
                        {item.error ||
                          (language === "de"
                            ? "Fehler beim Generieren"
                            : isRTL
                            ? "خطا در تولید واژه"
                            : "Failed to generate word")}
                      </p>
                    )}
                  </div>
                </div>

                {/* Per-Item Actions */}
                <div className="flex items-center gap-1 shrink-0">
                  {item.status === "failed" && (
                    <button
                      type="button"
                      onClick={() => processSingleItem(item.id)}
                      disabled={isProcessingAll}
                      className="h-8 px-2.5 rounded-[10px] bg-[#635BFF] dark:bg-[#6A5AE0] text-white text-[11.5px] font-bold flex items-center gap-1 hover:brightness-105 active:scale-95 transition cursor-pointer disabled:opacity-45"
                    >
                      <span className="material-symbols-outlined text-[14px]">
                        refresh
                      </span>
                      <span>
                        {language === "de"
                          ? "Neu"
                          : isRTL
                          ? "تلاش دوباره"
                          : "Retry"}
                      </span>
                    </button>
                  )}

                  {item.status === "success" && (
                    <button
                      type="button"
                      onClick={() => handleOpenPreview(item)}
                      className="w-8 h-8 rounded-[10px] text-slate-500 dark:text-[#9CA4BC] hover:text-[#15192C] dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/[0.06] flex items-center justify-center transition cursor-pointer"
                      title={
                        language === "de"
                          ? "Vorschau & Bearbeiten"
                          : isRTL
                          ? "پیش‌نمایش و ویرایش"
                          : "Preview & Edit"
                      }
                    >
                      <span className="material-symbols-outlined text-[18px]">
                        visibility
                      </span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => handleRemoveItem(item.id)}
                    disabled={item.status === "generating"}
                    className="w-8 h-8 rounded-[10px] text-slate-400 dark:text-[#848DA8] hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-500/10 flex items-center justify-center transition cursor-pointer disabled:opacity-40"
                    title={
                      language === "de"
                        ? "Entfernen"
                        : isRTL
                        ? "حذف از فهرست"
                        : "Remove"
                    }
                  >
                    <span className="material-symbols-outlined text-[18px]">
                      close
                    </span>
                  </button>
                </div>
              </div>
            ))}
          </div>

          {/* Primary Action Button: Save All */}
          {readyCount > 0 && (
            <div className="sticky bottom-20 z-20 pt-2">
              <button
                type="button"
                id="bulk-save-all-button"
                onClick={handleSaveAll}
                disabled={isSavingAll || isProcessingAll}
                className="w-full h-11.5 rounded-[15px] bg-gradient-to-r from-[#635BFF] via-[#6C5CE7] to-[#7C6BF8] dark:from-[#6A5AE0] dark:via-[#635BFF] dark:to-[#7B6CF6] text-white flex items-center justify-center gap-2 font-extrabold text-[13.5px] shadow-[0_8px_22px_-4px_rgba(99,91,255,0.45)] hover:brightness-105 active:scale-[0.985] transition-all duration-150 cursor-pointer disabled:opacity-45 disabled:shadow-none"
              >
                {isSavingAll ? (
                  <div className="flex items-center gap-2">
                    <span className="w-4 h-4 rounded-full border-2 border-white border-t-transparent animate-spin" />
                    <span>
                      {language === "de"
                        ? "Karten werden in Kasten 1 gespeichert..."
                        : isRTL
                        ? "در حال ذخیره کارت‌ها در جعبه ۱..."
                        : "Saving cards to Box 1..."}
                    </span>
                  </div>
                ) : (
                  <>
                    <span className="material-symbols-outlined text-[19px]">
                      check_circle
                    </span>
                    <span>
                      {language === "de"
                        ? `Alle speichern (${formatNumber(readyCount)} Karten)`
                        : isRTL
                        ? `ذخیره همه (${formatNumber(readyCount)} کارت)`
                        : `Save All (${formatNumber(readyCount)} cards)`}
                    </span>
                  </>
                )}
              </button>
            </div>
          )}
        </div>
      )}

      {/* Modal: Preview / Manual Edit for individual card */}
      {previewItem && previewItem.card && template && (
        <div className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-sm flex items-center justify-center p-3.5 animate-fade-in">
          <div className="bg-white dark:bg-[#1A1F31] text-[#15192C] dark:text-white rounded-[24px] max-w-sm w-full max-h-[90vh] flex flex-col border border-slate-200/90 dark:border-[#2E354E] shadow-2xl overflow-hidden">
            {/* Modal Header */}
            <div className="px-4 py-3 border-b border-slate-100 dark:border-[#282F45] flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-[14.5px] font-extrabold text-[#15192C] dark:text-white">
                  {isEditingCard
                    ? language === "de"
                      ? "Karte bearbeiten"
                      : isRTL
                      ? "ویرایش کارت"
                      : "Edit Card"
                    : language === "de"
                    ? "Kartenvorschau"
                    : isRTL
                    ? "پیش‌نمایش کارت"
                    : "Card Preview"}
                </span>
                <span
                  dir="ltr"
                  className="text-[12.5px] font-bold text-[#5B4AF4] dark:text-[#A394FF] truncate"
                >
                  ({previewItem.card.canonicalForm || previewItem.term})
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setPreviewItem(null);
                  setIsEditingCard(false);
                }}
                className="w-8 h-8 rounded-[10px] flex items-center justify-center text-slate-400 dark:text-[#9CA4BC] hover:text-[#15192C] dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/[0.06] transition cursor-pointer shrink-0"
              >
                <span className="material-symbols-outlined text-[19px]">
                  close
                </span>
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-3.5 overflow-y-auto flex-1 flex flex-col gap-3">
              {!isEditingCard ? (
                <>
                  <FlashcardRenderer
                    card={previewItem.card}
                    template={template}
                    displayMode="both"
                    frontMode="word"
                    onDraftCardUpdate={(updatedCard) => {
                      setItems((prev) =>
                        prev.map((i) =>
                          i.id === previewItem.id ? { ...i, card: updatedCard } : i
                        )
                      );
                      setPreviewItem((prev) =>
                        prev ? { ...prev, card: updatedCard } : null
                      );
                      setEditFormData(updatedCard);
                    }}
                  />
                  <div className="flex justify-end pt-1">
                    <button
                      type="button"
                      onClick={() => setIsEditingCard(true)}
                      className="px-3.5 h-9 rounded-[12px] bg-[#ECE9FF] dark:bg-[#2F2466] text-[#5B4AF4] dark:text-[#B4A8FF] text-[12px] font-bold flex items-center gap-1.5 transition active:scale-95 cursor-pointer"
                    >
                      <span className="material-symbols-outlined text-[16px]">
                        edit
                      </span>
                      <span>
                        {language === "de"
                          ? "Manuell bearbeiten"
                          : isRTL
                          ? "ویرایش دستی اطلاعات"
                          : "Edit Details"}
                      </span>
                    </button>
                  </div>
                </>
              ) : (
                editFormData && (
                  <div className="flex flex-col gap-3">
                    <div>
                      <label className="text-[11.5px] font-bold text-slate-500 dark:text-[#9CA4BC] block mb-1">
                        {isCardOutputRTL(editFormData)
                          ? language === "de"
                            ? "Persische Bedeutung"
                            : isRTL
                            ? "معنی فارسی"
                            : "Persian Meaning"
                          : language === "de"
                          ? "Englische Bedeutung"
                          : isRTL
                          ? "معنی انگلیسی"
                          : "English Meaning"}
                      </label>
                      <input
                        type="text"
                        dir={isCardOutputRTL(editFormData) ? "rtl" : "ltr"}
                        value={editFormData.primaryMeaning}
                        onChange={(e) =>
                          setEditFormData({
                            ...editFormData,
                            primaryMeaning: e.target.value,
                          })
                        }
                        className="w-full rounded-[12px] bg-[#F5F6FC] dark:bg-[#121625] border border-slate-200/90 dark:border-[#2A314A] px-3 py-2 text-[13px] text-[#15192C] dark:text-white focus:outline-none focus:border-[#635BFF]"
                      />
                    </div>

                    <div>
                      <label className="text-[11.5px] font-bold text-slate-500 dark:text-[#9CA4BC] block mb-1">
                        {language === "de"
                          ? "Beispielsatz (Deutsch)"
                          : isRTL
                          ? "جمله نمونه کامل (آلمانی)"
                          : "Full Example Sentence (German)"}
                      </label>
                      <textarea
                        dir="ltr"
                        rows={2}
                        value={editFormData.exampleFull}
                        onChange={(e) =>
                          setEditFormData({
                            ...editFormData,
                            exampleFull: e.target.value,
                          })
                        }
                        className="w-full rounded-[12px] bg-[#F5F6FC] dark:bg-[#121625] border border-slate-200/90 dark:border-[#2A314A] px-3 py-2 text-[13px] text-[#15192C] dark:text-white focus:outline-none focus:border-[#635BFF]"
                      />
                    </div>

                    <div>
                      <label className="text-[11.5px] font-bold text-slate-500 dark:text-[#9CA4BC] block mb-1">
                        {language === "de"
                          ? "Übersetzung des Beispielsatzes"
                          : isRTL
                          ? "ترجمه جمله"
                          : "Sentence Translation"}
                      </label>
                      <textarea
                        dir={isCardOutputRTL(editFormData) ? "rtl" : "ltr"}
                        rows={2}
                        value={editFormData.exampleTranslation}
                        onChange={(e) =>
                          setEditFormData({
                            ...editFormData,
                            exampleTranslation: e.target.value,
                          })
                        }
                        className="w-full rounded-[12px] bg-[#F5F6FC] dark:bg-[#121625] border border-slate-200/90 dark:border-[#2A314A] px-3 py-2 text-[13px] text-[#15192C] dark:text-white focus:outline-none focus:border-[#635BFF]"
                      />
                    </div>

                    <div>
                      <label className="text-[11.5px] font-bold text-slate-500 dark:text-[#9CA4BC] block mb-1">
                        {language === "de"
                          ? "Erklärung & Verwendung"
                          : isRTL
                          ? "توضیحات و کاربرد"
                          : "Explanation & Usage"}
                      </label>
                      <textarea
                        dir={isCardOutputRTL(editFormData) ? "rtl" : "ltr"}
                        rows={2}
                        value={editFormData.explanation}
                        onChange={(e) =>
                          setEditFormData({
                            ...editFormData,
                            explanation: e.target.value,
                          })
                        }
                        className="w-full rounded-[12px] bg-[#F5F6FC] dark:bg-[#121625] border border-slate-200/90 dark:border-[#2A314A] px-3 py-2 text-[13px] text-[#15192C] dark:text-white focus:outline-none focus:border-[#635BFF]"
                      />
                    </div>

                    <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-[#282F45]">
                      <button
                        type="button"
                        onClick={() => setIsEditingCard(false)}
                        className="px-3.5 h-9 rounded-[11px] border border-slate-200 dark:border-[#343C58] text-slate-600 dark:text-[#B0B8D0] text-[12px] font-semibold hover:bg-slate-50 dark:hover:bg-white/[0.04] transition cursor-pointer"
                      >
                        {language === "de"
                          ? "Abbrechen"
                          : isRTL
                          ? "انصراف"
                          : "Cancel"}
                      </button>
                      <button
                        type="button"
                        onClick={handleSaveCardEdit}
                        className="px-4 h-9 rounded-[11px] bg-[#635BFF] dark:bg-[#6A5AE0] text-white text-[12px] font-bold shadow-[0_3px_10px_rgba(99,91,255,0.3)] hover:brightness-105 transition cursor-pointer"
                      >
                        {language === "de"
                          ? "Speichern"
                          : isRTL
                          ? "ذخیره تغییرات"
                          : "Save Changes"}
                      </button>
                    </div>
                  </div>
                )
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
