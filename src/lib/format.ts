export function formatToman(amount: number | null | undefined): string {
  const n = Math.round(amount ?? 0);
  return `${n.toLocaleString("fa-IR")} تومان`;
}

export function toJalaliDate(isoDate?: string | null): string {
  if (!isoDate) return "—";
  const d = new Date(isoDate.length === 10 ? `${isoDate}T12:00:00` : isoDate);
  if (Number.isNaN(d.getTime())) return isoDate;
  return new Intl.DateTimeFormat("fa-IR-u-ca-persian", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d);
}

export function offsetIsoDate(daysAgo: number): string {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function txTypeLabel(txType: string): string {
  switch (txType) {
    case "register":
      return "ثبت‌نام جدید";
    case "renewal":
      return "تمدید اشتراک";
    case "program_only":
      return "برنامه تمرینی";
    case "debt_settlement":
      return "تسویه بدهی";
    case "drop_in":
      return "سانس آزاد";
    case "buffet":
      return "بوفه";
    case "buffet_settlement":
      return "تسویه بوفه";
    default:
      return txType;
  }
}
