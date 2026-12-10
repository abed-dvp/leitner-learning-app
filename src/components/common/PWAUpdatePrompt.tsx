import React, { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { registerSW } from "virtual:pwa-register";
import { useLanguage } from "../../context/LanguageContext";

export const PWAUpdatePrompt: React.FC = () => {
  const [needRefresh, setNeedRefresh] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [updateFunction, setUpdateFunction] = useState<((reloadPage?: boolean) => Promise<void>) | null>(null);
  const location = useLocation();
  const { t, direction } = useLanguage();

  useEffect(() => {
    const updateSW = registerSW({
      onNeedRefresh() {
        setNeedRefresh(true);
      },
      onOfflineReady() {
        console.log("[PWA] App is ready for offline usage.");
      },
    });

    setUpdateFunction(() => updateSW);
  }, []);

  // Protect active sessions: suppress update banner on active study or quick-review sessions
  const isInActiveSession =
    location.pathname.startsWith("/study/session") ||
    location.pathname.startsWith("/quick-review/session");

  if (!needRefresh || dismissed || isInActiveSession) {
    return null;
  }

  const handleUpdate = async () => {
    if (updateFunction) {
      await updateFunction(true);
    } else {
      window.location.reload();
    }
  };

  return (
    <div
      role="alert"
      dir={direction}
      className="fixed top-4 left-4 right-4 max-w-sm mx-auto z-50 animate-in fade-in slide-in-from-top-3 duration-300 pointer-events-auto"
      style={{ top: "calc(16px + env(safe-area-inset-top, 0px))" }}
    >
      <div className="flex items-center justify-between gap-3 p-3.5 bg-surface-container-lowest/98 dark:bg-surface-container-highest/98 backdrop-blur-md rounded-2xl border border-primary/30 shadow-[0_10px_30px_rgba(42,20,180,0.15)] text-on-surface">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-primary-container/15 text-primary-container flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-[18px]">system_update</span>
          </div>
          <p className="text-xs font-bold text-on-surface truncate">
            {t.common.pwaUpdateAvailable}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleUpdate}
            className="px-3 py-1.5 rounded-lg bg-primary-container text-on-primary text-xs font-bold hover:opacity-95 active:scale-95 transition-all shadow-xs cursor-pointer"
          >
            {t.common.pwaUpdateAction}
          </button>
          <button
            type="button"
            onClick={() => setDismissed(true)}
            aria-label={t.common.close}
            className="w-7 h-7 flex items-center justify-center rounded-lg text-secondary hover:text-on-surface hover:bg-surface-container transition-colors"
          >
            <span className="material-symbols-outlined text-[16px]">close</span>
          </button>
        </div>
      </div>
    </div>
  );
};
