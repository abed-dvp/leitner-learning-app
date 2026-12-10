import React from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import { useLanguage } from "../../context/LanguageContext";
import { useSettingsDraft } from "./SettingsContext";
import {
  SETTINGS_CARD_CLASS,
  SettingsPageShell,
  SettingsSaveButton,
  SettingsSavedBanner,
} from "./SettingsUI";

interface CategoryItem {
  id: string;
  to: string;
  title: string;
  subtitle: string;
  icon: string;
}

export const SettingsHubPage: React.FC = () => {
  const navigate = useNavigate();
  const { user, syncStatus, isMigrating } = useAuth();
  const { t, isRTL } = useLanguage();
  const {
    authActionLoading,
    authError,
    handleGoogleSignIn,
    handleSignOut,
    hasUnsavedChanges,
  } = useSettingsDraft();

  const categories: CategoryItem[] = [
    {
      id: "general",
      to: "/settings/general",
      title: t.settings.categoryGeneralTitle,
      subtitle: t.settings.categoryGeneralSubtitle,
      icon: "tune",
    },
    {
      id: "study",
      to: "/settings/study",
      title: t.settings.categoryStudyTitle,
      subtitle: t.settings.categoryStudySubtitle,
      icon: "school",
    },
    {
      id: "flashcard",
      to: "/settings/flashcard",
      title: t.settings.categoryFlashcardTitle,
      subtitle: t.settings.categoryFlashcardSubtitle,
      icon: "style",
    },
    {
      id: "audio",
      to: "/settings/audio",
      title: t.settings.categoryAudioTitle,
      subtitle: t.settings.categoryAudioSubtitle,
      icon: "volume_up",
    },
    {
      id: "advanced",
      to: "/settings/advanced",
      title: t.settings.categoryAdvancedTitle,
      subtitle: t.settings.categoryAdvancedSubtitle,
      icon: "database",
    },
  ];

  const syncLabel = isMigrating
    ? t.settings.syncStatusSyncing
    : syncStatus === "synced"
    ? t.settings.syncStatusSynced
    : t.settings.syncStatusPending;

  const syncIcon = isMigrating
    ? "sync"
    : syncStatus === "synced"
    ? "cloud_done"
    : "cloud_upload";

  const syncColorClass = isMigrating
    ? "text-amber-600 dark:text-amber-400"
    : syncStatus === "synced"
    ? "text-emerald-600 dark:text-emerald-400"
    : "text-amber-600 dark:text-amber-400";

  return (
    <SettingsPageShell>
      {/* Compact Header matching Home scale */}
      <header className="px-4 h-12 flex items-center justify-center shrink-0">
        <h1
          className={`text-[19px] font-extrabold text-[#15192C] dark:text-white tracking-tight leading-none select-none ${
            isRTL ? "font-card-title-fa" : "font-sans"
          }`}
        >
          {t.settings.title}
        </h1>
      </header>

      <main className="flex-1 px-4 pt-1 pb-4 flex flex-col gap-3.5">
        <SettingsSavedBanner />

        {/* Account & Synchronization Card */}
        <section
          aria-label={t.settings.cloudSync}
          className={SETTINGS_CARD_CLASS}
        >
          {authError && (
            <div className="mb-2.5 p-2 bg-error/10 text-error border border-error/20 rounded-xl text-[11.5px] flex items-center gap-2">
              <span className="material-symbols-outlined text-[15px]">
                error
              </span>
              <span>{authError}</span>
            </div>
          )}

          {user ? (
            <div className="flex flex-col gap-3">
              <div className="flex items-center gap-3">
                {user.photoURL ? (
                  <img
                    src={user.photoURL}
                    alt={user.displayName || t.settings.signedInAs}
                    className="w-11 h-11 rounded-[14px] object-cover border border-indigo-200/70 dark:border-[#343C58] shrink-0"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <div className="w-11 h-11 rounded-[14px] bg-[#ECE9FF] dark:bg-[#2F2466] border border-indigo-200/70 dark:border-[#4D4199]/50 text-[#5B4AF4] dark:text-[#A394FF] flex items-center justify-center font-extrabold text-[15px] shrink-0">
                    {(user.displayName || user.email || "U")
                      .charAt(0)
                      .toUpperCase()}
                  </div>
                )}

                <div className="flex-1 min-w-0">
                  <p className="text-[14.5px] font-extrabold text-[#15192C] dark:text-white truncate leading-tight">
                    {user.displayName || t.settings.signedInAs}
                  </p>
                  {user.email && (
                    <p
                      className="text-[11.5px] text-slate-500 dark:text-[#A4ACC2] truncate mt-0.5 text-start"
                      dir="ltr"
                    >
                      {user.email}
                    </p>
                  )}
                </div>

                <button
                  type="button"
                  disabled={authActionLoading}
                  onClick={handleSignOut}
                  className="h-8 px-2.5 rounded-[10px] border border-slate-200/90 dark:border-[#343C58] text-slate-600 dark:text-[#B0B8CE] hover:text-rose-600 dark:hover:text-rose-400 hover:border-rose-400/50 text-[11px] font-bold active:scale-95 transition-all cursor-pointer disabled:opacity-60 shrink-0"
                >
                  {t.settings.signOut}
                </button>
              </div>

              <div className="h-px bg-slate-100 dark:bg-[#282F45]" />

              <div className="flex items-center justify-between text-[11.5px]">
                <span className="text-slate-500 dark:text-[#9CA4BC] font-medium">
                  {t.settings.cloudSync}
                </span>
                <span
                  className={`inline-flex items-center gap-1.5 font-bold ${syncColorClass}`}
                >
                  <span
                    className={`material-symbols-outlined text-[15px] ${
                      isMigrating ? "animate-spin" : ""
                    }`}
                  >
                    {syncIcon}
                  </span>
                  <span>{syncLabel}</span>
                </span>
              </div>
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-[14px] bg-[#ECE9FF] dark:bg-[#2F2466] text-[#5B4AF4] dark:text-[#9E8FFF] flex items-center justify-center shrink-0">
                  <span className="material-symbols-outlined text-[22px]">
                    account_circle
                  </span>
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-[14px] font-extrabold text-[#15192C] dark:text-white leading-tight">
                    {t.settings.cloudSync}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-[#9CA4BC] mt-0.5 leading-snug">
                    {t.settings.notSignedIn} · {t.settings.localAccountTitle}
                  </p>
                </div>
              </div>

              <button
                type="button"
                disabled={authActionLoading}
                onClick={handleGoogleSignIn}
                className="w-full h-10 rounded-[13px] bg-gradient-to-r from-[#6E5EFB] to-[#5E4CF2] hover:from-[#7969FC] hover:to-[#6756F6] text-white font-bold text-[13px] shadow-[0_6px_16px_rgba(94,76,242,0.36)] border border-white/15 flex items-center justify-center gap-2 active:scale-[0.98] transition-all cursor-pointer disabled:opacity-60"
              >
                <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="currentColor"
                    d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                  />
                  <path
                    fill="currentColor"
                    d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                  />
                  <path
                    fill="currentColor"
                    d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
                  />
                  <path
                    fill="currentColor"
                    d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
                  />
                </svg>
                <span>
                  {authActionLoading ? t.common.loading : t.settings.signInGoogle}
                </span>
              </button>
            </div>
          )}
        </section>

        {/* Five Navigable Settings Categories */}
        <section
          aria-label={t.settings.title}
          className="rounded-[20px] bg-white dark:bg-[#1A1F31] border border-slate-200/90 dark:border-[#2E354E] shadow-[0_6px_18px_rgba(15,23,42,0.04)] dark:shadow-[0_10px_24px_rgba(0,0,0,0.28)] overflow-hidden"
        >
          {categories.map((cat, idx) => (
            <React.Fragment key={cat.id}>
              {idx > 0 && (
                <div className="h-px bg-slate-100 dark:bg-[#282F45] mx-3.5" />
              )}
              <button
                type="button"
                data-testid={`settings-category-${cat.id}`}
                onClick={() => navigate(cat.to)}
                className="w-full px-3.5 min-h-[60px] py-2.5 flex items-center justify-between gap-3 hover:bg-slate-50 dark:hover:bg-white/[0.03] active:bg-slate-100 dark:active:bg-white/[0.05] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/50"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-[38px] h-[38px] rounded-[11px] bg-[#ECE9FF] dark:bg-[#2F2466] text-[#5B4AF4] dark:text-[#9E8FFF] flex items-center justify-center shrink-0">
                    <span className="material-symbols-outlined text-[20px]">
                      {cat.icon}
                    </span>
                  </div>
                  <div
                    className={`flex flex-col min-w-0 ${
                      isRTL ? "text-right" : "text-left"
                    }`}
                  >
                    <span className="text-[14px] font-extrabold text-[#15192C] dark:text-white leading-snug truncate">
                      {cat.title}
                    </span>
                    <span className="text-[11px] font-medium text-slate-500 dark:text-[#9CA4BC] leading-snug truncate mt-0.5">
                      {cat.subtitle}
                    </span>
                  </div>
                </div>

                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                  className={`text-slate-400 dark:text-[#9CA4BC] shrink-0 ${
                    isRTL ? "" : "rotate-180"
                  }`}
                >
                  <path d="M15 18l-6-6 6-6" />
                </svg>
              </button>
            </React.Fragment>
          ))}
        </section>

        {hasUnsavedChanges && (
          <div className="pt-1">
            <SettingsSaveButton />
          </div>
        )}
      </main>
    </SettingsPageShell>
  );
};
