import { useEffect, useRef, useState } from "react";
import { Clock, X } from "lucide-react";

interface TimePickerProps {
  value: string;
  onChange: (val: string) => void;
  placeholder?: string;
  allowClear?: boolean;
  className?: string;
}

const HOURS = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, "0"));
const QUICK_MINS = ["00", "15", "30", "45"];

export function TimePicker({
  value,
  onChange,
  placeholder = "انتخاب ساعت",
  allowClear = false,
  className = "",
}: TimePickerProps) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  const [curH, curM] = value && value.includes(":") ? value.split(":") : ["12", "00"];
  const hour = HOURS.includes(curH) ? curH : "12";
  const minute = /^\d{2}$/.test(curM) ? curM : "00";

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);

  const setHM = (h: string, m: string) => onChange(`${h}:${m}`);

  const stepMinute = (delta: number) => {
    const next = (Number(minute) + delta + 60) % 60;
    setHM(hour, String(next).padStart(2, "0"));
  };

  return (
    <div ref={ref} className={`relative ${className}`}>
      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          className="flex-1 flex items-center justify-between gap-2 rounded-xl border border-[#1a2e4d] bg-[#0c1728] hover:border-sky-500/60 px-3 py-2.5 text-sm text-slate-100 transition"
        >
          <span className="font-mono font-bold tracking-wider">
            {value || <span className="font-sans font-normal text-slate-500">{placeholder}</span>}
          </span>
          <Clock className="w-4 h-4 text-sky-400 shrink-0" />
        </button>
        {allowClear && value && (
          <button
            type="button"
            onClick={() => onChange("")}
            title="پاک کردن ساعت"
            className="p-2.5 rounded-xl border border-[#1a2e4d] bg-[#0c1728] hover:bg-rose-500/20 text-slate-400 hover:text-rose-400 transition"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {open && (
        <div className="absolute right-0 mt-1.5 z-50 w-72 rounded-2xl bg-[#0b1628] border border-[#223b66] shadow-2xl p-3.5 space-y-3">
          <div className="flex items-center justify-between border-b border-[#162742] pb-2">
            <span className="text-xs font-bold text-slate-300">انتخاب ساعت (کلیکی)</span>
            <span className="font-mono text-sm font-extrabold text-sky-300">
              {hour}:{minute}
            </span>
          </div>

          <div>
            <div className="text-[11px] text-slate-400 mb-1.5 font-semibold">ساعت</div>
            <div className="grid grid-cols-6 gap-1">
              {HOURS.map((h) => (
                <button
                  key={h}
                  type="button"
                  onClick={() => setHM(h, minute)}
                  className={`py-1.5 rounded-lg font-mono text-xs font-bold transition ${
                    hour === h
                      ? "bg-sky-500 text-white shadow"
                      : "bg-[#10203a] text-slate-200 hover:bg-[#193056]"
                  }`}
                >
                  {h}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="text-[11px] text-slate-400 mb-1.5 font-semibold">دقیقه</div>
            <div className="flex items-center gap-1.5">
              {QUICK_MINS.map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setHM(hour, m)}
                  className={`flex-1 py-1.5 rounded-lg font-mono text-xs font-bold transition ${
                    minute === m
                      ? "bg-sky-500 text-white shadow"
                      : "bg-[#10203a] text-slate-200 hover:bg-[#193056]"
                  }`}
                >
                  :{m}
                </button>
              ))}
              <button
                type="button"
                onClick={() => stepMinute(-5)}
                className="px-2 py-1.5 rounded-lg bg-[#132440] hover:bg-[#1c3359] text-slate-200 text-xs font-bold"
                title="۵ دقیقه کمتر"
              >
                -5
              </button>
              <button
                type="button"
                onClick={() => stepMinute(5)}
                className="px-2 py-1.5 rounded-lg bg-[#132440] hover:bg-[#1c3359] text-slate-200 text-xs font-bold"
                title="۵ دقیقه بیشتر"
              >
                +5
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setOpen(false)}
            className="w-full py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold transition"
          >
            تأیید ساعت ({hour}:{minute})
          </button>
        </div>
      )}
    </div>
  );
}
