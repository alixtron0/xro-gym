import { Minus, Plus } from "lucide-react";

interface NumberInputProps {
  value: number;
  onChange: (val: number) => void;
  min?: number;
  max?: number;
  step?: number;
  allowNegative?: boolean;
  formatThousands?: boolean;
  showSteppers?: boolean;
  suffix?: string;
  placeholder?: string;
  className?: string;
}

function normalizeDigits(raw: string): string {
  return raw
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660));
}

export function NumberInput({
  value,
  onChange,
  min,
  max,
  step = 1,
  allowNegative = false,
  formatThousands = true,
  showSteppers = false,
  suffix,
  placeholder = "0",
  className = "",
}: NumberInputProps) {
  const clamp = (n: number) => {
    let v = n;
    if (!allowNegative && v < 0) v = 0;
    if (min !== undefined && v < min) v = min;
    if (max !== undefined && v > max) v = max;
    return v;
  };

  const handleText = (raw: string) => {
    const norm = normalizeDigits(raw).replace(/,/g, "").trim();
    if (norm === "" || (allowNegative && norm === "-")) {
      onChange(0);
      return;
    }
    const cleaned = allowNegative
      ? norm.replace(/(?!^-)[^0-9]/g, "")
      : norm.replace(/[^0-9]/g, "");
    const parsed = parseInt(cleaned, 10);
    if (!Number.isNaN(parsed)) {
      onChange(clamp(parsed));
    }
  };

  const displayValue =
    value === 0
      ? "0"
      : formatThousands
      ? value.toLocaleString("en-US")
      : String(value);

  return (
    <div
      className={`flex items-center rounded-xl border border-[#1a2e4d] bg-[#0a1424] focus-within:border-sky-500 focus-within:ring-2 focus-within:ring-sky-500/20 overflow-hidden transition ${className}`}
    >
      {showSteppers && (
        <button
          type="button"
          onClick={() => onChange(clamp(value - step))}
          className="px-2.5 py-2 bg-[#10203a] hover:bg-[#193056] text-slate-200 border-l border-[#1a2e4d] transition shrink-0"
          title="کم کردن"
        >
          <Minus className="w-3.5 h-3.5" />
        </button>
      )}
      <input
        type="text"
        inputMode="numeric"
        dir="ltr"
        value={displayValue}
        placeholder={placeholder}
        onFocus={(e) => e.currentTarget.select()}
        onChange={(e) => handleText(e.target.value)}
        className="w-full min-w-0 bg-transparent px-3 py-2 text-sm font-mono font-bold text-slate-100 text-center outline-none"
      />
      {suffix && (
        <span className="pl-2.5 pr-1 text-[11px] font-semibold text-slate-400 shrink-0 select-none">
          {suffix}
        </span>
      )}
      {showSteppers && (
        <button
          type="button"
          onClick={() => onChange(clamp(value + step))}
          className="px-2.5 py-2 bg-[#10203a] hover:bg-[#193056] text-slate-200 border-r border-[#1a2e4d] transition shrink-0"
          title="اضافه کردن"
        >
          <Plus className="w-3.5 h-3.5" />
        </button>
      )}
    </div>
  );
}
