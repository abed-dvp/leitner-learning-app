import React from "react";
import { Link, useLocation } from "react-router-dom";
import { useLanguage } from "../../context/LanguageContext";

type NavIconType = "home" | "cards" | "add" | "settings";

const NavIcon: React.FC<{ type: NavIconType; isActive: boolean }> = ({
  type,
  isActive,
}) => {
  switch (type) {
    case "home":
      return isActive ? (
        <svg
          width="21"
          height="21"
          viewBox="0 0 24 24"
          fill="currentColor"
          aria-hidden="true"
        >
          <path d="M11.12 3.32a1.35 1.35 0 0 1 1.76 0l7 6.12c.39.34.62.84.62 1.36v8.4A1.8 1.8 0 0 1 18.7 21h-3.9a.8.8 0 0 1-.8-.8v-4.4a1.2 1.2 0 0 0-1.2-1.2h-1.6a1.2 1.2 0 0 0-1.2 1.2v4.4a.8.8 0 0 1-.8.8H5.3A1.8 1.8 0 0 1 3.5 19.2v-8.4c0-.52.23-1.02.62-1.36l7-6.12Z" />
        </svg>
      ) : (
        <svg
          width="21"
          height="21"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.9"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M3.5 10.6L12 3.2l8.5 7.4v8.6a1.8 1.8 0 0 1-1.8 1.8h-4.2v-5.2a1.2 1.2 0 0 0-1.2-1.2h-2.6a1.2 1.2 0 0 0-1.2 1.2V21H5.3a1.8 1.8 0 0 1-1.8-1.8v-8.6Z" />
        </svg>
      );
    case "cards":
      return (
        <svg
          width="21"
          height="21"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.85"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <rect
            x="8"
            y="4"
            width="11"
            height="15"
            rx="2.4"
            transform="rotate(10 13.5 11.5)"
          />
          <path d="M6.2 7.5L4.5 16.8a2.2 2.2 0 0 0 1.8 2.5" />
          <circle cx="11.5" cy="14.5" r="1" fill="currentColor" stroke="none" />
        </svg>
      );
    case "add":
      return (
        <svg
          width="21"
          height="21"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.9"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <circle cx="12" cy="12" r="8.5" />
          <path d="M12 8.5v7M8.5 12h7" />
        </svg>
      );
    case "settings":
      return (
        <svg
          width="21"
          height="21"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.85"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <circle cx="12" cy="12" r="3" />
          <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z" />
        </svg>
      );
  }
};

export const BottomNavigation: React.FC = () => {
  const location = useLocation();
  const path = location.pathname;
  const { t } = useLanguage();

  // Suppress bottom nav on task routes per specification
  if (
    path.startsWith("/study/session") ||
    path.startsWith("/study/setup") ||
    path.startsWith("/quick-review/session") ||
    path.startsWith("/quick-review/setup")
  ) {
    return null;
  }

  const items: Array<{
    to: string;
    label: string;
    icon: NavIconType;
    isActive: boolean;
  }> = [
    {
      to: "/",
      label: t.nav.home,
      icon: "home",
      isActive: path === "/",
    },
    {
      to: "/cards",
      label: t.nav.cards,
      icon: "cards",
      isActive: path.startsWith("/cards"),
    },
    {
      to: "/add",
      label: t.nav.add,
      icon: "add",
      isActive: path === "/add" || path.startsWith("/situations"),
    },
    {
      to: "/settings",
      label: t.nav.settings,
      icon: "settings",
      isActive: path.startsWith("/settings"),
    },
  ];

  return (
    <nav
      aria-label="Bottom Navigation"
      className="fixed bottom-0 left-0 right-0 z-50 bg-white/95 dark:bg-[#111420]/95 backdrop-blur-md border-t border-slate-200/80 dark:border-[#22273A]"
      style={{ paddingBottom: "env(safe-area-inset-bottom, 0px)" }}
    >
      <div className="max-w-[400px] mx-auto h-[64px] flex justify-around items-center px-3">
        {items.map((item) => {
          if (item.isActive) {
            return (
              <Link
                key={item.to}
                to={item.to}
                className="min-w-[62px] h-[50px] px-2.5 rounded-[16px] bg-[#EEF0FF] dark:bg-[#1E2235] border border-indigo-200/60 dark:border-[#2E344E]/70 flex flex-col items-center justify-center gap-1 text-[#5544E8] dark:text-[#9D8FFF] transition-all duration-150 active:scale-95"
              >
                <NavIcon type={item.icon} isActive={true} />
                <span className="text-[11px] font-bold leading-none whitespace-nowrap">
                  {item.label}
                </span>
              </Link>
            );
          }

          return (
            <Link
              key={item.to}
              to={item.to}
              className="min-w-[58px] h-[50px] px-2 rounded-[16px] flex flex-col items-center justify-center gap-1 text-slate-500 dark:text-[#A8B0C8] hover:text-slate-900 dark:hover:text-white transition-all duration-150 active:scale-95"
            >
              <NavIcon type={item.icon} isActive={false} />
              <span className="text-[11px] font-medium leading-none whitespace-nowrap">
                {item.label}
              </span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
};
