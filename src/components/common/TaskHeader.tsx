import React from "react";
import { useNavigate } from "react-router-dom";
import { useLanguage } from "../../context/LanguageContext";

interface TaskHeaderProps {
  title: string;
  subtitle?: string;
  icon?: string;
  onClose?: () => void;
  closeType?: "close" | "back";
  rightElement?: React.ReactNode;
}

export const TaskHeader: React.FC<TaskHeaderProps> = ({
  title,
  subtitle,
  icon,
  onClose,
  closeType = "back",
  rightElement,
}) => {
  const navigate = useNavigate();
  const { t, isRTL } = useLanguage();

  const handleClose = () => {
    if (onClose) {
      onClose();
    } else {
      navigate(-1);
    }
  };

  const backIcon = isRTL ? "arrow_forward" : "arrow_back";

  return (
    <header className="px-5 py-3.5 flex items-center justify-between bg-surface-container-lowest/90 border-b border-outline-variant/30 sticky top-0 z-30 backdrop-blur-md">
      <div className="flex items-center gap-3">
        {icon && (
          <div className="w-10 h-10 rounded-2xl bg-primary/10 flex items-center justify-center text-primary-container shadow-inner">
            <span className="material-symbols-outlined text-[22px]">{icon}</span>
          </div>
        )}
        <div>
          <h1 className={`text-[18px] text-on-surface font-bold tracking-tight leading-tight ${isRTL ? "font-card-title-fa" : "font-sans"}`}>
            {title}
          </h1>
          {subtitle && (
            <p className="text-[12px] text-secondary">{subtitle}</p>
          )}
        </div>
      </div>

      <div className="flex items-center gap-2">
        {rightElement}
        <button
          type="button"
          onClick={handleClose}
          aria-label={closeType === "close" ? t.common.close : t.common.back}
          className="w-9 h-9 flex items-center justify-center rounded-xl text-secondary hover:text-on-surface hover:bg-surface-container-low border border-outline-variant/30 active:scale-95 transition-all shadow-xs cursor-pointer"
        >
          <span className="material-symbols-outlined text-[20px]">
            {closeType === "close" ? "close" : backIcon}
          </span>
        </button>
      </div>
    </header>
  );
};
