import { useState, useEffect } from "react";
import { resolveInitialAppLanguage } from "./urlLanguage";

export const OFFLINE_GEMINI_MESSAGE =
  "اتصال اینترنت در دسترس نیست. برای ساخت یا اصلاح فلشکارت به اینترنت نیاز دارید.";

export function getOfflineGeminiMessage(): string {
  const docLang =
    typeof document !== "undefined"
      ? document.documentElement.getAttribute("lang")
      : null;
  const lang = docLang || resolveInitialAppLanguage();
  if (lang === "fa") {
    return OFFLINE_GEMINI_MESSAGE;
  }
  if (lang === "de") {
    return "Keine Internetverbindung. Zum Erstellen oder Bearbeiten von Lernkarten mit KI ist eine Verbindung erforderlich.";
  }
  return "No internet connection. Please connect to the internet to generate or revise flashcards.";
}

export function isOnline(): boolean {
  if (typeof navigator === "undefined") return true;
  return navigator.onLine;
}

export function useOnlineStatus(): boolean {
  const [online, setOnline] = useState<boolean>(() => isOnline());

  useEffect(() => {
    const handleOnline = () => setOnline(true);
    const handleOffline = () => setOnline(false);

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  return online;
}
