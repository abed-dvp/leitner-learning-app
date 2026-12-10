import React, { useEffect, useState } from "react";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { HomePage } from "./pages/HomePage";
import { AddCardPage } from "./pages/AddCardPage";
import { CardsLibraryPage } from "./pages/CardsLibraryPage";
import { CardDetailPage } from "./pages/CardDetailPage";
import { StudySetupPage } from "./pages/StudySetupPage";
import { StudySessionPage } from "./pages/StudySessionPage";
import { QuickReviewSetupPage } from "./pages/QuickReviewSetupPage";
import { QuickReviewPlayerPage } from "./pages/QuickReviewPlayerPage";
import { SettingsLayout } from "./pages/settings/SettingsContext";
import { SettingsHubPage } from "./pages/settings/SettingsHubPage";
import { SettingsGeneralPage } from "./pages/settings/SettingsGeneralPage";
import { SettingsStudyPage } from "./pages/settings/SettingsStudyPage";
import { SettingsFlashcardPage } from "./pages/settings/SettingsFlashcardPage";
import { SettingsAudioPage } from "./pages/settings/SettingsAudioPage";
import { SettingsAdvancedPage } from "./pages/settings/SettingsAdvancedPage";
import { AudioDiagnosticsPage } from "./pages/AudioDiagnosticsPage";
import { SituationsPage } from "./pages/SituationsPage";
import { BottomNavigation } from "./components/common/BottomNavigation";
import { PWAUpdatePrompt } from "./components/common/PWAUpdatePrompt";
import { ErrorBoundary } from "./components/common/ErrorBoundary";
import { cleanupLegacyDemoSeeds } from "./db/seedData";
import { templateRepo, settingsRepo } from "./repositories";
import { ThemeProvider } from "./context/ThemeContext";
import { AuthProvider } from "./context/AuthContext";
import { LanguageProvider, useLanguage } from "./context/LanguageContext";

const AppContent: React.FC = () => {
  const { direction, isRTL } = useLanguage();

  return (
    <div
      className={`min-h-screen bg-background text-on-surface antialiased flex flex-col relative ${
        isRTL ? "font-body-fa" : "font-sans"
      }`}
      dir={direction}
    >
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/cards" element={<CardsLibraryPage />} />
        <Route path="/cards/:cardId" element={<CardDetailPage />} />
        <Route path="/add" element={<AddCardPage />} />
        <Route path="/study/setup" element={<StudySetupPage />} />
        <Route path="/study/session" element={<StudySessionPage />} />
        <Route path="/quick-review/setup" element={<QuickReviewSetupPage />} />
        <Route path="/quick-review/session" element={<QuickReviewPlayerPage />} />
        <Route path="/settings" element={<SettingsLayout />}>
          <Route index element={<SettingsHubPage />} />
          <Route path="general" element={<SettingsGeneralPage />} />
          <Route path="study" element={<SettingsStudyPage />} />
          <Route path="flashcard" element={<SettingsFlashcardPage />} />
          <Route path="audio" element={<SettingsAudioPage />} />
          <Route path="advanced" element={<SettingsAdvancedPage />} />
        </Route>
        <Route path="/audio-diagnostics" element={<AudioDiagnosticsPage />} />
        <Route path="/situations" element={<SituationsPage />} />
        <Route path="/situations/:situationId" element={<SituationsPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      <PWAUpdatePrompt />
      <BottomNavigation />
    </div>
  );
};

export default function App() {
  useEffect(() => {
    // Run initializations and cleanups in background without blocking initial paint
    Promise.allSettled([
      templateRepo.getDefault(),
      settingsRepo.get(),
      cleanupLegacyDemoSeeds(),
    ]).catch((err) => {
      console.warn("[App] Background initialization note:", err);
    });
  }, []);


  return (
    <ErrorBoundary>
      <AuthProvider>
        <ThemeProvider>
          <LanguageProvider>
            <BrowserRouter>
              <AppContent />
            </BrowserRouter>
          </LanguageProvider>
        </ThemeProvider>
      </AuthProvider>
    </ErrorBoundary>
  );
}
