import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, GraduationCap, X } from "lucide-react";
import { TUTORIAL_STEPS, type TutorialPage, type TutorialStep } from "./tutorialSteps";

interface Props {
  onNavigate: (page: TutorialPage) => void;
  onScenario: (scenario: NonNullable<TutorialStep["scenario"]>) => void;
  onClose: () => void;
}

interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

export function TutorialOverlay({ onNavigate, onScenario, onClose }: Props) {
  const [idx, setIdx] = useState(0);
  const [rect, setRect] = useState<Box | null>(null);
  const [winSize, setWinSize] = useState({ w: window.innerWidth, h: window.innerHeight });

  const step = TUTORIAL_STEPS[idx];

  useEffect(() => {
    onNavigate(step.page);
    if (step.scenario) {
      onScenario(step.scenario);
    }
  }, [idx]);

  useEffect(() => {
    let scrolledOnce = false;
    const update = () => {
      setWinSize({ w: window.innerWidth, h: window.innerHeight });
      const el =
        (document.querySelector(`[data-tour="${step.target}"]`) as HTMLElement | null) ||
        (step.fallbackTarget
          ? (document.querySelector(`[data-tour="${step.fallbackTarget}"]`) as HTMLElement | null)
          : null);
      if (el) {
        if (!scrolledOnce) {
          scrolledOnce = true;
          el.scrollIntoView({ behavior: "instant" as ScrollBehavior, block: "center", inline: "nearest" });
        }
        const r = el.getBoundingClientRect();
        if (r.width > 0 && r.height > 0) {
          const pad = 10;
          const left = Math.max(4, Math.round(r.left - pad));
          const top = Math.max(38, Math.round(r.top - pad));
          const right = Math.min(window.innerWidth - 4, Math.round(r.right + pad));
          const bottom = Math.min(window.innerHeight - 4, Math.round(r.bottom + pad));
          if (right > left + 8 && bottom > top + 8) {
            setRect({ left, top, width: right - left, height: bottom - top });
            return;
          }
        }
      }
      setRect(null);
    };

    const initTimer = setTimeout(update, 60);
    const timer = setInterval(update, 140);
    window.addEventListener("resize", update);
    return () => {
      clearTimeout(initTimer);
      clearInterval(timer);
      window.removeEventListener("resize", update);
    };
  }, [step.target, step.fallbackTarget]);

  const cardW = 360;
  const cardH = 220;
  const margin = 18;

  // Smart card placement so it never covers the spotlighted element
  let cardLeft = Math.max(margin, (winSize.w - cardW) / 2);
  let cardTop = Math.max(54, winSize.h - cardH - 28);

  if (rect) {
    const spaceBelow = winSize.h - (rect.top + rect.height);
    const spaceAbove = rect.top - 42;
    const spaceLeft = rect.left;
    const spaceRight = winSize.w - (rect.left + rect.width);

    if (spaceBelow >= cardH + 24) {
      cardTop = rect.top + rect.height + 22;
      cardLeft = Math.min(Math.max(margin, rect.left + rect.width / 2 - cardW / 2), winSize.w - cardW - margin);
    } else if (spaceAbove >= cardH + 24) {
      cardTop = rect.top - cardH - 22;
      cardLeft = Math.min(Math.max(margin, rect.left + rect.width / 2 - cardW / 2), winSize.w - cardW - margin);
    } else if (spaceLeft >= cardW + 28) {
      cardLeft = rect.left - cardW - 24;
      cardTop = Math.min(Math.max(52, rect.top + rect.height / 2 - cardH / 2), winSize.h - cardH - margin);
    } else if (spaceRight >= cardW + 28) {
      cardLeft = rect.left + rect.width + 24;
      cardTop = Math.min(Math.max(52, rect.top + rect.height / 2 - cardH / 2), winSize.h - cardH - margin);
    }
  }

  // Curved SVG arrow from tooltip card edge to spotlight center edge
  let arrowPath = "";
  if (rect) {
    const cx = cardLeft + cardW / 2;
    const cy = cardTop + cardH / 2;
    const tx = rect.left + rect.width / 2;
    const ty = rect.top + rect.height / 2;

    const sx = cx < tx ? cardLeft + cardW : cx > tx ? cardLeft : cx;
    const sy = cy < ty ? cardTop + cardH : cy > ty ? cardTop : cy;
    const ex = Math.abs(cx - tx) > Math.abs(cy - ty) ? (cx < tx ? rect.left - 6 : rect.left + rect.width + 6) : tx;
    const ey = Math.abs(cy - ty) >= Math.abs(cx - tx) ? (cy < ty ? rect.top - 6 : rect.top + rect.height + 6) : ty;

    const mx = (sx + ex) / 2 + (ey - sy) * 0.14;
    const my = (sy + ey) / 2 - (ex - sx) * 0.14;
    arrowPath = `M ${sx} ${sy} Q ${mx} ${my} ${ex} ${ey}`;
  }

  return (
    <>
      {/* 4-pane blurred backdrop leaving the spotlight hole crisp & clickable (below titlebar h-9 = 36px) */}
      {rect ? (
        <>
          <div
            className="fixed left-0 right-0 z-[85] bg-[#020712]/72 backdrop-blur-[3px]"
            style={{ top: 36, height: Math.max(0, rect.top - 36) }}
          />
          <div
            className="fixed left-0 right-0 bottom-0 z-[85] bg-[#020712]/72 backdrop-blur-[3px]"
            style={{ top: rect.top + rect.height }}
          />
          <div
            className="fixed left-0 z-[85] bg-[#020712]/72 backdrop-blur-[3px]"
            style={{ top: rect.top, height: rect.height, width: rect.left }}
          />
          <div
            className="fixed right-0 z-[85] bg-[#020712]/72 backdrop-blur-[3px]"
            style={{ top: rect.top, height: rect.height, left: rect.left + rect.width }}
          />
          <div
            className="fixed z-[86] pointer-events-none rounded-2xl border-2 border-sky-400 shadow-[0_0_28px_rgba(56,189,248,0.65)]"
            style={{ left: rect.left, top: rect.top, width: rect.width, height: rect.height }}
          />
        </>
      ) : (
        <div className="fixed inset-x-0 bottom-0 top-9 z-[85] bg-[#020712]/70 backdrop-blur-[3px]" />
      )}

      {/* Animated curved SVG arrow pointing to the spotlighted element */}
      {arrowPath && (
        <svg className="fixed inset-0 z-[94] pointer-events-none w-full h-full">
          <defs>
            <marker id="tour-arrowhead" markerWidth="10" markerHeight="10" refX="7" refY="3.5" orient="auto">
              <polygon points="0 0, 10 3.5, 0 7" fill="#38bdf8" />
            </marker>
          </defs>
          <path
            d={arrowPath}
            fill="none"
            stroke="#38bdf8"
            strokeWidth="3"
            strokeDasharray="6 4"
            strokeLinecap="round"
            markerEnd="url(#tour-arrowhead)"
          />
        </svg>
      )}

      {/* Floating Persian instruction card */}
      <div
        className="fixed z-[95] rounded-2xl bg-[#0a1629]/98 border-2 border-sky-400/70 shadow-2xl shadow-black/80 p-4 space-y-3 transition-all duration-200"
        style={{ left: cardLeft, top: cardTop, width: cardW }}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="w-7 h-7 rounded-xl bg-sky-500 text-white flex items-center justify-center shrink-0">
              <GraduationCap className="w-4 h-4" />
            </span>
            <span className="text-xs font-extrabold text-sky-300">
              مرحله {idx + 1} از {TUTORIAL_STEPS.length} • حالت آزمایشی (امن)
            </span>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-lg hover:bg-[#152642] text-slate-400 hover:text-white"
            title="خروج از آموزش"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <h3 className="font-extrabold text-sm text-white leading-snug">{step.title}</h3>
        <p className="text-xs text-slate-200 leading-relaxed">{step.text}</p>

        {step.actionHint && (
          <div className="rounded-xl bg-sky-500/15 border border-sky-400/35 px-3 py-1.5 text-[11px] font-bold text-sky-200">
            💡 {step.actionHint}
          </div>
        )}

        <div className="flex items-center justify-between gap-2 pt-1">
          <button
            disabled={idx === 0}
            onClick={() => setIdx((i) => Math.max(0, i - 1))}
            className="px-3 py-1.5 rounded-xl bg-[#132440] hover:bg-[#1d3559] text-slate-200 text-xs font-bold flex items-center gap-1 disabled:opacity-35"
          >
            <ChevronRight className="w-4 h-4" />
            قبلی
          </button>
          {idx < TUTORIAL_STEPS.length - 1 ? (
            <button
              onClick={() => setIdx((i) => Math.min(TUTORIAL_STEPS.length - 1, i + 1))}
              className="px-4 py-1.5 rounded-xl bg-sky-500 hover:bg-sky-600 text-white text-xs font-extrabold flex items-center gap-1 shadow-lg shadow-sky-500/25"
            >
              متوجه شدم — بعدی
              <ChevronLeft className="w-4 h-4" />
            </button>
          ) : (
            <button
              onClick={onClose}
              className="px-4 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold shadow-lg"
            >
              پایان آموزش و خروج
            </button>
          )}
        </div>
      </div>
    </>
  );
}
