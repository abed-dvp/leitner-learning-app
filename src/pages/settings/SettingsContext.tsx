import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Outlet } from "react-router-dom";
import {
  flashcardRepo,
  leitnerRepo,
  settingsRepo,
  templateRepo,
} from "../../repositories";
import { useAuth } from "../../context/AuthContext";
import { useLanguage } from "../../context/LanguageContext";
import {
  getSessionLanguageOverride,
  setSessionOutputLanguageOverride,
} from "../../utils/urlLanguage";
import { AudioService } from "../../services/AudioService";
import { AudioCache } from "../../services/tts/AudioCache";
import { GrammarAuditModal } from "../../components/grammar/GrammarAuditModal";
import { PersianAudioDiagnosticModal } from "../../components/settings/PersianAudioDiagnosticModal";
import type {
  AppSettings,
  CardTemplate,
  FlashcardOutputLanguage,
  LeitnerIntervals,
} from "../../types";

interface SettingsDraftContextValue {
  settings: AppSettings;
  setSettings: React.Dispatch<React.SetStateAction<AppSettings | null>>;
  template: CardTemplate | null;
  setTemplate: React.Dispatch<React.SetStateAction<CardTemplate | null>>;
  loading: boolean;
  saving: boolean;
  savedSuccess: boolean;
  hasUnsavedChanges: boolean;
  cachedClipsCount: number;
  testingVoice: false | "de" | "fa";
  authActionLoading: boolean;
  authError: string | null;
  loadSettings: () => Promise<void>;
  handleSave: () => Promise<void>;
  handleGoogleSignIn: () => Promise<void>;
  handleSignOut: () => Promise<void>;
  handleTestVoice: (lang?: "de" | "fa") => Promise<void>;
  handleClearAudioCache: () => Promise<void>;
  applyIntervalPreset: (preset: "classic" | "spaced") => void;
  handleExportData: () => Promise<void>;
  handleImportData: (e: React.ChangeEvent<HTMLInputElement>) => void;
  openAuditModal: () => void;
  openAudioDiagnosticModal: () => void;
  syncSavedAppearanceSnapshot: (appearance: AppSettings["appearance"]) => void;
  syncSavedLanguageSnapshot: (appLanguage: AppSettings["languages"]["appLanguage"]) => void;
  updateFlashcardOutputLanguage: (outputLang: FlashcardOutputLanguage) => Promise<void>;
}

const SettingsDraftContext = createContext<SettingsDraftContextValue | null>(
  null
);

export const useSettingsDraft = (): SettingsDraftContextValue => {
  const ctx = useContext(SettingsDraftContext);
  if (!ctx) {
    throw new Error("useSettingsDraft must be used inside SettingsLayout");
  }
  return ctx;
};

function serializeDraft(
  settings: AppSettings | null,
  template: CardTemplate | null
): string {
  if (!settings) return "";
  return JSON.stringify({
    settings,
    template: template
      ? {
          frontConfig: template.frontConfig,
          backSections: template.backSections,
          generationInstructions: template.generationInstructions || "",
        }
      : null,
  });
}

