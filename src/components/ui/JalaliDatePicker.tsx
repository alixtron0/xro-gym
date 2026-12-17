import { useEffect, useRef, useState } from "react";
import { Calendar, ChevronLeft, ChevronRight } from "lucide-react";

const MONTHS = [
  "فروردین",
  "اردیبهشت",
  "خرداد",
  "تیر",
  "مرداد",
  "شهریور",
  "مهر",
  "آبان",
  "آذر",
  "دی",
  "بهمن",
  "اسفند",
];
const WEEKDAYS = ["ش", "ی", "د", "س", "چ", "پ", "ج"];

function div(a: number, b: number) {
  return Math.trunc(a / b);
}

function g2j(gy: number, gm: number, gd: number): [number, number, number] {
  const gdm = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334];
  let gy2 = gm > 2 ? gy + 1 : gy;
  let days =
    355666 +
    365 * gy +
    div(gy2 + 3, 4) -
    div(gy2 + 99, 100) +
    div(gy2 + 399, 400) +
    gd +
    gdm[gm - 1];
  let jy = -1595 + 33 * div(days, 12053);
  days %= 12053;
  jy += 4 * div(days, 1461);
  days %= 1461;
  if (days > 365) {
    jy += div(days - 1, 365);
    days = (days - 1) % 365;
  }
  const jm = days < 186 ? 1 + div(days, 31) : 7 + div(days - 186, 30);
  const jd = 1 + (days < 186 ? days % 31 : (days - 186) % 30);
  return [jy, jm, jd];
}

function j2g(jy: number, jm: number, jd: number): [number, number, number] {
  jy += 1595;
  let days =
    -355668 +
    365 * jy +
    div(jy, 33) * 8 +
    div((jy % 33) + 3, 4) +
    jd +
    (jm < 7 ? (jm - 1) * 31 : (jm - 7) * 30 + 186);
  let gy = 400 * div(days, 146097);
  days %= 146097;
  if (days > 36524) {
    gy += 100 * div(--days, 36524);
    days %= 36524;
    if (days >= 365) days++;
  }
  gy += 4 * div(days, 1461);
  days %= 1461;
  if (days > 365) {
    gy += div(days - 1, 365);
    days = (days - 1) % 365;
  }
  let gd = days + 1;
  const salA = [
    0,
    31,
    (gy % 4 === 0 && gy % 100 !== 0) || gy % 400 === 0 ? 29 : 28,
    31,
    30,
    31,
    30,
    31,
    31,
    30,
    31,
    30,
    31,
  ];
  let gm = 0;
  for (gm = 1; gm <= 12 && gd > salA[gm]; gm++) gd -= salA[gm];
  return [gy, gm, gd];
}

function isJalaliLeap(jy: number) {
  const [gy1, gm1, gd1] = j2g(jy, 12, 30);
  const [jy2] = g2j(gy1, gm1, gd1);
  return jy2 === jy;
}

function daysInJalaliMonth(jy: number, jm: number) {
  if (jm <= 6) return 31;
  if (jm <= 11) return 30;
  return isJalaliLeap(jy) ? 30 : 29;
}

function isoToJalali(iso: string): [number, number, number] {
  const parts = iso.split("-").map(Number);
  if (parts.length === 3 && !parts.some(Number.isNaN)) {
    return g2j(parts[0], parts[1], parts[2]);
  }
  const now = new Date();
  return g2j(now.getFullYear(), now.getMonth() + 1, now.getDate());
}

function jalaliToIso(jy: number, jm: number, jd: number): string {
  const [gy, gm, gd] = j2g(jy, jm, jd);
  return `${gy}-${String(gm).padStart(2, "0")}-${String(gd).padStart(2, "0")}`;
}

interface Props {
  value: string;
  onChange: (isoDate: string) => void;
  placeholder?: string;
  className?: string;
}

export function JalaliDatePicker({
  value,
  onChange,
  placeholder = "انتخاب تاریخ...",
  className = "",
}: Props) {
  const [open, setOpen] = useState(false);
  const [selY, selM, selD] = isoToJalali(value);
  const [viewY, setViewY] = useState(selY);
  const [viewM, setViewM] = useState(selM);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const [y, m] = isoToJalali(value);
    setViewY(y);
    setViewM(m);
  }, [value]);

  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);

  const [fgY, fgM, fgD] = j2g(viewY, viewM, 1);
  const firstDow = (new Date(fgY, fgM - 1, fgD).getDay() + 1) % 7; // Saturday = 0
  const totalDays = daysInJalaliMonth(viewY, viewM);

  const prevMonth = () => {
    if (viewM === 1) {
      setViewM(12);
      setViewY((y) => y - 1);
    } else setViewM((m) => m - 1);
  };
  const nextMonth = () => {
    if (viewM === 12) {
      setViewM(1);
      setViewY((y) => y + 1);
    } else setViewM((m) => m + 1);
  };

  const displayLabel = value
    ? `${selY}/${String(selM).padStart(2, "0")}/${String(selD).padStart(2, "0")}`
    : placeholder;

  return (
    <div ref={ref} className={`relative ${className}`}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="w-full flex items-center justify-between gap-2 rounded-xl border border-[#1f3554] bg-[#0e1b30] px-3.5 py-2 text-xs font-semibold text-slate-100 hover:border-sky-500/60 transition"
      >
        <span className="font-mono">{displayLabel}</span>
        <Calendar className="w-4 h-4 text-sky-400 shrink-0" />
      </button>

      {open && (
        <div className="absolute left-0 z-50 mt-2 w-72 rounded-2xl bg-[#0c1728] border border-[#243d61] shadow-2xl p-3.5 space-y-3">
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={prevMonth}
              className="p-1.5 rounded-lg hover:bg-[#162844] text-slate-300"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
            <div className="text-sm font-bold text-white">
              {MONTHS[viewM - 1]} {viewY}
            </div>
            <button
              type="button"
              onClick={nextMonth}
              className="p-1.5 rounded-lg hover:bg-[#162844] text-slate-300"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-bold text-sky-300/80">
            {WEEKDAYS.map((w) => (
              <div key={w} className="py-1">
                {w}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1 text-center text-xs">
            {Array.from({ length: firstDow }).map((_, i) => (
              <div key={`e-${i}`} />
            ))}
            {Array.from({ length: totalDays }).map((_, i) => {
              const d = i + 1;
              const isSelected = value && viewY === selY && viewM === selM && d === selD;
              return (
                <button
                  key={d}
                  type="button"
                  onClick={() => {
                    onChange(jalaliToIso(viewY, viewM, d));
                    setOpen(false);
                  }}
                  className={`h-8 rounded-lg font-semibold transition ${
                    isSelected
                      ? "bg-sky-500 text-white shadow"
                      : "text-slate-200 hover:bg-[#162844]"
                  }`}
                >
                  {d}
                </button>
              );
            })}
          </div>

          <div className="flex justify-between items-center pt-2 border-t border-[#182c4a]">
            <button
              type="button"
              onClick={() => {
                const now = new Date();
                const iso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
                onChange(iso);
                setOpen(false);
              }}
              className="text-xs font-bold text-sky-400 hover:text-sky-300"
            >
              امروز
            </button>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="text-xs text-slate-400 hover:text-slate-200"
            >
              بستن
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
