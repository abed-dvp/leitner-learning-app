import React, { useState, useEffect } from "react";
import { flashcardRepo } from "../../repositories";
import type { Flashcard } from "../../types";
import {
  auditFlashcardLibrary,
  formatAuditReportMarkdown,
  type LibraryAuditReport,
  type CardAuditResult,
} from "../../utils/grammarAuditEngine";
import { useLanguage } from "../../context/LanguageContext";

interface GrammarAuditModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const GrammarAuditModal: React.FC<GrammarAuditModalProps> = ({ isOpen, onClose }) => {
  if (!isOpen) return null;

  const { t, isRTL, language } = useLanguage();
  const [loading, setLoading] = useState(false);
  const [report, setReport] = useState<LibraryAuditReport | null>(null);
  const [activeTab, setActiveTab] = useState<"all" | "incorrect" | "needsReview" | "verified">("all");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    runAudit();
  }, []);

  const runAudit = async () => {
    setLoading(true);
    try {
      const cards = await flashcardRepo.getAll();
      const auditResult = auditFlashcardLibrary(cards);
      setReport(auditResult);

      // Expose to window for quick console access
      if (typeof window !== "undefined") {
        (window as any).__LAST_GRAMMAR_AUDIT_REPORT__ = auditResult;
      }
    } catch (err) {
      console.error("Failed to run grammar audit:", err);
    } finally {
      setLoading(false);
    }
  };

  const handleCopyMarkdown = () => {
    if (!report) return;
    const md = formatAuditReportMarkdown(report);
    navigator.clipboard.writeText(md);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  const handleDownloadJson = () => {
    if (!report) return;
    const blob = new Blob([JSON.stringify(report, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `grammar-audit-report-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
      dir={isRTL ? "rtl" : "ltr"}
    >
      <div className="relative w-full max-w-4xl max-h-[90vh] bg-slate-900 border border-slate-700/80 rounded-2xl shadow-2xl flex flex-col overflow-hidden text-slate-100">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800 bg-slate-950/60">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center text-indigo-400">
              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z"
                />
              </svg>
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-100">
                {isRTL ? "بررسی جامع صحت گرامر فلش‌کارت‌ها" : "German Grammar Accuracy Audit"}
              </h2>
              <p className="text-xs text-slate-400">
                {isRTL
                  ? "ارزیابی مستقل افعال و اسامی بر اساس مراجع معتبر مورفولوژی آلمانی"
                  : "Independent morphological validation against standard Duden reference"}
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-slate-200 hover:bg-slate-800 rounded-lg transition-colors"
            title={t.common.close}
          >
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* Read-Only Banner */}
        <div className="bg-amber-500/10 border-b border-amber-500/20 px-6 py-2.5 flex items-center gap-3 text-xs text-amber-200/90">
          <svg className="w-4 h-4 shrink-0 text-amber-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
            />
          </svg>
          <span>
            {isRTL
              ? "این عملیات کاملاً غیرتخریبی و فقط-خواندنی (Read-Only) است. هیچ کارتی در پایگاه‌داده بدون تأیید شما اصلاح نخواهد شد."
              : "Strictly non-destructive and read-only. No cards in the database are modified without explicit confirmation."}
          </span>
        </div>

        {/* Body content */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {loading ? (
            <div className="flex flex-col items-center justify-center py-16 space-y-3">
              <div className="w-8 h-8 border-3 border-indigo-500 border-t-transparent rounded-full animate-spin" />
              <p className="text-sm text-slate-400">
                {isRTL ? "در حال بازخوانی و تحلیل دقیق کارت‌ها..." : "Auditing cards against morphological database..."}
              </p>
            </div>
          ) : !report ? (
            <div className="text-center py-12 text-slate-400">
              {isRTL ? "اطلاعاتی یافت نشد." : "No audit data available."}
            </div>
          ) : (
            <>
              {/* Metric Overview Cards */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-4 rounded-xl bg-slate-800/60 border border-slate-700/50">
                  <span className="text-xs font-medium text-slate-400">
                    {isRTL ? "کل کارت‌ها" : "Total Cards"}
                  </span>
                  <div className="mt-1 text-2xl font-bold text-slate-100">{report.totalCards}</div>
                  <div className="mt-1 text-[11px] text-slate-400">
                    {report.verbs.total} {isRTL ? "فعل" : "verbs"} • {report.nouns.total} {isRTL ? "اسم" : "nouns"}
                  </div>
                </div>

                <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/20">
                  <span className="text-xs font-medium text-emerald-400">
                    {isRTL ? "تأیید شده (VERIFIED)" : "VERIFIED"}
                  </span>
                  <div className="mt-1 text-2xl font-bold text-emerald-300">
                    {report.statusCounts.VERIFIED}
                  </div>
                  <div className="mt-1 text-[11px] text-emerald-400/80">
                    {isRTL ? "منطبق با مرجع معتبر" : "100% morphology match"}
                  </div>
                </div>

                <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/20">
                  <span className="text-xs font-medium text-rose-400">
                    {isRTL ? "دارای خطا (INCORRECT)" : "INCORRECT"}
                  </span>
                  <div className="mt-1 text-2xl font-bold text-rose-300">
                    {report.statusCounts.INCORRECT}
                  </div>
                  <div className="mt-1 text-[11px] text-rose-400/80">
                    {isRTL ? "نیازمند اصلاح بعد از تایید" : "Requires confirmed correction"}
                  </div>
                </div>

                <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/20">
                  <span className="text-xs font-medium text-amber-400">
                    {isRTL ? "نیازمند بررسی (NEEDS REVIEW)" : "NEEDS REVIEW"}
                  </span>
                  <div className="mt-1 text-2xl font-bold text-amber-300">
                    {report.statusCounts["NEEDS REVIEW"]}
                  </div>
                  <div className="mt-1 text-[11px] text-amber-400/80">
                    {isRTL ? "حالت‌های چندگانه مجاز" : "Contextual / legitimate variants"}
                  </div>
                </div>
              </div>

              {/* Tabs */}
              <div className="flex border-b border-slate-800 gap-2">
                <button
                  onClick={() => setActiveTab("all")}
                  className={`px-4 py-2 text-xs font-medium rounded-t-lg transition-colors ${
                    activeTab === "all"
                      ? "bg-slate-800 text-slate-100 border-b-2 border-indigo-500"
                      : "text-slate-400 hover:text-slate-200"
                  }`}
                >
                  {isRTL ? "همه کارت‌ها" : "All"} ({report.totalCards})
                </button>
                <button
                  onClick={() => setActiveTab("incorrect")}
                  className={`px-4 py-2 text-xs font-medium rounded-t-lg transition-colors flex items-center gap-1.5 ${
                    activeTab === "incorrect"
                      ? "bg-slate-800 text-rose-300 border-b-2 border-rose-500"
                      : "text-slate-400 hover:text-slate-200"
                  }`}
                >
                  <span>{isRTL ? "کارت‌های دارای خطا" : "Incorrect"}</span>
                  <span className="px-1.5 py-0.5 rounded-full text-[10px] bg-rose-500/20 text-rose-300">
                    {report.statusCounts.INCORRECT}
                  </span>
                </button>
                <button
                  onClick={() => setActiveTab("needsReview")}
                  className={`px-4 py-2 text-xs font-medium rounded-t-lg transition-colors flex items-center gap-1.5 ${
                    activeTab === "needsReview"
                      ? "bg-slate-800 text-amber-300 border-b-2 border-amber-500"
                      : "text-slate-400 hover:text-slate-200"
                  }`}
                >
                  <span>{isRTL ? "نیازمند بررسی" : "Needs Review"}</span>
                  <span className="px-1.5 py-0.5 rounded-full text-[10px] bg-amber-500/20 text-amber-300">
                    {report.statusCounts["NEEDS REVIEW"]}
                  </span>
                </button>
                <button
                  onClick={() => setActiveTab("verified")}
                  className={`px-4 py-2 text-xs font-medium rounded-t-lg transition-colors flex items-center gap-1.5 ${
                    activeTab === "verified"
                      ? "bg-slate-800 text-emerald-300 border-b-2 border-emerald-500"
                      : "text-slate-400 hover:text-slate-200"
                  }`}
                >
                  <span>{isRTL ? "تأیید شده" : "Verified"}</span>
                  <span className="px-1.5 py-0.5 rounded-full text-[10px] bg-emerald-500/20 text-emerald-300">
                    {report.statusCounts.VERIFIED}
                  </span>
                </button>
              </div>

              {/* Items List */}
              <div className="space-y-4">
                {activeTab === "incorrect" && report.incorrectCards.length === 0 && (
                  <div className="p-8 text-center bg-slate-800/40 rounded-xl border border-slate-800 text-slate-400 text-sm">
                    {isRTL ? "هیچ خطای گرامری یافت نشد!" : "No incorrect cards found!"}
                  </div>
                )}

                {activeTab === "needsReview" && report.needsReviewCards.length === 0 && (
                  <div className="p-8 text-center bg-slate-800/40 rounded-xl border border-slate-800 text-slate-400 text-sm">
                    {isRTL ? "موردی نیازمند بررسی وجود ندارد." : "No cards require review."}
                  </div>
                )}

                {/* Display Cards */}
                {(activeTab === "all" || activeTab === "incorrect") &&
                  report.incorrectCards.map((card) => (
                    <CardAuditRow key={card.cardId} card={card} isRTL={isRTL} />
                  ))}

                {(activeTab === "all" || activeTab === "needsReview") &&
                  report.needsReviewCards.map((card) => (
                    <CardAuditRow key={card.cardId} card={card} isRTL={isRTL} />
                  ))}

                {(activeTab === "all" || activeTab === "verified") &&
                  report.verifiedCards.map((card) => (
                    <CardAuditRow key={card.cardId} card={card} isRTL={isRTL} />
                  ))}
              </div>
            </>
          )}
        </div>

        {/* Footer Actions */}
        <div className="flex items-center justify-between px-6 py-4 border-t border-slate-800 bg-slate-950/80">
          <div className="flex items-center gap-2">
            <button
              onClick={handleCopyMarkdown}
              disabled={!report || loading}
              className="px-3 py-1.5 text-xs font-medium rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition-colors flex items-center gap-1.5"
            >
              {copied ? (
                <>
                  <svg className="w-4 h-4 text-emerald-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                  </svg>
                  <span>{isRTL ? "کپی شد!" : "Copied!"}</span>
                </>
              ) : (
                <>
                  <svg className="w-4 h-4 text-slate-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M8 5H6a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2v-1M8 5a2 2 0 002 2h2a2 2 0 002-2M8 5a2 2 0 012-2h2a2 2 0 012 2m0 0h2a2 2 0 012 2v3m2 4H10m0 0l3-3m-3 3l3 3"
                    />
                  </svg>
                  <span>{isRTL ? "کپی گزارش کامل (Markdown)" : "Copy Markdown"}</span>
                </>
              )}
            </button>

            <button
              onClick={handleDownloadJson}
              disabled={!report || loading}
              className="px-3 py-1.5 text-xs font-medium rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition-colors flex items-center gap-1.5"
            >
              <svg className="w-4 h-4 text-slate-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4"
                />
              </svg>
              <span>{isRTL ? "دانلود JSON" : "Download JSON"}</span>
            </button>

            <button
              onClick={runAudit}
              disabled={loading}
              className="px-3 py-1.5 text-xs font-medium rounded-lg bg-indigo-600/20 hover:bg-indigo-600/30 text-indigo-300 border border-indigo-500/30 transition-colors flex items-center gap-1.5"
            >
              <svg className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
              </svg>
              <span>{isRTL ? "بررسی مجدد" : "Re-run Audit"}</span>
            </button>
          </div>

          <button
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 transition-colors"
          >
            {isRTL ? "بستن" : "Close"}
          </button>
        </div>
      </div>
    </div>
  );
};

const CardAuditRow: React.FC<{ card: CardAuditResult; isRTL: boolean }> = ({ card, isRTL }) => {
  const isIncorrect = card.status === "INCORRECT";
  const isNeedsReview = card.status === "NEEDS REVIEW";
  const isVerified = card.status === "VERIFIED";

  return (
    <div
      className={`p-4 rounded-xl border transition-colors ${
        isIncorrect
          ? "bg-rose-950/20 border-rose-800/40"
          : isNeedsReview
          ? "bg-amber-950/20 border-amber-800/40"
          : "bg-slate-800/40 border-slate-700/40"
      }`}
    >
      <div className="flex items-center justify-between flex-wrap gap-2 mb-2">
        <div className="flex items-center gap-2">
          <span className="font-bold text-slate-100 text-base">{card.term}</span>
          {card.canonicalForm && card.canonicalForm !== card.term && (
            <span className="text-xs text-slate-400">({card.canonicalForm})</span>
          )}
          <span className="px-2 py-0.5 rounded text-[11px] bg-slate-700/60 text-slate-300">
            {card.partOfSpeech}
          </span>
          <span className="text-xs text-slate-500 font-mono">ID: {card.cardId}</span>
        </div>

        <div className="flex items-center gap-2">
          {isIncorrect && (
            <span className="px-2.5 py-0.5 rounded-full text-xs font-medium bg-rose-500/20 text-rose-300 border border-rose-500/30">
              INCORRECT
            </span>
          )}
          {isNeedsReview && (
            <span className="px-2.5 py-0.5 rounded-full text-xs font-medium bg-amber-500/20 text-amber-300 border border-amber-500/30">
              NEEDS REVIEW
            </span>
          )}
          {isVerified && (
            <span className="px-2.5 py-0.5 rounded-full text-xs font-medium bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
              VERIFIED
            </span>
          )}
        </div>
      </div>

      {/* Errors detail */}
      {card.errors.length > 0 && (
        <div className="mt-3 space-y-2.5 pt-2 border-t border-rose-800/30">
          {card.errors.map((err, i) => (
            <div key={i} className="text-xs space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-mono text-rose-300 font-semibold">{err.field}:</span>
                <span className="text-slate-400">{isRTL ? "مقدار فعلی:" : "Current:"}</span>
                <span className="px-1.5 py-0.5 rounded bg-rose-900/40 text-rose-200 line-through font-mono">
                  {JSON.stringify(err.currentValue)}
                </span>
                <span className="text-slate-400">{isRTL ? "مقدار صحیح:" : "Correct:"}</span>
                <span className="px-1.5 py-0.5 rounded bg-emerald-900/40 text-emerald-300 font-mono font-semibold">
                  {JSON.stringify(err.correctValue)}
                </span>
              </div>
              <p className="text-slate-300 text-xs leading-relaxed">{err.reason}</p>
              <div className="text-[11px] text-slate-500">
                {isRTL ? "مرجع:" : "Reference:"} {err.reference}
              </div>
            </div>
          ))}

          {card.proposedUpdate && (
            <div className="mt-2 p-2.5 rounded-lg bg-slate-900/70 border border-slate-700/60 text-xs space-y-1">
              <span className="font-semibold text-indigo-300">
                {isRTL ? "اصلاح پیشنهادی (پیش‌نمایش غیرتخریبی):" : "Proposed Update (Non-destructive preview):"}
              </span>
              <pre className="text-[11px] text-slate-300 font-mono overflow-x-auto p-1.5 bg-slate-950 rounded">
                {JSON.stringify(card.proposedUpdate, null, 2)}
              </pre>
            </div>
          )}
        </div>
      )}

      {/* Ambiguities detail */}
      {card.ambiguities.length > 0 && (
        <div className="mt-3 space-y-2 pt-2 border-t border-amber-800/30">
          {card.ambiguities.map((amb, i) => (
            <div key={i} className="text-xs space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-mono text-amber-300 font-semibold">{amb.field}:</span>
                <span className="text-slate-400">{isRTL ? "مقدار فعلی:" : "Current:"}</span>
                <span className="font-mono text-amber-200">{JSON.stringify(amb.currentValue)}</span>
                <span className="text-slate-400">{isRTL ? "حالت‌های مجاز:" : "Valid variants:"}</span>
                <span className="font-mono text-emerald-300">{amb.legitimateVariants.join(", ")}</span>
              </div>
              <p className="text-slate-300 text-xs leading-relaxed">{amb.reason}</p>
              <div className="text-[11px] text-slate-500">
                {isRTL ? "مرجع:" : "Reference:"} {amb.reference}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Verified notes */}
      {isVerified && card.verifiedDetails && card.verifiedDetails.length > 0 && (
        <div className="mt-2 pt-1 text-xs text-slate-400 flex items-center gap-2 flex-wrap">
          <svg className="w-3.5 h-3.5 text-emerald-400 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
          </svg>
          <span>{card.verifiedDetails.join(" • ")}</span>
        </div>
      )}
    </div>
  );
};
