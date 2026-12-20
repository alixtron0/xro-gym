import { useEffect, useState } from "react";
import { BookOpen, Trash2 } from "lucide-react";
import { api } from "../lib/api";
import { formatToman, offsetIsoDate, toJalaliDate, txTypeLabel } from "../lib/format";
import type { NotebookResponse, Sans, Transaction } from "../types";
import { Select, Switch } from "../components/ui/Controls";
import { JalaliDatePicker } from "../components/ui/JalaliDatePicker";

interface Props {
  sansList: Sans[];
  devMode: boolean;
  onToast: (msg: string) => void;
}

export function NotebookPage({ sansList, devMode, onToast }: Props) {
  const [date, setDate] = useState(offsetIsoDate(0));
  const [fullDetail, setFullDetail] = useState(false);
  const [onlyDebtors, setOnlyDebtors] = useState(false);
  const [sansFilter, setSansFilter] = useState("all");
  const [txTypeFilter, setTxTypeFilter] = useState("all");
  const [payMethodFilter, setPayMethodFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [data, setData] = useState<NotebookResponse | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);

  const load = () => {
    api.getNotebook(date).then(setData);
  };

  useEffect(() => {
    setConfirmDeleteId(null);
    load();
  }, [date]);

  const handleDeleteTx = async (txId: number) => {
    try {
      await api.deleteTransaction(txId, devMode);
      setConfirmDeleteId(null);
      onToast("تراکنش از دفتر حذف شد");
      load();
    } catch (err) {
      onToast(String(err));
    }
  };

  const filteredTx = (data?.transactions ?? []).filter((t) => {
    if (onlyDebtors && t.debt_created <= 0 && t.tx_type !== "debt_settlement") return false;
    if (sansFilter !== "all" && t.sans_title !== sansFilter) return false;
    if (txTypeFilter !== "all" && t.tx_type !== txTypeFilter) return false;
    if (payMethodFilter === "pos" && t.paid_pos <= 0) return false;
    if (payMethodFilter === "cash" && t.paid_cash <= 0) return false;
    if (payMethodFilter === "c2c" && t.paid_card_to_card <= 0) return false;
    if (search.trim() && !t.member_name.includes(search.trim())) return false;
    return true;
  });

  const buildLine = (t: Transaction) => {
    const parts: string[] = [];
    parts.push(`${t.member_name || "مهمان"} — ${txTypeLabel(t.tx_type)}`);
    if (t.plan_title) parts.push(`(${t.plan_title}${t.sans_title ? ` / ${t.sans_title}` : ""})`);

    const pays: string[] = [];
    if (t.paid_pos > 0) pays.push(`${formatToman(t.paid_pos)} کارتخوان`);
    if (t.paid_cash > 0) pays.push(`${formatToman(t.paid_cash)} نقدی`);
    if (t.paid_card_to_card > 0) {
      const dest = t.card_to_card_account ? ` به ${t.card_to_card_account}` : "";
      pays.push(`${formatToman(t.paid_card_to_card)} کارت‌به‌کارت${dest}`);
    }
    if (pays.length > 0) parts.push(pays.join(" + "));
    if (t.card_fee > 0) parts.push(`کارت: ${formatToman(t.card_fee)}`);
    if (t.program_fee > 0) parts.push(`برنامه: ${formatToman(t.program_fee)}`);
    if (t.discount > 0) parts.push(`تخفیف: ${formatToman(t.discount)}`);
    if (t.debt_created > 0) parts.push(`بدهکار: ${formatToman(t.debt_created)}`);
    if (t.tx_type === "debt_settlement" && t.settled_debt_origin_date) {
      parts.push(`بابت بدهی ${toJalaliDate(t.settled_debt_origin_date)}`);
    }
    if (t.note) parts.push(t.note);
    return parts.join(" • ");
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 bg-[#0c1728] border border-[#192c4a] rounded-2xl p-4">
        <div className="flex items-center gap-2.5">
          <BookOpen className="w-5 h-5 text-sky-600" />
          <div>
            <h2 className="font-extrabold text-base text-slate-100">دفتر مدیریت</h2>
            <p className="text-xs text-slate-400">تاریخ: {toJalaliDate(date)}</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {[
            [0, "امروز"],
            [1, "دیروز"],
            [2, "پریروز"],
          ].map(([ago, label]) => {
            const iso = offsetIsoDate(ago as number);
            return (
              <button
                key={String(ago)}
                onClick={() => setDate(iso)}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold transition ${
                  date === iso
                    ? "bg-sky-600 text-white"
                    : "bg-[#132440] text-slate-200 hover:bg-sky-500/200/15"
                }`}
              >
                {label}
              </button>
            );
          })}
          <JalaliDatePicker value={date} onChange={setDate} className="w-36" />
        </div>
      </div>

      {data && (
        <>
          <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
            <div className="rounded-2xl bg-sky-600 text-white p-4">
              <div className="text-xs text-sky-100">جمع دریافتی روز</div>
              <div className="text-lg font-extrabold mt-1">{formatToman(data.total_paid)}</div>
            </div>
            <div className="rounded-2xl bg-[#0c1728] border border-[#192c4a] p-4">
              <div className="text-xs text-slate-400">کارتخوان</div>
              <div className="text-base font-bold text-slate-100 mt-1">
                {formatToman(data.total_pos)}
              </div>
            </div>
            <div className="rounded-2xl bg-[#0c1728] border border-[#192c4a] p-4">
              <div className="text-xs text-slate-400">نقدی</div>
              <div className="text-base font-bold text-emerald-400 mt-1">
                {formatToman(data.total_cash)}
              </div>
            </div>
            <div className="rounded-2xl bg-[#0c1728] border border-[#192c4a] p-4">
              <div className="text-xs text-slate-400">کارت‌به‌کارت</div>
              <div className="text-base font-bold text-sky-400 mt-1">
                {formatToman(data.total_card_to_card)}
              </div>
            </div>
            <div className="rounded-2xl bg-[#0c1728] border border-rose-500/30 p-4">
              <div className="text-xs text-slate-400">بدهی امروز</div>
              <div className="text-base font-bold text-rose-400 mt-1">
                {formatToman(data.total_debt_created)}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 bg-[#0c1728] border border-[#192c4a] rounded-2xl px-4 py-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="جستجو نام عضو..."
                className="w-40 rounded-xl bg-[#0e1b30] border border-[#1f3554] px-3 py-2 text-xs text-slate-100 outline-none focus:border-sky-400"
              />
              <Select
                value={sansFilter}
                onChange={setSansFilter}
                className="w-40"
                options={[
                  { value: "all", label: "سانس: همه" },
                  ...sansList.filter((s) => s.is_active).map((s) => ({ value: s.title, label: s.title })),
                  { value: "سانس آزاد", label: "سانس آزاد" },
                ]}
              />
              <Select
                value={txTypeFilter}
                onChange={setTxTypeFilter}
                className="w-40"
                options={[
                  { value: "all", label: "نوع: همه" },
                  { value: "register", label: "ثبت‌نام جدید" },
                  { value: "renewal", label: "تمدید" },
                  { value: "debt_settlement", label: "تسویه بدهی" },
                  { value: "drop_in", label: "سانس آزاد" },
                  { value: "program_only", label: "برنامه تمرینی" },
                ]}
              />
              <Select
                value={payMethodFilter}
                onChange={setPayMethodFilter}
                className="w-40"
                options={[
                  { value: "all", label: "پرداخت: همه" },
                  { value: "pos", label: "کارتخوان" },
                  { value: "cash", label: "نقدی" },
                  { value: "c2c", label: "کارت‌به‌کارت" },
                ]}
              />
              <Switch
                checked={onlyDebtors}
                onChange={setOnlyDebtors}
                label="فقط بدهکاران"
              />
            </div>
            <Switch
              checked={fullDetail}
              onChange={setFullDetail}
              label="جزئیات کامل"
            />
          </div>

          <div className="rounded-2xl border border-sky-500/30 shadow-sm overflow-hidden bg-[#0c1728]">
            <div className="px-6 py-3 bg-[#0e1f38] border-b border-sky-500/30 flex items-center justify-between text-xs font-bold text-sky-200">
              <span>دفتر حساب روز {toJalaliDate(date)}</span>
              <span>{filteredTx.length} ردیف</span>
            </div>

            <div className="notebook-paper relative pr-10 pl-6 py-2 min-h-80">
              <div className="absolute top-0 bottom-0 right-8 w-px bg-rose-300/70" />

              {filteredTx.length === 0 ? (
                <div className="py-16 text-center text-slate-400 text-sm">
                  ردیفی برای این فیلتر وجود ندارد.
                </div>
              ) : (
                filteredTx.map((t, idx) => (
                  <div
                    key={t.id}
                    className="min-h-12 py-2.5 flex items-baseline justify-between gap-4 border-b border-[#162944]"
                  >
                    <p className="text-[15px] font-medium text-slate-100 leading-7">
                      <span className="text-sky-400 font-bold ml-2">{idx + 1}.</span>
                      {buildLine(t)}
                    </p>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-xs text-slate-400 font-mono">{t.tx_time}</span>
                      {devMode && (
                        confirmDeleteId === t.id ? (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleDeleteTx(t.id)}
                              className="px-2 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-bold transition"
                            >
                              حذف قطعی
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-2 py-1 rounded-lg bg-[#152642] hover:bg-[#1c3254] text-slate-300 text-[11px] font-bold transition"
                            >
                              لغو
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(t.id)}
                            title="حذف تراکنش (حالت Dev)"
                            className="p-1.5 rounded-lg text-rose-400/80 hover:text-rose-200 hover:bg-rose-500/20 border border-transparent hover:border-rose-500/40 transition"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )
                      )}
                    </div>
                  </div>
                ))
              )}

              {fullDetail && data.audit_logs.length > 0 && (
                <div className="mt-4 pt-3 border-t-2 border-dashed border-sky-500/30 space-y-1">
                  <div className="text-xs font-bold text-sky-300 mb-2">سایر تغییرات امروز:</div>
                  {data.audit_logs.map((a) => (
                    <div
                      key={a.id}
                      className="min-h-10 py-1.5 flex items-baseline justify-between gap-4 text-sm text-slate-200"
                    >
                      <span>• {a.description}</span>
                      <span className="text-xs text-slate-400 font-mono shrink-0">{a.log_time}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
