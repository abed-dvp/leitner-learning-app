import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './index.css';
import { flashcardRepo } from './repositories';
import { auditFlashcardLibrary, formatAuditReportMarkdown } from './utils/grammarAuditEngine';
import { AudioService } from './services/AudioService';

if (typeof window !== 'undefined') {
  // Mobile / PWA Audio Priming: Unlocks Web Audio API on very first user interaction
  const primeAudioOnFirstGesture = () => {
    AudioService.unlockAudio();
  };
  window.addEventListener('touchstart', primeAudioOnFirstGesture, { capture: true, passive: true });
  window.addEventListener('touchend', primeAudioOnFirstGesture, { capture: true, passive: true });
  window.addEventListener('click', primeAudioOnFirstGesture, { capture: true, passive: true });
  window.addEventListener('keydown', primeAudioOnFirstGesture, { capture: true, passive: true });

  (window as any).runGrammarAudit = async () => {
    const cards = await flashcardRepo.getAll();
    const report = auditFlashcardLibrary(cards);
    console.log(`%c[Grammar Audit Report] Total: ${report.totalCards} | Verified: ${report.statusCounts.VERIFIED} | Incorrect: ${report.statusCounts.INCORRECT} | Needs Review: ${report.statusCounts['NEEDS REVIEW']}`, 'color: #6366f1; font-weight: bold;');
    console.log(formatAuditReportMarkdown(report));
    console.table(report.statusCounts);
    return report;
  };
  (window as any).getGrammarAuditReport = (window as any).runGrammarAudit;
}

const rootEl = document.getElementById('root');
if (rootEl) {
  createRoot(rootEl).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>
  );
}

