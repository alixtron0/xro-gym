import { useEffect, useRef, useState } from "react";
import { Check, ChevronDown } from "lucide-react";

interface SwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label?: string;
}

export function Switch({ checked, onChange, label }: SwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="inline-flex items-center gap-3 select-none group"
    >
      <span
        className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors duration-200 ${
          checked ? "bg-sky-500" : "bg-[#1b2e4b] group-hover:bg-[#243c61]"
        }`}
      >
        <span
          className={`inline-block h-5 w-5 rounded-full bg-white shadow-sm transition-transform duration-200 ${
            checked ? "-translate-x-5" : "-translate-x-0.5"
          }`}
        />
      </span>
      {label && <span className="text-sm font-medium text-slate-200">{label}</span>}
    </button>
  );
}

interface CheckboxProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label?: string;
}

export function Checkbox({ checked, onChange, label }: CheckboxProps) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="inline-flex items-center gap-2.5 select-none group text-right"
    >
      <span
        className={`w-5 h-5 rounded-md border flex items-center justify-center transition-all duration-150 ${
          checked
            ? "bg-sky-500 border-sky-400 text-white shadow-xs"
            : "bg-[#0e1b30] border-[#253e63] group-hover:border-sky-400"
        }`}
      >
        {checked && <Check className="w-3.5 h-3.5 stroke-[3]" />}
      </span>
      {label && <span className="text-sm font-medium text-slate-200">{label}</span>}
    </button>
  );
}

export interface SelectOption {
  value: string;
  label: string;
}

interface SelectProps {
  value: string;
  onChange: (value: string) => void;
  options: SelectOption[];
  placeholder?: string;
  className?: string;
}

export function Select({
  value,
  onChange,
  options,
  placeholder = "انتخاب کنید...",
  className = "",
}: SelectProps) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);

  const current = options.find((o) => o.value === value);

  return (
    <div ref={ref} className={`relative ${className}`}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="w-full flex items-center justify-between gap-2 rounded-xl border border-[#1f3554] bg-[#0e1b30] px-3.5 py-2.5 text-sm text-slate-100 hover:border-sky-500/60 focus:border-sky-400 focus:ring-2 focus:ring-sky-500/20 outline-none transition"
      >
        <span className={current ? "text-slate-100 font-medium truncate" : "text-slate-400"}>
          {current ? current.label : placeholder}
        </span>
        <ChevronDown
          className={`w-4 h-4 text-slate-400 shrink-0 transition-transform duration-150 ${
            open ? "rotate-180 text-sky-400" : ""
          }`}
        />
      </button>

      {open && (
        <div className="absolute z-40 mt-1.5 w-full max-h-60 overflow-y-auto rounded-xl bg-[#0e1b30] border border-[#243d61] shadow-2xl py-1">
          {options.map((opt) => {
            const active = opt.value === value;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => {
                  onChange(opt.value);
                  setOpen(false);
                }}
                className={`w-full px-3.5 py-2 text-right text-sm flex items-center justify-between transition ${
                  active
                    ? "bg-sky-500/20 text-sky-300 font-semibold"
                    : "text-slate-200 hover:bg-[#162844]"
                }`}
              >
                <span className="truncate">{opt.label}</span>
                {active && <Check className="w-4 h-4 text-sky-400 shrink-0" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
