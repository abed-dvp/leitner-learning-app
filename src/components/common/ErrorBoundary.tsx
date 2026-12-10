import React, { Component, type ReactNode } from "react";
import { resolveInitialAppLanguage } from "../../utils/urlLanguage";

interface Props {
  children: ReactNode;
  fallback?: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

function getErrorBoundaryCopy() {
  const docLang =
    typeof document !== "undefined"
      ? document.documentElement.getAttribute("lang")
      : null;
  const lang = docLang || resolveInitialAppLanguage();
  if (lang === "fa") {
    return {
      dir: "rtl" as const,
      fontClass: "font-body-fa",
      title: "خطایی در بارگذاری بخش رخ داد",
      desc: "می‌توانید صفحه را مجدداً بارگذاری کنید تا برنامه ادامه پیدا کند.",
      retry: "تلاش مجدد",
    };
  }
  if (lang === "de") {
    return {
      dir: "ltr" as const,
      fontClass: "font-sans",
      title: "Beim Laden dieses Bereichs ist ein Fehler aufgetreten",
      desc: "Lade die Seite neu, um fortzufahren.",
      retry: "Erneut versuchen",
    };
  }
  return {
    dir: "ltr" as const,
    fontClass: "font-sans",
    title: "Something went wrong loading this view",
    desc: "Reload the page to continue using the app.",
    retry: "Reload",
  };
}

export class ErrorBoundary extends (Component as any) {
  state: State = { hasError: false, error: null };

  constructor(props: Props) {
    super(props);
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: any) {
    console.error("[ErrorBoundary caught]:", error, errorInfo);
  }

  handleRetry = () => {
    (this as any).setState({ hasError: false, error: null });
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      if ((this as any).props.fallback) {
        return (this as any).props.fallback;
      }

      const copy = getErrorBoundaryCopy();

      return (
        <div
          dir={copy.dir}
          className={`min-h-screen bg-background text-on-surface flex flex-col items-center justify-center p-6 text-center ${copy.fontClass}`}
        >
          <div className="w-14 h-14 rounded-2xl bg-amber-500/10 text-amber-500 flex items-center justify-center mb-4">
            <span className="material-symbols-outlined text-[28px]">refresh</span>
          </div>
          <h2 className="text-[17px] font-bold text-on-surface mb-2">
            {copy.title}
          </h2>
          <p className="text-[12px] text-secondary max-w-xs mb-5">
            {copy.desc}
          </p>
          <button
            type="button"
            onClick={this.handleRetry}
            className="px-5 h-10 rounded-xl bg-primary-container text-on-primary font-bold text-[13px] shadow-sm hover:opacity-95 active:scale-95 transition-all cursor-pointer"
          >
            {copy.retry}
          </button>
        </div>
      );
    }

    return (this as any).props.children;
  }
}
