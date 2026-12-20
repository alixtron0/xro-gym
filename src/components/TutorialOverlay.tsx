import { useEffect, useState } from "react";
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  GraduationCap,
  Sparkles,
  X,
} from "lucide-react";
import { TUTORIAL_STEPS, type TutorialPage } from "./tutorialSteps";

interface Props {
  onNavigate: (page: TutorialPage) => void;
  onClose: () => void;
}

export function TutorialOverlay({ onNavigate, onClose }: Props) {
  const [idx, setIdx] = useState(0);
  const [completed, setCompleted] = useState<Set<string>>(new Set());

  // Interactive safe mini-sandbox states (zero impact on real DB)
  const [demoShowProfile, setDemoShowProfile] = useState(false);
  const [demoSessions, setDemoSessions] = useState(12);
  const [demoLockerState, setDemoLockerState] = useState<"free" | "broken" | "disabled">("free");
  const [demoDockOpen, setDemoDockOpen] = useState(true);
  const [demoPaidPos, setDemoPaidPos] = useState(1000000);
  const [demoPaidCash, setDemoPaidCash] = useState(600000);

  const step = TUTORIAL_STEPS[idx];

  useEffect(() => {
    if (step.page && step.page !== "notebook" && step.page !== "mali" && step.page !== "settings") {
      onNavigate(step.page);
    }
  }, [idx]);

  const markDone = (id = step.id) => {
    setCompleted((prev) => new Set(prev).add(id));
  };

  const isDone = completed.has(step.id);
  const pct = Math.round(((idx + 1) / TUTORIAL_STEPS.length) * 100);

  return (
    <div className="fixed bottom-5 left-5 z-[95] w-[460px] max-w-[calc(100vw-2rem)] rounded-2xl bg-[#0a1526]/98 border border-sky-400/50 shadow-2xl shadow-black/70 overflow-hidden backdrop-blur-md">
      <div className="px-4 py-3 bg-gradient-to-l from-sky-600/25 to-indigo-600/20 border-b border-[#1d3559] flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-xl bg-sky-500 text-white flex items-center justify-center shadow">
            <GraduationCap className="w-4 h-4" />
          </div>
          <div>
            <div className="text-xs font-extrabold text-white">آموزش تعاملی اپراتور</div>
            <div className="text-[11px] text-sky-300">
              مرحله {idx + 1} از {TUTORIAL_STEPS.length} ({pct}%)
            </div>
          </div>
        </div>
        <button
          onClick={onClose}
          className="p-1.5 rounded-lg hover:bg-[#132440] text-slate-300 hover:text-white transition"
          title="بستن آموزش"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="h-1 bg-[#10203a]">
        <div
          className="h-full bg-gradient-to-l from-sky-400 to-indigo-500 transition-all duration-300"
          style={{ width: `${pct}%` }}
        />
      </div>

      <div className="px-4 pt-3 pb-2 flex gap-1 overflow-x-auto border-b border-[#152642]">
        {TUTORIAL_STEPS.map((s, i) => (
          <button
            key={s.id}
            onClick={() => setIdx(i)}
            className={`px-2 py-1 rounded-lg text-[11px] font-bold shrink-0 transition flex items-center gap-1 ${
              i === idx
                ? "bg-sky-500 text-white"
                : completed.has(s.id)
                ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/30"
                : "bg-[#10203a] text-slate-400 hover:text-white"
            }`}
          >
            {completed.has(s.id) && <CheckCircle2 className="w-3 h-3" />}
            <span>{i + 1}</span>
          </button>
        ))}
      </div>

      <div className="p-4 space-y-3.5 max-h-[60vh] overflow-y-auto">
        <div>
          <h3 className="font-extrabold text-sm text-sky-200">{step.title}</h3>
          <p className="text-xs text-slate-300 mt-1 leading-relaxed">{step.summary}</p>
        </div>

        <ul className="space-y-1.5 text-xs text-slate-200 leading-relaxed">
          {step.bullets.map((b, i) => (
            <li key={i} className="flex items-start gap-2">
              <span className="w-1.5 h-1.5 rounded-full bg-sky-400 mt-1.5 shrink-0" />
              <span>{b}</span>
            </li>
          ))}
        </ul>

        <div className="rounded-xl bg-[#0e1f38] border border-sky-500/30 p-3 space-y-2.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-bold text-sky-300 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5" />
              {step.practiceLabel}
            </span>
            {isDone && (
              <span className="text-emerald-400 font-bold flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5" /> انجام شد
              </span>
            )}
          </div>
          <p className="text-[11px] text-slate-400">{step.practiceHint}</p>

          {step.demoType === "toggle_profile" && (
            <button
              type="button"
              onClick={() => {
                setDemoShowProfile((v) => !v);
                markDone();
              }}
              className={`w-full py-2 rounded-xl text-xs font-bold border transition ${
                demoShowProfile
                  ? "bg-sky-600 text-white border-sky-500"
                  : "bg-[#0a1424] text-slate-200 border-[#1a2e4d]"
              }`}
            >
              {demoShowProfile
                ? "روشن: کارت بزنند فقط پروفایل باز می‌شود (ورود ثبت نمی‌شود)"
                : "خاموش: کارت بزنند خودکار ورود ثبت و کمد داده می‌شود (کلیک برای تست)"}
            </button>
          )}

          {step.demoType === "payment_split" && (
            <div className="space-y-2 text-xs">
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setDemoPaidPos(1600000);
                    setDemoPaidCash(0);
                    markDone();
                  }}
                  className="flex-1 py-1.5 rounded-lg bg-sky-500/20 text-sky-200 font-bold"
                >
                  همه کارتخوان
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDemoPaidPos(1000000);
                    setDemoPaidCash(400000);
                    markDone();
                  }}
                  className="flex-1 py-1.5 rounded-lg bg-amber-500/20 text-amber-200 font-bold"
                >
                  پرداخت ترکیبی + بدهی
                </button>
              </div>
              <div className="flex justify-between bg-[#0a1424] rounded-lg px-3 py-1.5 text-[11px]">
                <span>کارتخوان: {demoPaidPos.toLocaleString("fa-IR")}</span>
                <span>نقدی: {demoPaidCash.toLocaleString("fa-IR")}</span>
                <span className="text-rose-400 font-bold">
                  بدهی: {Math.max(0, 1600000 - demoPaidPos - demoPaidCash).toLocaleString("fa-IR")}
                </span>
              </div>
            </div>
          )}

          {step.demoType === "reserve_settle" && (
            <div className="flex items-center justify-between bg-[#0a1424] rounded-xl px-3 py-2 text-xs">
              <span>جلسات تمرینی: <strong className="text-sky-300">{demoSessions}</strong> جلسه</span>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setDemoSessions((s) => Math.max(0, s - 1));
                    markDone();
                  }}
                  className="px-2.5 py-1 rounded-lg bg-rose-500/20 text-rose-300 font-bold"
                >
                  -۱ جلسه
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDemoSessions((s) => s + 1);
                    markDone();
                  }}
                  className="px-2.5 py-1 rounded-lg bg-emerald-500/20 text-emerald-300 font-bold"
                >
                  +۱ جلسه
                </button>
              </div>
            </div>
          )}

          {step.demoType === "locker_status" && (
            <button
              type="button"
              onClick={() => {
                setDemoLockerState((s) =>
                  s === "free" ? "broken" : s === "broken" ? "disabled" : "free"
                );
                markDone();
              }}
              className={`w-full py-2 rounded-xl text-xs font-bold border transition ${
                demoLockerState === "broken"
                  ? "bg-amber-500/20 border-amber-500/40 text-amber-200"
                  : demoLockerState === "disabled"
                  ? "bg-purple-500/20 border-purple-500/40 text-purple-200"
                  : "bg-emerald-500/20 border-emerald-500/40 text-emerald-200"
              }`}
            >
              کمد تمرینی #۱۲:{" "}
              {demoLockerState === "free"
                ? "آزاد (کلیک برای خراب کردن)"
                : demoLockerState === "broken"
                ? "خراب (کلیک برای واگذار نشود)"
                : "واگذار نشود (کلیک برای آزاد کردن)"}
            </button>
          )}

          {step.demoType === "shortcuts" && (
            <div className="space-y-1.5">
              {demoDockOpen ? (
                <div
                  onContextMenu={(e) => {
                    e.preventDefault();
                    setDemoDockOpen(false);
                    markDone();
                  }}
                  className="px-3 py-2 rounded-xl bg-[#0a1424] border border-sky-500/40 text-xs text-sky-200 font-bold text-center cursor-pointer"
                >
                  پروفایل تمرینی «علی رضایی» — روی من کلیک راست کنید تا بسته شوم!
                </div>
              ) : (
                <div className="text-xs text-emerald-400 font-bold text-center py-1">
                  عالی! با کلیک راست فوراً بسته شد.
                </div>
              )}
            </div>
          )}

          {["register_flow", "drop_in", "member_search", "notebook_check", "gym_ready"].includes(
            step.demoType
          ) && (
            <button
              type="button"
              onClick={() => markDone()}
              className={`w-full py-2 rounded-xl text-xs font-bold transition ${
                isDone
                  ? "bg-emerald-600/25 text-emerald-300 border border-emerald-500/40"
                  : "bg-sky-600 hover:bg-sky-700 text-white"
              }`}
            >
              {isDone ? "متوجه شدم ✓" : "متوجه شدم، بریم مرحله بعد"}
            </button>
          )}
        </div>
      </div>

      <div className="px-4 py-3 bg-[#081222] border-t border-[#152642] flex items-center justify-between gap-2">
        <button
          disabled={idx === 0}
          onClick={() => setIdx((i) => Math.max(0, i - 1))}
          className="px-3 py-1.5 rounded-xl bg-[#132440] hover:bg-[#1c3359] text-slate-200 text-xs font-bold flex items-center gap-1 disabled:opacity-35"
        >
          <ChevronRight className="w-4 h-4" />
          قبلی
        </button>
        {idx < TUTORIAL_STEPS.length - 1 ? (
          <button
            onClick={() => setIdx((i) => Math.min(TUTORIAL_STEPS.length - 1, i + 1))}
            className="px-4 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold flex items-center gap-1"
          >
            مرحله بعد
            <ChevronLeft className="w-4 h-4" />
          </button>
        ) : (
          <button
            onClick={onClose}
            className="px-4 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
          >
            پایان آموزش
          </button>
        )}
      </div>
    </div>
  );
}
