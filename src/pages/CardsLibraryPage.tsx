import React, { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { flashcardRepo, leitnerRepo } from "../repositories";
import type { Flashcard, LeitnerState } from "../types";
import { isDue } from "../utils/dateUtils";
import { useLanguage } from "../context/LanguageContext";
import { GrammarAuditModal } from "../components/grammar/GrammarAuditModal";

export const CardsLibraryPage: React.FC = () => {
  const navigate = useNavigate();
  const { t, formatNumber, formatReviewDate, isRTL } = useLanguage();

  const [cards, setCards] = useState<Flashcard[]>([]);
  const [states, setStates] = useState<Map<string, LeitnerState>>(new Map());
  const [loading, setLoading] = useState(true);
  const [isAuditModalOpen, setIsAuditModalOpen] = useState(false);

  const [searchQuery, setSearchQuery] = useState("");
  const [selectedBoxFilter, setSelectedBoxFilter] = useState<number | "all">(
    "all"
  );
  const [onlyDueFilter, setOnlyDueFilter] = useState(false);

  useEffect(() => {
    loadCards();

    const onActive = () => {
      loadCards();
    };

    window.addEventListener("focus", onActive);
    window.addEventListener("leitner-data-sync", onActive);
    return () => {
      window.removeEventListener("focus", onActive);
      window.removeEventListener("leitner-data-sync", onActive);
    };
  }, []);

  const loadCards = async () => {
    setLoading(true);
    try {
      const allCards = await flashcardRepo.getAll();
      const allStates = await leitnerRepo.getAll();

      const map = new Map<string, LeitnerState>();
      allStates.forEach((s) => map.set(s.cardId, s));

      setCards(allCards);
      setStates(map);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const filteredCards = useMemo(() => {
    const trimmedQuery = searchQuery.toLowerCase().trim();

    return cards.filter((card) => {
      const state = states.get(card.id);

      // Box filter
      if (selectedBoxFilter !== "all") {
        if (!state || state.box !== selectedBoxFilter) return false;
      }

      // Due filter
      if (onlyDueFilter) {
        if (!state || !isDue(state.nextReviewDate)) return false;
      }

      // Search query
      if (trimmedQuery) {
        const matchTerm = card.term.toLowerCase().includes(trimmedQuery);
        const matchCanonical = card.canonicalForm
          .toLowerCase()
          .includes(trimmedQuery);
        const matchMeaning = card.primaryMeaning
          .toLowerCase()
          .includes(trimmedQuery);
        const matchSynonym = card.synonym
          ? card.synonym.toLowerCase().includes(trimmedQuery)
          : false;
        const matchExample = card.exampleFull
          .toLowerCase()
          .includes(trimmedQuery);
        return (
          matchTerm ||
          matchCanonical ||
          matchMeaning ||
          matchSynonym ||
          matchExample
        );
      }

      return true;
    });
  }, [cards, states, selectedBoxFilter, onlyDueFilter, searchQuery]);

  return (
    <div
      className={`min-h-screen bg-[#F5F6FC] dark:bg-[#0D0F18] text-[#15192C] dark:text-[#F3F4F8] antialiased pb-24 flex flex-col relative overflow-x-hidden ${
        isRTL ? "font-body-fa" : "font-sans"
      }`}
    >
      {/* Subtle Ambient Top Glow — matches Home & Setup theme */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-0 h-72 -z-10 bg-[radial-gradient(ellipse_at_top,_rgba(109,93,251,0.11),_transparent_70%)] dark:bg-[radial-gradient(ellipse_at_top,_rgba(92,74,228,0.16),_transparent_70%)]"
      />

      <div className="w-full max-w-[400px] mx-auto flex flex-col flex-1 relative">
        {/* Sticky Translucent Header */}
        <header className="sticky top-0 z-30 bg-[#F5F6FC]/92 dark:bg-[#0D0F18]/92 backdrop-blur-md px-4 h-12 flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-2 min-w-0">
            <h1
              className={`text-[18px] font-extrabold text-[#15192C] dark:text-white tracking-tight leading-none truncate ${
                isRTL ? "font-card-title-fa" : "font-sans"
              }`}
            >
              {t.cardsLibrary.title}
            </h1>
            <span className="shrink-0 text-[11px] font-bold px-2 py-0.5 rounded-[9px] bg-[#ECE9FF] dark:bg-[#241E4B] text-[#5B4AF4] dark:text-[#A394FF] tabular-nums">
              {t.cardsLibrary.totalCardsCount.replace(
                "{count}",
                formatNumber(filteredCards.length)
              )}
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setIsAuditModalOpen(true)}
              className="w-8.5 h-8.5 rounded-[11px] flex items-center justify-center bg-white dark:bg-[#1A1F31] text-[#5B4AF4] dark:text-[#A394FF] border border-slate-200/90 dark:border-[#2E354E] shadow-[0_2px_8px_rgba(15,23,42,0.04)] dark:shadow-[0_4px_12px_rgba(0,0,0,0.24)] hover:border-[#635BFF]/50 dark:hover:border-[#6A5AE0]/60 active:scale-95 transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#635BFF]/50"
              title={
                isRTL ? "بررسی صحت گرامر کارت‌ها" : "Grammar Accuracy Audit"
              }
              aria-label={
                isRTL ? "بررسی صحت گرامر کارت‌ها" : "Grammar Accuracy Audit"
              }
            >
              <span className="material-symbols-outlined text-[18px]">
                fact_check
              </span>
            </button>
            <Link
              to="/add"
              className="w-8.5 h-8.5 rounded-[11px] flex items-center justify-center bg-gradient-to-br from-[#6C5CE7] to-[#7466FF] hover:from-[#5E4EE0] hover:to-[#6658F5] text-white active:scale-95 transition-all shadow-[0_4px_12px_rgba(99,91,255,0.34)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#635BFF]/50"
              title={t.addCard.title}
              aria-label={t.addCard.title}
            >
              <span className="material-symbols-outlined text-[19px]">add</span>
            </Link>
          </div>
        </header>

        {/* Main Content */}
        <main className="flex-1 px-4 pt-1 pb-4 flex flex-col gap-3">
          {/* Compact Rounded Search Field */}
          <div className="h-10.5 rounded-[15px] bg-white dark:bg-[#1A1F31] border border-slate-200/90 dark:border-[#2E354E] px-3 flex items-center gap-2 shadow-[0_4px_14px_rgba(15,23,42,0.03)] dark:shadow-[0_6px_18px_rgba(0,0,0,0.22)] focus-within:border-[#635BFF] dark:focus-within:border-[#8075FF] focus-within:ring-2 focus-within:ring-[#635BFF]/15 dark:focus-within:ring-[#8075FF]/20 transition-all">
            <span
              className="material-symbols-outlined text-slate-400 dark:text-[#8E96B0] text-[18px] shrink-0"
              aria-hidden="true"
            >
              search
            </span>
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t.cardsLibrary.searchPlaceholder}
              className="flex-1 min-w-0 bg-transparent text-[13px] font-medium text-[#15192C] dark:text-white focus:outline-none placeholder:text-slate-400 dark:placeholder:text-[#7F88A4]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                aria-label={t.common.close}
                className="w-6 h-6 rounded-full flex items-center justify-center text-slate-400 dark:text-[#8E96B0] hover:text-[#15192C] dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/[0.06] transition-colors cursor-pointer shrink-0"
              >
                <span className="material-symbols-outlined text-[15px]">
                  close
                </span>
              </button>
            )}
          </div>

          {/* Horizontal Leitner Box & Due Filter Chips */}
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5 -mx-4 px-4">
            {/* All Boxes */}
            <button
              type="button"
              onClick={() => setSelectedBoxFilter("all")}
              aria-pressed={selectedBoxFilter === "all"}
              className={`shrink-0 h-[32px] px-2.5 rounded-[11px] text-[11.5px] font-bold transition-all active:scale-95 cursor-pointer whitespace-nowrap ${
                selectedBoxFilter === "all"
                  ? "bg-[#635BFF] dark:bg-[#6A5AE0] text-white shadow-[0_3px_10px_rgba(99,91,255,0.3)]"
                  : "bg-white dark:bg-[#1A1F31] text-slate-600 dark:text-[#B0B8D0] border border-slate-200/90 dark:border-[#2E354E] hover:border-[#635BFF]/40 dark:hover:border-[#6A5AE0]/50 hover:text-[#15192C] dark:hover:text-white"
              }`}
            >
              {t.cardsLibrary.filterAllBoxes}
            </button>

            {/* Boxes 1 to 5 */}
            {[1, 2, 3, 4, 5].map((boxNum) => {
              const isSelected = selectedBoxFilter === boxNum;
              return (
                <button
                  key={boxNum}
                  type="button"
                  onClick={() => setSelectedBoxFilter(boxNum)}
                  aria-pressed={isSelected}
                  className={`shrink-0 h-[32px] px-2.5 rounded-[11px] text-[11.5px] font-bold transition-all active:scale-95 cursor-pointer whitespace-nowrap tabular-nums ${
                    isSelected
                      ? "bg-[#635BFF] dark:bg-[#6A5AE0] text-white shadow-[0_3px_10px_rgba(99,91,255,0.3)]"
                      : "bg-white dark:bg-[#1A1F31] text-slate-600 dark:text-[#B0B8D0] border border-slate-200/90 dark:border-[#2E354E] hover:border-[#635BFF]/40 dark:hover:border-[#6A5AE0]/50 hover:text-[#15192C] dark:hover:text-white"
                  }`}
                >
                  {t.common.box} {formatNumber(boxNum)}
                </button>
              );
            })}

            {/* Due Today Filter */}
            <button
              type="button"
              onClick={() => setOnlyDueFilter(!onlyDueFilter)}
              aria-pressed={onlyDueFilter}
              className={`shrink-0 h-[32px] px-2.5 rounded-[11px] text-[11.5px] font-bold flex items-center gap-1 transition-all active:scale-95 cursor-pointer whitespace-nowrap ${
                onlyDueFilter
                  ? "bg-amber-500 dark:bg-amber-500/90 text-white shadow-[0_3px_10px_rgba(245,158,11,0.28)]"
                  : "bg-white dark:bg-[#1A1F31] text-slate-600 dark:text-[#B0B8D0] border border-slate-200/90 dark:border-[#2E354E] hover:border-amber-400/60 dark:hover:border-amber-500/50 hover:text-[#15192C] dark:hover:text-white"
              }`}
            >
              <span
                className="material-symbols-outlined text-[14px]"
                aria-hidden="true"
              >
                schedule
              </span>
              <span>{t.cardsLibrary.filterDueToday}</span>
            </button>
          </div>

          {/* Flashcard List */}
          {loading ? (
            <div className="py-14 flex flex-col items-center justify-center gap-2.5">
              <div className="w-7 h-7 rounded-full border-2 border-[#635BFF] dark:border-[#8075FF] border-t-transparent animate-spin" />
              <span className="text-[12.5px] text-slate-500 dark:text-[#9CA4BC] font-medium">
                {t.common.loading}
              </span>
            </div>
          ) : filteredCards.length === 0 ? (
            <div className="p-7 rounded-[20px] bg-white dark:bg-[#1A1F31] border border-slate-200/90 dark:border-[#2E354E] shadow-[0_4px_14px_rgba(15,23,42,0.03)] dark:shadow-[0_6px_18px_rgba(0,0,0,0.22)] text-center flex flex-col items-center gap-2">
              <div className="w-11 h-11 rounded-[14px] bg-[#ECE9FF] dark:bg-[#241E4B] text-[#5B4AF4] dark:text-[#A394FF] flex items-center justify-center mb-0.5">
                <span className="material-symbols-outlined text-[22px]">
                  search_off
                </span>
              </div>
              <p
                className={`text-[14px] font-extrabold text-[#15192C] dark:text-white ${
                  isRTL ? "font-card-title-fa" : "font-sans"
                }`}
              >
                {t.cardsLibrary.noCardsFound}
              </p>
              <p className="text-[12px] text-slate-500 dark:text-[#9CA4BC] max-w-[250px] leading-relaxed">
                {t.cardsLibrary.noCardsDescription}
              </p>
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              {filteredCards.map((card) => {
                const state = states.get(card.id);
                const boxNum = state?.box || 1;
                const nextDate = state?.nextReviewDate || "";
                const isCardDue = nextDate ? isDue(nextDate) : false;

                return (
                  <button
                    key={card.id}
                    type="button"
                    onClick={() => navigate(`/cards/${card.id}`)}
                    className="group w-full rounded-[18px] bg-white dark:bg-[#1A1F31] border border-slate-200/90 dark:border-[#2E354E] px-3.5 py-2.5 shadow-[0_4px_14px_rgba(15,23,42,0.03)] dark:shadow-[0_6px_18px_rgba(0,0,0,0.22)] hover:border-[#635BFF]/45 dark:hover:border-[#6A5AE0]/60 active:scale-[0.99] transition-all duration-150 flex items-center justify-between gap-2.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#635BFF]/50"
                  >
                    {/* Vocabulary & Meaning */}
                    <div
                      className={`flex-1 min-w-0 flex flex-col gap-0.5 ${
                        isRTL ? "text-right" : "text-left"
                      }`}
                    >
                      <div className="flex items-center flex-wrap gap-1.5">
                        <span
                          className="font-card-title-de text-[15px] font-extrabold text-[#15192C] dark:text-white leading-snug break-words"
                          dir="ltr"
                        >
                          {card.canonicalForm || card.term}
                        </span>
                        {card.grammar?.kind === "noun" &&
                          card.grammar.article && (
                            <span
                              className="shrink-0 text-[10.5px] font-extrabold px-1.5 py-0.5 rounded-[7px] bg-[#ECE9FF] dark:bg-[#2F2466] text-[#5B4AF4] dark:text-[#A394FF] leading-none"
                              dir="ltr"
                            >
                              {card.grammar.article}
                            </span>
                          )}
                      </div>
                      <p
                        className="text-[13px] font-medium text-slate-600 dark:text-[#B0B8D0] leading-relaxed line-clamp-2"
                        dir={isRTL ? "rtl" : "auto"}
                      >
                        {card.primaryMeaning}
                      </p>
                    </div>

                    {/* Secondary Metadata: Leitner Box & Next Review */}
                    <div className="flex flex-col items-end justify-center gap-1.5 shrink-0">
                      <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-[9px] bg-slate-100/90 dark:bg-[#23293F] text-slate-600 dark:text-[#B8C0D9] border border-slate-200/70 dark:border-[#323A56] tabular-nums whitespace-nowrap">
                        {t.common.box} {formatNumber(boxNum)}
                      </span>
                      <span
                        className={`text-[11px] tabular-nums whitespace-nowrap ${
                          isCardDue
                            ? "text-amber-600 dark:text-amber-400 font-bold"
                            : "text-slate-400 dark:text-[#848DA8] font-medium"
                        }`}
                      >
                        {nextDate ? formatReviewDate(nextDate) : "—"}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </main>

        <GrammarAuditModal
          isOpen={isAuditModalOpen}
          onClose={() => setIsAuditModalOpen(false)}
        />
      </div>
    </div>
  );
};
