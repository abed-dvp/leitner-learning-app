import React, { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { flashcardRepo, leitnerRepo, settingsRepo, templateRepo } from "../repositories";
import { StudySessionService } from "../services/StudySessionService";
import { AudioService } from "../services/AudioService";
import { DailyReviewTracker } from "../services/DailyReviewTracker";
import { SessionPreferencesService } from "../services/SessionPreferencesService";
import { FlashcardRenderer } from "../components/flashcard/FlashcardRenderer";
import { FlashcardEditModal } from "../components/flashcard/FlashcardEditModal";
import { StudyActionButtons } from "../components/study/StudyActionButtons";
import { StudyVisualFeedback } from "../components/study/StudyVisualFeedback";
import { extractGrammarFormAudio } from "../utils/quickReviewAudio";
import { resolveStudyRevealAudioSequence } from "../utils/audioSequence";
import { isTransformedExampleApplicable } from "../utils/backSectionRegistry";
import { getLocalToday } from "../utils/dateUtils";
import { useWakeLock } from "../hooks/useWakeLock";
import { useLanguage } from "../context/LanguageContext";
import { resolveCardOutputLanguage, type SupportedTTSLanguage } from "../utils/cardLanguage";
import type { AppSettings, CardTemplate, Flashcard, FrontMode, LeitnerBoxNumber, LeitnerState, StudyActionType, StudySession } from "../types";
import { isCardStarred } from "../types";

export const StudySessionPage: React.FC = () => {
  const navigate = useNavigate();
  const { t, formatNumber, isRTL } = useLanguage();

  const [session, setSession] = useState<StudySession | null>(null);
  const [template, setTemplate] = useState<CardTemplate | null>(null);
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [currentCard, setCurrentCard] = useState<Flashcard | null>(null);
  const [currentState, setCurrentState] = useState<LeitnerState | null>(null);

  const [isRevealed, setIsRevealed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [processing, setProcessing] = useState(false);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [feedbackAction, setFeedbackAction] = useState<{ action: StudyActionType; id: number } | null>(null);
  const revealSequenceRef = useRef(0);

  // Screen Wake Lock: Keep screen awake during study session
  const keepScreenAwake =
    session?.keepScreenAwake ??
    settings?.study?.keepScreenAwake ??
    settings?.keepScreenAwake ??
    true;
  useWakeLock(keepScreenAwake);

  useEffect(() => {
    loadSession();
    return () => {
      revealSequenceRef.current += 1;
      AudioService.stop();
    };
  }, []);

  const playFrontAudioIfEnabled = (
    card: Flashcard | null,
    frontMode: FrontMode,
    studySettings?: AppSettings["study"],
    sessionSetting?: boolean,
    audioSpeed?: number
  ) => {
    // 1. Stop any ongoing playback
    AudioService.stop();

    if (!card) return;

    // 2. Cloze mode protection: do NOT automatically play exampleFull to avoid revealing the missing answer
    if (frontMode !== "word" && frontMode !== "word-meaning" && (frontMode as string) !== "word-persian") return;

    // 3. Setting check (session-level override or persistent study setting)
    const isEnabled = sessionSetting ?? studySettings?.autoPlayAudioOnCardAppearance ?? false;
    if (!isEnabled) return;

    // 4. Audio source: canonicalForm || term
    const textToSpeak = (card.canonicalForm || card.term || "").trim();
    if (!textToSpeak) return;

    AudioService.speak({
      text: textToSpeak,
      speed: audioSpeed || 1.0,
    });
  };

  const loadSession = async () => {
    setLoading(true);
    try {
      const parsedSession = SessionPreferencesService.loadActiveStudySession();
      if (!parsedSession) {
        navigate("/study/setup");
        return;
      }
      const tpl = await templateRepo.getDefault();
      const appSettings = await settingsRepo.get();

      setSession(parsedSession);
      setTemplate(tpl);
      setSettings(appSettings);

      if (parsedSession.queue.length > 0) {
        await loadCardForHead(parsedSession.queue[0], parsedSession, appSettings);
      }
    } catch (err) {
      console.error(err);
      navigate("/study/setup");
    } finally {
      setLoading(false);
    }
  };

  const loadCardForHead = async (
    cardId: string,
    currentActiveSession: StudySession | null = session,
    currentActiveSettings: AppSettings | null = settings
  ) => {
    // Record card as seen today immediately
    DailyReviewTracker.markCardSeenToday(cardId);

    // Stop any previous audio and cancel pending reveal sequence
    revealSequenceRef.current += 1;
    AudioService.stop();
    setIsRevealed(false);

    let card = await flashcardRepo.getById(cardId);
    const today = getLocalToday();
    if (card && card.lastSeenDate !== today) {
      const cardWithSeen: Flashcard = {
        ...card,
        lastSeenDate: today,
        updatedAt: new Date().toISOString(),
      };
      await flashcardRepo.save(cardWithSeen);
      card = cardWithSeen;
    }

    const state = await leitnerRepo.getByCardId(cardId);
    setCurrentCard(card || null);
    setCurrentState(state || null);

    if (card && currentActiveSession) {
      playFrontAudioIfEnabled(
        card,
        currentActiveSession.frontMode,
        currentActiveSettings?.study,
        currentActiveSession.autoPlayAudioOnCardAppearance,
        currentActiveSettings?.audio?.speechRate
      );
    }
  };

  const handleReveal = async () => {
    if (isRevealed) return;
    setIsRevealed(true);
    // Unlock mobile audio during direct user gesture & stop any ongoing front playback
    AudioService.unlockAudio();
    const seqToken = ++revealSequenceRef.current;
    AudioService.stop();

    if (!currentCard) return;

    const speed = settings?.audio.speechRate || 1.0;
    const revealSequence = resolveStudyRevealAudioSequence(settings?.study, {
      revealAudioSequence: session?.revealAudioSequence ?? null,
      autoPlayAudio: session?.autoPlayAudio,
      autoPlayGrammarFormOnReveal: session?.autoPlayGrammarFormOnReveal,
      autoPlayPersianMeaningOnReveal: session?.autoPlayPersianMeaningOnReveal,
      autoPlayExampleOnReveal: session?.autoPlayExampleOnReveal,
      autoPlayTransformedExampleOnReveal:
        session?.autoPlayTransformedExampleOnReveal,
    });

    const itemsToPlay: { text: string; language: SupportedTTSLanguage }[] = [];
    for (const step of revealSequence) {
      if (!step.enabled) continue;
      switch (step.type) {
        case "word": {
          const text = (
            currentCard.canonicalForm ||
            currentCard.term ||
            ""
          ).trim();
          if (text) itemsToPlay.push({ text, language: "de" });
          break;
        }
        case "partizipII": {
          const grammarAudio = extractGrammarFormAudio(currentCard);
          if (grammarAudio?.text) {
            itemsToPlay.push({
              text: grammarAudio.text,
              language: grammarAudio.language,
            });
          }
          break;
        }
        case "persianMeaning": {
          const text = (currentCard.primaryMeaning || "").trim();
          if (text) {
            itemsToPlay.push({
              text,
              language: resolveCardOutputLanguage(currentCard),
            });
          }
          break;
        }
        case "germanExample": {
          const text = (
            currentCard.exampleFull ||
            currentCard.exampleCloze ||
            ""
          ).trim();
          if (text) itemsToPlay.push({ text, language: "de" });
          break;
        }
        case "transformedExample": {
          if (isTransformedExampleApplicable(currentCard)) {
            const text = (currentCard.transformedExample || "").trim();
            if (text) itemsToPlay.push({ text, language: "de" });
          }
          break;
        }
      }
    }

    for (let i = 0; i < itemsToPlay.length; i++) {
      if (seqToken !== revealSequenceRef.current) return;
      const item = itemsToPlay[i];
      await AudioService.speak({
        text: item.text,
        language: item.language,
        speed,
      });
      if (i < itemsToPlay.length - 1) {
        if (seqToken !== revealSequenceRef.current) return;
        await new Promise((r) => setTimeout(r, 200));
      }
    }
  };

  const handleAction = async (action: StudyActionType) => {
    if (!session || !settings || processing || !currentState) return;

    // Trigger visual reward immediately for snappy emotional feedback
    const rewardLevel = settings.visualRewards ?? "full";
    if (rewardLevel !== "off") {
      setFeedbackAction({ action, id: Date.now() });
    }

    setProcessing(true);

    try {
      const updatedSession = await StudySessionService.processCardAction(
        session,
        action,
        settings.leitnerIntervals
      );

      setSession(updatedSession);
      SessionPreferencesService.saveActiveStudySession(updatedSession);

      if (updatedSession.queue.length > 0) {
        await loadCardForHead(updatedSession.queue[0], updatedSession, settings);
      } else {
        // Session complete
        AudioService.stop();
        SessionPreferencesService.clearActiveStudySession();
      }
    } catch (err) {
      console.error("Action error:", err);
    } finally {
      setProcessing(false);
    }
  };

  const handleExit = () => {
    revealSequenceRef.current += 1;
    AudioService.stop();
    SessionPreferencesService.clearActiveStudySession();
    navigate("/");
  };

  const handleToggleStar = async () => {
    if (!currentCard) return;
    const isCurrentlyStarred = isCardStarred(currentCard);
    const nextStarred = !isCurrentlyStarred;
    const updated: Flashcard = {
      ...currentCard,
      starred: nextStarred,
      stars: nextStarred ? 1 : 0,
      star: nextStarred ? 1 : 0,
      updatedAt: new Date().toISOString(),
    };
    setCurrentCard(updated);
    await flashcardRepo.save(updated);
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("leitner-data-sync"));
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F5F6FC] dark:bg-[#0D0F18] flex flex-col items-center justify-center p-8">
        <div className="w-8 h-8 rounded-full border-2 border-[#6D5DFB] border-t-transparent animate-spin"></div>
        <span className="text-slate-500 dark:text-[#98A2BE] text-sm mt-2.5 font-medium">{t.common.loading}</span>
      </div>
    );
  }

  // Session Completed Screen
  if (!session || session.queue.length === 0) {
    const totalReviewed = session ? session.totalUniqueCards : 0;
    const additionalRepetitions = session ? session.repetitionCount : 0;

    return (
      <div className={`min-h-screen bg-[#F5F6FC] dark:bg-[#0D0F18] text-[#15192C] dark:text-[#F3F4F8] antialiased flex flex-col justify-center items-center p-4 relative overflow-hidden selection:bg-primary-fixed ${isRTL ? "font-body-fa" : "font-sans"}`}>
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-x-0 top-0 h-72 -z-10 bg-[radial-gradient(ellipse_at_top,_rgba(109,93,251,0.11),_transparent_70%)] dark:bg-[radial-gradient(ellipse_at_top,_rgba(92,74,228,0.16),_transparent_70%)]"
        />
        <div className="w-full max-w-[360px] bg-white dark:bg-[#1A1F31] rounded-[22px] p-6 border border-slate-200/90 dark:border-[#2E354E] text-center space-y-5 shadow-[0_8px_24px_rgba(15,23,42,0.05)] dark:shadow-[0_14px_30px_rgba(0,0,0,0.34)]">
          <div className="w-13 h-13 rounded-2xl bg-emerald-500/12 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 flex items-center justify-center mx-auto">
            <span className="material-symbols-outlined text-[28px]">task_alt</span>
          </div>

          <div className="space-y-1.5">
            <h2 className={`text-[18px] font-extrabold text-[#15192C] dark:text-white ${isRTL ? "font-card-title-fa" : "font-sans"}`}>
              {t.studySession.sessionCompletedTitle}
            </h2>
            <p className="text-[13.5px] text-slate-600 dark:text-[#B8C0D6] font-medium">
              {t.studySession.sessionCompletedDesc.replace("{count}", formatNumber(totalReviewed))}
            </p>
            {additionalRepetitions > 0 && (
              <p className="text-[11.5px] text-slate-400 dark:text-[#8E97B2]">
                {t.studySession.sessionRepetitions.replace("{count}", formatNumber(additionalRepetitions))}
              </p>
            )}
          </div>

          <button
            type="button"
            onClick={() => navigate("/")}
            className="w-full h-11 rounded-[14px] bg-gradient-to-r from-[#6E5EFB] to-[#5E4CF2] hover:from-[#7969FC] hover:to-[#6756F6] text-white font-extrabold text-[13.5px] shadow-[0_6px_18px_rgba(94,76,242,0.4)] border border-white/15 transition active:scale-[0.98] cursor-pointer"
          >
            {t.studySession.backToHome}
          </button>
        </div>
      </div>
    );
  }

  const currentBox = (currentState?.box || 1) as LeitnerBoxNumber;

  return (
    <div className={`bg-[#F5F6FC] dark:bg-[#0D0F18] text-[#15192C] dark:text-[#F3F4F8] antialiased h-screen h-[100dvh] flex flex-col relative selection:bg-surface-container-highest overflow-hidden ${isRTL ? "font-body-fa" : "font-sans"}`}>
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-0 h-64 bg-[radial-gradient(ellipse_at_top,_rgba(109,93,251,0.11),_transparent_70%)] dark:bg-[radial-gradient(ellipse_at_top,_rgba(92,74,228,0.16),_transparent_70%)]"
      />

      {/* Top Bar: Numeric progress only (NO progress bar per specs) */}
      <header className="w-full max-w-[400px] mx-auto px-4 h-12 flex items-center justify-between z-20 shrink-0 bg-[#F5F6FC]/92 dark:bg-[#0D0F18]/92 backdrop-blur-md border-b border-slate-200/70 dark:border-[#252B40]">
        {/* Right (RTL): Dismiss / Exit Action */}
        <button
          type="button"
          onClick={handleExit}
          aria-label={t.common.close}
          className="w-9 h-9 flex items-center justify-center rounded-xl text-slate-600 dark:text-[#B0B8CE] hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/60 dark:hover:bg-white/[0.06] transition-colors duration-150 active:scale-95 cursor-pointer"
        >
          <span className="material-symbols-outlined text-[20px]">close</span>
        </button>

        {/* Center: Numeric Session Progress ONLY */}
        <div className="flex items-center justify-center">
          <div className="h-7 px-3 rounded-full bg-white dark:bg-[#1A1F31] border border-slate-200/90 dark:border-[#2E354E] shadow-2xs flex items-center">
            <span
              className="text-[11.5px] font-bold tracking-wider text-slate-600 dark:text-[#B8C0D6] tabular-nums"
              dir="ltr"
            >
              {formatNumber(session.resolvedCardIds.length)} / {formatNumber(session.totalUniqueCards)}
            </span>
          </div>
        </div>

        {/* Left: Star Action Button + Edit Action Button */}
        <div className="flex items-center gap-1">
          {currentCard && (
            <button
              type="button"
              onClick={handleToggleStar}
              aria-label={isCardStarred(currentCard) ? t.common.unstarCard : t.common.starCard}
              title={isCardStarred(currentCard) ? t.common.unstarCard : t.common.starCard}
              className="w-9 h-9 flex items-center justify-center rounded-xl text-amber-500 hover:bg-slate-200/60 dark:hover:bg-white/[0.06] transition-colors duration-150 active:scale-95 cursor-pointer"
            >
              <span
                className={`material-symbols-outlined text-[20px] ${
                  isCardStarred(currentCard)
                    ? "text-amber-400 font-bold"
                    : "text-slate-400/70 dark:text-[#7E87A3] hover:text-amber-400"
                }`}
                style={isCardStarred(currentCard) ? { fontVariationSettings: "'FILL' 1" } : undefined}
              >
                star
              </span>
            </button>
          )}

          {currentCard ? (
            <button
              type="button"
              onClick={() => setIsEditModalOpen(true)}
              aria-label={t.common.edit}
              title={t.common.edit}
              className="w-9 h-9 flex items-center justify-center rounded-xl text-slate-600 dark:text-[#B0B8CE] hover:text-[#5B4AF4] dark:hover:text-[#A394FF] hover:bg-slate-200/60 dark:hover:bg-white/[0.06] transition-colors duration-150 active:scale-95 cursor-pointer"
            >
              <span className="material-symbols-outlined text-[20px]">edit_note</span>
            </button>
          ) : (
            <div aria-hidden="true" className="w-9 h-9 invisible"></div>
          )}
        </div>
      </header>

      {/* Flashcard Canvas Container: Independent scrolling, full clearance for fixed bottom navigation */}
      <main className="relative z-10 w-full max-w-[400px] mx-auto px-4 flex-1 overflow-y-auto overscroll-y-contain py-3 pb-[calc(7rem+env(safe-area-inset-bottom))] flex flex-col">
        <div className="my-auto w-full py-1">
          {currentCard && template && (
            <FlashcardRenderer
              key={`${currentCard.id}_${session.repetitionCount}_${session.queue.length}_${session.resolvedCardIds.length}`}
              card={currentCard}
              template={template}
              displayMode="study"
              frontMode={session.frontMode}
              isRevealed={isRevealed}
              onReveal={handleReveal}
              onEdit={() => setIsEditModalOpen(true)}
              onToggleStar={handleToggleStar}
              onCardUpdate={(updated) => setCurrentCard(updated)}
            />
          )}
        </div>
      </main>

      {/* Persistent Bottom Action Bar (Fixed at bottom of screen) */}
      {!isRevealed ? (
        <footer className="fixed bottom-0 inset-x-0 z-30 w-full bg-[#F5F6FC]/94 dark:bg-[#0D0F18]/94 backdrop-blur-md border-t border-slate-200/80 dark:border-[#252B40] pt-2.5 pb-[max(0.875rem,env(safe-area-inset-bottom))]">
          <div className="w-full max-w-[400px] mx-auto px-4">
            <button
              type="button"
              onClick={handleReveal}
              className="w-full h-12 rounded-[14px] bg-gradient-to-r from-[#6E5EFB] to-[#5E4CF2] hover:from-[#7969FC] hover:to-[#6756F6] text-white font-extrabold text-[14px] shadow-[0_6px_18px_rgba(94,76,242,0.42)] border border-white/15 active:scale-[0.98] transition cursor-pointer flex items-center justify-center gap-2"
            >
              <span>{t.studySession.revealAnswerButton}</span>
              <span className="material-symbols-outlined text-[18px]">visibility</span>
            </button>
          </div>
        </footer>
      ) : (
        settings && (
          <StudyActionButtons
            currentBox={currentBox}
            intervals={settings.leitnerIntervals}
            onAction={handleAction}
            disabled={processing}
          />
        )
      )}

      {/* In-Session Flashcard Edit Modal */}
      {isEditModalOpen && currentCard && (
        <FlashcardEditModal
          card={currentCard}
          template={template}
          isOpen={isEditModalOpen}
          onClose={() => setIsEditModalOpen(false)}
          onSave={(updatedCard) => {
            setCurrentCard(updatedCard);
            setIsEditModalOpen(false);
          }}
        />
      )}

      {/* Visual Reward / Emotional Feedback Overlay */}
      <StudyVisualFeedback
        trigger={feedbackAction}
        level={settings?.visualRewards ?? "full"}
      />
    </div>
  );
};
