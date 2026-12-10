import React, { useEffect, useState, useMemo } from "react";
import type { StudyActionType, VisualRewardLevel } from "../../types";

interface StudyVisualFeedbackProps {
  trigger: { action: StudyActionType; id: number } | null;
  level?: VisualRewardLevel;
}

interface ParticleConfig {
  id: number;
  tx: number;
  ty: number;
  color: string;
  size: number;
  shape: "circle" | "star" | "diamond" | "strip" | "sparkle";
  delay: number;
  rotation: number;
}

export const StudyVisualFeedback: React.FC<StudyVisualFeedbackProps> = ({
  trigger,
  level = "full",
}) => {
  const [activeItem, setActiveItem] = useState<{ action: StudyActionType; id: number } | null>(
    () => (trigger && level !== "off" ? trigger : null)
  );
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);

  // Check reduced motion media query
  useEffect(() => {
    if (typeof window === "undefined") return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setPrefersReducedMotion(mq.matches);
    const handler = (e: MediaQueryListEvent) => setPrefersReducedMotion(e.matches);
    mq.addEventListener("change", handler);
    return () => mq.removeEventListener("change", handler);
  }, []);

  // Update active item when trigger changes (exact 1.5 seconds / 1500ms)
  useEffect(() => {
    if (!trigger || level === "off") {
      setActiveItem(null);
      return;
    }

    setActiveItem(trigger);
    const timer = setTimeout(() => {
      setActiveItem(null);
    }, 1500);

    return () => clearTimeout(timer);
  }, [trigger, level]);

  const effectiveLevel = prefersReducedMotion ? "subtle" : level;

  // Generate dense, high-count colorful particles with a single smooth burst
  const particles = useMemo<ParticleConfig[]>(() => {
    if (!activeItem || effectiveLevel !== "full") return [];

    const isSuccess = activeItem.action === "next" || activeItem.action === "keep";
    // Higher density: 68 particles for celebratory success, 36 for again/reset
    const particleCount = isSuccess ? 68 : 36;

    const colors = isSuccess
      ? [
          "#10b981", "#3b82f6", "#f59e0b", "#8b5cf6",
          "#ec4899", "#06b6d4", "#14b8a6", "#fbbf24",
          "#f43f5e", "#6366f1", "#eab308", "#22c55e",
          "#38bdf8", "#a855f7", "#fb7185",
        ]
      : activeItem.action === "again"
      ? ["#38bdf8", "#0284c7", "#f59e0b", "#60a5fa", "#818cf8", "#34d399", "#2dd4bf"]
      : ["#818cf8", "#6366f1", "#a855f7", "#38bdf8", "#c084fc", "#60a5fa", "#e879f9"];

    const shapes: ("circle" | "star" | "diamond" | "strip" | "sparkle")[] = [
      "circle",
      "strip",
      "diamond",
      "star",
      "sparkle",
      "strip",
      "circle",
    ];

    return Array.from({ length: particleCount }, (_, i) => {
      // Uniform angle distribution with slight natural jitter
      const angle = (i * (2 * Math.PI)) / particleCount + (Math.sin(i * 4.3) * 0.25);
      
      // Multi-tier distance spread to blanket the screen smoothly
      const tier = i % 4;
      const distance =
        tier === 0
          ? 65 + Math.random() * 55
          : tier === 1
          ? 120 + Math.random() * 70
          : tier === 2
          ? 190 + Math.random() * 85
          : 270 + Math.random() * 95;

      const tx = Math.cos(angle) * distance;
      // Slight vertical elongation to naturally fill phone & tablet heights
      const ty = Math.sin(angle) * (distance * 1.28);

      const shape = shapes[i % shapes.length];
      const size =
        shape === "strip"
          ? 5 + (i % 3) * 2
          : shape === "star" || shape === "sparkle"
          ? 12 + (i % 4) * 2.5
          : 5 + (i % 3) * 2.5;

      return {
        id: i,
        tx,
        ty,
        color: colors[i % colors.length],
        size,
        shape,
        // Tiny stagger so they explode together in one unified burst
        delay: (i % 5) * 8,
        rotation: Math.floor(Math.random() * 540 - 270),
      };
    });
  }, [activeItem, effectiveLevel]);

  if (!activeItem || level === "off") {
    return null;
  }

  const { action, id } = activeItem;
  const isSuccess = action === "next" || action === "keep";
  const isAgain = action === "again";

  // Visual styling configuration for each action
  const config = isSuccess
    ? {
        icon: "check_circle",
        badgeBg: "bg-emerald-500/20 dark:bg-emerald-500/25",
        badgeBorder: "border-emerald-500/50 dark:border-emerald-400/50",
        iconColor: "text-emerald-500 dark:text-emerald-400",
        glowRing: "ring-emerald-500/35 dark:ring-emerald-400/30",
      }
    : isAgain
    ? {
        icon: "cached",
        badgeBg: "bg-sky-500/20 dark:bg-sky-500/25",
        badgeBorder: "border-sky-500/50 dark:border-sky-400/50",
        iconColor: "text-sky-500 dark:text-sky-400",
        glowRing: "ring-sky-500/35 dark:ring-sky-400/30",
      }
    : {
        icon: "restart_alt",
        badgeBg: "bg-indigo-500/20 dark:bg-indigo-500/25",
        badgeBorder: "border-indigo-500/50 dark:border-indigo-400/50",
        iconColor: "text-indigo-500 dark:text-indigo-400",
        glowRing: "ring-indigo-500/35 dark:ring-indigo-400/30",
      };

  return (
    <div
      key={`reward-${id}`}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-40 flex items-center justify-center p-4 overflow-hidden select-none"
    >
      <style>{`
        /* Smooth, continuous single-phase pop and fade */
        @keyframes rewardPopClean {
          0% {
            transform: scale(0.65);
            opacity: 0;
          }
          14% {
            transform: scale(1.08);
            opacity: 1;
          }
          24% {
            transform: scale(1);
            opacity: 1;
          }
          75% {
            transform: scale(1);
            opacity: 1;
          }
          100% {
            transform: scale(0.92);
            opacity: 0;
          }
        }

        /* Continuous single-burst particle trajectory without two-stage hitch */
        @keyframes confettiBurstClean {
          0% {
            transform: translate(0, 0) scale(0.2) rotate(0deg);
            opacity: 0;
          }
          10% {
            transform: translate(calc(var(--ptx) * 0.2), calc(var(--pty) * 0.2)) scale(1.15) rotate(calc(var(--rot) * 0.15));
            opacity: 1;
          }
          70% {
            transform: translate(calc(var(--ptx) * 0.88), calc(var(--pty) * 0.88 + 10px)) scale(1) rotate(calc(var(--rot) * 0.8));
            opacity: 0.95;
          }
          100% {
            transform: translate(var(--ptx), calc(var(--pty) + 36px)) scale(0.4) rotate(var(--rot));
            opacity: 0;
          }
        }

        @keyframes rewardFadeReduced {
          0% { opacity: 0; }
          15% { opacity: 1; }
          80% { opacity: 1; }
          100% { opacity: 0; }
        }
      `}</style>

      <div
        className="relative flex flex-col items-center justify-center"
        style={{
          animation: prefersReducedMotion
            ? "rewardFadeReduced 1500ms ease-out forwards"
            : "rewardPopClean 1500ms cubic-bezier(0.16, 1, 0.3, 1) forwards",
        }}
      >
        {/* Dense, screen-filling Confetti & Colorful Particles */}
        {particles.map((p) => (
          <div
            key={p.id}
            data-reward-particle="true"
            className="absolute pointer-events-none"
            style={
              {
                "--ptx": `${p.tx}px`,
                "--pty": `${p.ty}px`,
                "--rot": `${p.rotation}deg`,
                animation: `confettiBurstClean 1500ms cubic-bezier(0.12, 0.86, 0.28, 1) forwards`,
                animationDelay: `${p.delay}ms`,
              } as React.CSSProperties
            }
          >
            {p.shape === "circle" && (
              <div
                className="rounded-full shadow-sm"
                style={{
                  width: `${p.size}px`,
                  height: `${p.size}px`,
                  backgroundColor: p.color,
                }}
              />
            )}
            {p.shape === "diamond" && (
              <div
                className="transform rotate-45 shadow-sm"
                style={{
                  width: `${p.size}px`,
                  height: `${p.size}px`,
                  backgroundColor: p.color,
                }}
              />
            )}
            {p.shape === "strip" && (
              <div
                className="rounded-xs shadow-sm transform"
                style={{
                  width: `${p.size}px`,
                  height: `${p.size * 2.5}px`,
                  backgroundColor: p.color,
                }}
              />
            )}
            {p.shape === "star" && (
              <svg
                width={p.size}
                height={p.size}
                viewBox="0 0 24 24"
                fill={p.color}
                className="drop-shadow-sm"
              >
                <path d="M12 2l2.4 7.4h7.6l-6.2 4.5 2.4 7.4-6.2-4.5-6.2 4.5 2.4-7.4-6.2-4.5h7.6z" />
              </svg>
            )}
            {p.shape === "sparkle" && (
              <svg
                width={p.size}
                height={p.size}
                viewBox="0 0 24 24"
                fill={p.color}
                className="drop-shadow-sm"
              >
                <path d="M12 0L14.6 9.4L24 12L14.6 14.6L12 24L9.4 14.6L0 12L9.4 9.4L12 0Z" />
              </svg>
            )}
          </div>
        ))}

        {/* Central Pure Visual Emblem Orb (NO TEXT, NO EXPANDING CIRCLE) */}
        <div
          className={`w-14 h-14 rounded-2xl backdrop-blur-md shadow-2xl border ${config.badgeBg} ${config.badgeBorder} ring-4 ${config.glowRing} bg-surface-container-lowest/95 dark:bg-surface-container-lowest/95 flex items-center justify-center transition-transform`}
        >
          <span
            className={`material-symbols-outlined text-[32px] ${config.iconColor}`}
            style={{ fontVariationSettings: "'FILL' 1" }}
          >
            {config.icon}
          </span>
        </div>
      </div>
    </div>
  );
};