export const SettingsLayout: React.FC = () => {
  const { t, isRTL } = useLanguage();
  const { user, signInWithGoogle, signOut } = useAuth();

  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [template, setTemplate] = useState<CardTemplate | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedSuccess, setSavedSuccess] = useState(false);
  const [savedSnapshot, setSavedSnapshot] = useState<string>("");

  const [cachedClipsCount, setCachedClipsCount] = useState(0);
  const [testingVoice, setTestingVoice] = useState<false | "de" | "fa">(false);
  const [isAuditModalOpen, setIsAuditModalOpen] = useState(false);
  const [isAudioDiagnosticOpen, setIsAudioDiagnosticOpen] = useState(false);

  const [authActionLoading, setAuthActionLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const initialInstructionsRef = useRef<string>("");
  const savedSuccessTimerRef = useRef<number | null>(null);
  const hasUnsavedRef = useRef<boolean>(false);

  const currentSnapshot = useMemo(
    () => serializeDraft(settings, template),
    [settings, template]
  );

  const hasUnsavedChanges = useMemo(
    () =>
      Boolean(settings) &&
      Boolean(savedSnapshot) &&
      currentSnapshot !== savedSnapshot,
    [settings, savedSnapshot, currentSnapshot]
  );

  useEffect(() => {
    hasUnsavedRef.current = hasUnsavedChanges;
  }, [hasUnsavedChanges]);

  const loadSettings = useCallback(async () => {
    setLoading(true);
    try {
      const [appSettings, defaultTpl, count] = await Promise.all([
        settingsRepo.get(),
        templateRepo.getDefault(),
        AudioCache.count(),
      ]);
      setSettings(appSettings);
      setTemplate(defaultTpl);
      initialInstructionsRef.current = defaultTpl.generationInstructions || "";
      setSavedSnapshot(serializeDraft(appSettings, defaultTpl));
      setCachedClipsCount(count);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSettings();
  }, [user?.uid, loadSettings]);

  useEffect(() => {
    const handleSync = () => {
      // Avoid overwriting active unsaved draft edits during background sync
      if (!hasUnsavedRef.current) {
        loadSettings();
      }
    };
    window.addEventListener("leitner-data-sync", handleSync);
    window.addEventListener("leitner-language-changed", handleSync);
    window.addEventListener("leitner-settings-updated", handleSync);
    return () => {
      window.removeEventListener("leitner-data-sync", handleSync);
      window.removeEventListener("leitner-language-changed", handleSync);
      window.removeEventListener("leitner-settings-updated", handleSync);
    };
  }, [loadSettings]);

  useEffect(() => {
    return () => {
      if (savedSuccessTimerRef.current) {
        window.clearTimeout(savedSuccessTimerRef.current);
      }
    };
  }, []);

  const handleGoogleSignIn = useCallback(async () => {
    setAuthActionLoading(true);
    setAuthError(null);
    try {
      await signInWithGoogle();
      await loadSettings();
    } catch (err: unknown) {
      console.error("Sign-in failed:", err);
      const error = err as { code?: string };
      if (error?.code !== "auth/popup-closed-by-user") {
        setAuthError(t.common.error);
      }
    } finally {
      setAuthActionLoading(false);
    }
  }, [signInWithGoogle, loadSettings, t.common.error]);

  const handleSignOut = useCallback(async () => {
    if (!confirm(t.settings.confirmSignOut)) return;
    setAuthActionLoading(true);
    try {
      await signOut();
      await loadSettings();
    } catch (err) {
      console.error("Sign-out failed:", err);
    } finally {
      setAuthActionLoading(false);
    }
  }, [signOut, loadSettings, t.settings.confirmSignOut]);

  const handleSave = useCallback(async () => {
    if (!settings || saving) return;
    setSaving(true);
    try {
      await settingsRepo.save(settings);
      window.dispatchEvent(
        new CustomEvent("leitner-settings-updated", { detail: settings })
      );
      AudioService.configurePreferences(
        settings.audio.speechRate || 1.0,
        (settings.audio.speechRate || 1.0) < 0.95
      );

      let nextTemplate = template;
      if (template) {
        const instructionsChanged =
          (template.generationInstructions || "").trim() !==
          initialInstructionsRef.current.trim();
        const updatedTemplate: CardTemplate = {
          ...template,
          version: instructionsChanged
            ? (template.version || 1) + 1
            : template.version || 1,
          updatedAt: new Date().toISOString(),
        };
        await templateRepo.save(updatedTemplate);
        setTemplate(updatedTemplate);
        nextTemplate = updatedTemplate;
        initialInstructionsRef.current =
          updatedTemplate.generationInstructions || "";
      }

      setSavedSnapshot(serializeDraft(settings, nextTemplate));
      setSavedSuccess(true);
      if (savedSuccessTimerRef.current) {
        window.clearTimeout(savedSuccessTimerRef.current);
      }
      savedSuccessTimerRef.current = window.setTimeout(
        () => setSavedSuccess(false),
        3000
      );
    } catch (err) {
      console.error(err);
      alert(t.common.error);
    } finally {
      setSaving(false);
    }
  }, [settings, template, saving, t.common.error]);

  const handleTestVoice = useCallback(
    async (lang: "de" | "fa" = "de") => {
      if (!settings || testingVoice) return;
      setTestingVoice(lang);
      try {
        await AudioService.speak({
          text:
            lang === "fa"
              ? "درود! به لایتور خوش آمدید."
              : "Guten Tag! Willkommen bei Leitor.",
          language: lang,
          speed: settings.audio.speechRate || 1.0,
        });
        const count = await AudioCache.count();
        setCachedClipsCount(count);
      } catch (err) {
        console.error("Test voice error:", err);
      } finally {
        setTestingVoice(false);
      }
    },
    [settings, testingVoice]
  );

  const handleClearAudioCache = useCallback(async () => {
    if (!confirm(t.settings.confirmClearAudioCache)) return;
    await AudioCache.clear();
    setCachedClipsCount(0);
  }, [t.settings.confirmClearAudioCache]);

  const applyIntervalPreset = useCallback(
    (preset: "classic" | "spaced") => {
      if (!settings) return;
      const newIntervals: LeitnerIntervals =
        preset === "classic"
          ? { 1: 1, 2: 2, 3: 4, 4: 8, 5: 16 }
          : { 1: 1, 2: 3, 3: 7, 4: 14, 5: 30 };
      setSettings({ ...settings, leitnerIntervals: newIntervals });
    },
    [settings]
  );

  const handleExportData = useCallback(async () => {
    try {
      const [cards, leitnerStates, currentSettings] = await Promise.all([
        flashcardRepo.getAll(),
        leitnerRepo.getAll(),
        settingsRepo.get(),
      ]);

      const exportObj = {
        version: "1.0",
        exportedAt: new Date().toISOString(),
        cards,
        leitnerStates,
        settings: currentSettings,
      };

      const blob = new Blob([JSON.stringify(exportObj, null, 2)], {
        type: "application/json",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `leitner-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      console.error(err);
      alert(t.common.error);
    }
  }, [t.common.error]);

  const handleImportData = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;

      const reader = new FileReader();
      reader.onload = async (evt) => {
        try {
          const content = evt.target?.result as string;
          const parsed = JSON.parse(content);
          if (parsed.cards && Array.isArray(parsed.cards)) {
            if (
              confirm(
                t.settings.confirmRestore.replace(
                  "{count}",
                  String(parsed.cards.length)
                )
              )
            ) {
              for (const card of parsed.cards) {
                await flashcardRepo.save(card);
              }
              if (
                parsed.leitnerStates &&
                Array.isArray(parsed.leitnerStates)
              ) {
                for (const state of parsed.leitnerStates) {
                  await leitnerRepo.save(state);
                }
              }
              alert(t.settings.restoreSuccess);
              loadSettings();
            }
          }
        } catch (err) {
          console.error(err);
          alert(t.settings.restoreInvalid);
        }
      };
      reader.readAsText(file);
    },
    [
      loadSettings,
      t.settings.confirmRestore,
      t.settings.restoreInvalid,
      t.settings.restoreSuccess,
    ]
  );

  // Keep draft snapshot aligned when General appearance/language auto-persists
  const syncSavedAppearanceSnapshot = useCallback(
    (appearance: AppSettings["appearance"]) => {
      setSettings((prev) => {
        if (!prev) return prev;
        const updated = { ...prev, appearance };
        setSavedSnapshot((prevSnap) => {
          if (!prevSnap) return prevSnap;
          try {
            const parsed = JSON.parse(prevSnap);
            parsed.settings.appearance = appearance;
            return JSON.stringify(parsed);
          } catch {
            return prevSnap;
          }
        });
        return updated;
      });
    },
    []
  );

  const syncSavedLanguageSnapshot = useCallback(
    (appLanguage: AppSettings["languages"]["appLanguage"]) => {
      setSettings((prev) => {
        if (!prev) return prev;
        const updated = {
          ...prev,
          languages: { ...prev.languages, appLanguage },
        };
        setSavedSnapshot((prevSnap) => {
          if (!prevSnap) return prevSnap;
          try {
            const parsed = JSON.parse(prevSnap);
            parsed.settings.languages = {
              ...parsed.settings.languages,
              appLanguage,
            };
            return JSON.stringify(parsed);
          } catch {
            return prevSnap;
          }
        });
        return updated;
      });
    },
    []
  );

  const updateFlashcardOutputLanguage = useCallback(
    async (outputLang: FlashcardOutputLanguage) => {
      if (!settings) return;
      if (getSessionLanguageOverride()) {
        setSessionOutputLanguageOverride(outputLang);
      }
      const updated: AppSettings = {
        ...settings,
        languages: {
          ...settings.languages,
          flashcardOutputLanguage: outputLang,
          explanationLanguage: outputLang,
        },
      };
      setSettings(updated);
      setSavedSnapshot((prevSnap) => {
        if (!prevSnap) return prevSnap;
        try {
          const parsed = JSON.parse(prevSnap);
          parsed.settings.languages = {
            ...parsed.settings.languages,
            flashcardOutputLanguage: outputLang,
            explanationLanguage: outputLang,
          };
          return JSON.stringify(parsed);
        } catch {
          return prevSnap;
        }
      });
      try {
        await settingsRepo.save(updated);
        window.dispatchEvent(
          new CustomEvent("leitner-settings-updated", { detail: updated })
        );
      } catch (err) {
        console.error("Failed to persist flashcardOutputLanguage:", err);
      }
    },
    [settings]
  );

  if (loading || !settings) {
    return (
      <div
        className={`min-h-screen bg-[#F5F6FC] dark:bg-[#0D0F18] text-[#15192C] dark:text-[#F3F4F8] flex flex-col items-center justify-center p-8 pb-24 ${
          isRTL ? "font-body-fa" : "font-sans"
        }`}
      >
        <div className="w-7 h-7 rounded-full border-2 border-[#6D5DFB] border-t-transparent animate-spin" />
        <span className="text-[12.5px] text-slate-500 dark:text-[#A4ACC2] font-medium mt-2.5">
          {t.common.loading}
        </span>
      </div>
    );
  }

  const contextValue: SettingsDraftContextValue = {
    settings,
    setSettings,
    template,
    setTemplate,
    loading,
    saving,
    savedSuccess,
    hasUnsavedChanges,
    cachedClipsCount,
    testingVoice,
    authActionLoading,
    authError,
    loadSettings,
    handleSave,
    handleGoogleSignIn,
    handleSignOut,
    handleTestVoice,
    handleClearAudioCache,
    applyIntervalPreset,
    handleExportData,
    handleImportData,
    openAuditModal: () => setIsAuditModalOpen(true),
    openAudioDiagnosticModal: () => setIsAudioDiagnosticOpen(true),
    syncSavedAppearanceSnapshot,
    syncSavedLanguageSnapshot,
    updateFlashcardOutputLanguage,
  };

  return (
    <SettingsDraftContext.Provider value={contextValue}>
      <Outlet />

      <GrammarAuditModal
        isOpen={isAuditModalOpen}
        onClose={() => setIsAuditModalOpen(false)}
      />

      <PersianAudioDiagnosticModal
        isOpen={isAudioDiagnosticOpen}
        onClose={() => setIsAudioDiagnosticOpen(false)}
      />
    </SettingsDraftContext.Provider>
  );
};
