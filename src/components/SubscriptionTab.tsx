import { useEffect, useState } from "react";
import { CalendarPlus, CheckCircle2, CreditCard, Play, PlusCircle, Trash2 } from "lucide-react";
import { api } from "../lib/api";
import { formatToman, toJalaliDate } from "../lib/format";
import type { BankCard, Member, Plan, Sans, SettingsMap, Subscription } from "../types";
import { Checkbox, Select } from "./ui/Controls";
import { NumberInput } from "./ui/NumberInput";

interface Props {
  member: Member;
  devMode?: boolean;
  sansList: Sans[];
  plans: Plan[];
  bankCards: BankCard[];
  settings: SettingsMap;
  onRefresh: () => void;
  onToast: (msg: string) => void;
}

export function SubscriptionTab({
  member,
  devMode = false,
  sansList,
  plans,
  bankCards,
  settings,
  onRefresh,
  onToast,
}: Props) {
  const [subs, setSubs] = useState<Subscription[]>([]);
  const allowedSans = sansList.filter(
    (s) => s.is_active && (s.allowed_gender === "both" || s.allowed_gender === member.gender)
  );
  const [sansId, setSansId] = useState<number>(allowedSans[0]?.id ?? 0);
  const filteredPlans = plans.filter((p) => p.is_active && p.sans_id === sansId);
  const [planId, setPlanId] = useState<number | null>(filteredPlans[0]?.id ?? null);
  const [programOnly, setProgramOnly] = useState(false);
  const [includeCard, setIncludeCard] = useState(false);
  const [includeProgram, setIncludeProgram] = useState(false);
  const [discount, setDiscount] = useState(0);
  const [paidPos, setPaidPos] = useState(0);
  const [paidCash, setPaidCash] = useState(0);
  const [paidC2c, setPaidC2c] = useState(0);
  const [c2cAccount, setC2cAccount] = useState(bankCards[0]?.name ?? "");
  const [note, setNote] = useState("");

  const [editSubId, setEditSubId] = useState<number | null>(null);
  const [addDays, setAddDays] = useState(0);
  const [addSessions, setAddSessions] = useState(0);
  const [editReason, setEditReason] = useState("");

  const [settleSub, setSettleSub] = useState<Subscription | null>(null);
  const [confirmReserveOpen, setConfirmReserveOpen] = useState(false);
  const [confirmHighDebtOpen, setConfirmHighDebtOpen] = useState(false);
  const [sPos, setSPos] = useState(0);
  const [sCash, setSCash] = useState(0);
  const [sC2c, setSC2c] = useState(0);
  const [sC2cAccount, setSC2cAccount] = useState(bankCards[0]?.name ?? "");

  const loadSubs = async () => {
    setSubs(await api.getMemberSubscriptions(member.id));
  };

  useEffect(() => {
    loadSubs();
  }, [member.id]);

  useEffect(() => {
    const fp = plans.filter((p) => p.is_active && p.sans_id === sansId);
    setPlanId(fp[0]?.id ?? null);
  }, [sansId, plans]);

  const activeSub = subs.find((s) => s.status === "active" && s.sub_type !== "program_only");
  const reservedSubs = subs.filter((s) => s.status === "reserved");
  const otherDebtorSubs = subs.filter(
    (s) => s.debt_amount > 0 && s.id !== activeSub?.id
  );
  const isFirstEver = subs.filter((s) => s.sub_type !== "program_only").length === 0;
  const subType = programOnly ? "program_only" : isFirstEver ? "new" : "renewal";

  const selectedPlan = filteredPlans.find((p) => p.id === planId);
  const planPrice = programOnly ? 0 : selectedPlan?.price ?? 0;
  const cardFee = includeCard ? settings.prices.card_price : 0;
  const progFee = includeProgram || programOnly ? settings.prices.program_price : 0;
  const finalTotal = Math.max(0, planPrice + cardFee + progFee - discount);
  const paidTotal = paidPos + paidCash + paidC2c;
  const debt = Math.max(0, finalTotal - paidTotal);

  const doRegisterSub = async () => {
    try {
      const created = await api.registerSubscription({
        member_id: member.id,
        sans_id: sansId,
        plan_id: programOnly ? null : planId,
        sub_type: subType,
        include_card_fee: includeCard,
        include_program_fee: includeProgram,
        discount,
        paid_pos: paidPos,
        paid_cash: paidCash,
        paid_card_to_card: paidC2c,
        card_to_card_account: paidC2c > 0 ? c2cAccount : "",
        note,
        operator_name: "اپراتور",
        dev_mode: devMode,
      });
      onToast(
        created.status === "reserved"
          ? "اشتراک جدید به صورت رزرو ثبت شد"
          : "اشتراک با موفقیت ثبت شد"
      );
      setPaidPos(0);
      setPaidCash(0);
      setPaidC2c(0);
      setDiscount(0);
      setNote("");
      setConfirmReserveOpen(false);
      setConfirmHighDebtOpen(false);
      await loadSubs();
      onRefresh();
    } catch (err) {
      onToast(String(err));
    }
  };

  const todayIso = new Date().toISOString().slice(0, 10);
  const willBeReserved =
    !programOnly &&
    Boolean(activeSub && activeSub.remaining_sessions > 0 && activeSub.end_date >= todayIso);
  const isHighDebt = !devMode && !member.is_dev && finalTotal > 0 && debt > finalTotal * 0.5;
  const debtPercent = finalTotal > 0 ? Math.round((debt / finalTotal) * 100) : 0;

  const submitSub = async (e: React.FormEvent) => {
    e.preventDefault();
    if (willBeReserved && activeSub) {
      if (activeSub.debt_amount > 0) {
        onToast("ابتدا بدهی اشتراک فعال فعلی را تسویه کنید، سپس اشتراک رزرو ثبت کنید");
        return;
      }
      if (reservedSubs.length >= 1) {
        onToast("این عضو هم‌اکنون ۱ اشتراک رزرو دارد (حداکثر ۱ رزرو مجاز است)");
        return;
      }
      setConfirmReserveOpen(true);
      return;
    }
    if (isHighDebt) {
      setConfirmHighDebtOpen(true);
      return;
    }
    await doRegisterSub();
  };

  const submitEdit = async () => {
    if (!editSubId) return;
    await api.editSubscription(editSubId, addDays, addSessions, "اپراتور", editReason);
    onToast("تغییرات اشتراک ذخیره شد");
    setEditSubId(null);
    setAddDays(0);
    setAddSessions(0);
    setEditReason("");
    await loadSubs();
    onRefresh();
  };

  const submitSettle = async () => {
    if (!settleSub) return;
    await api.settleDebt({
      subscription_id: settleSub.id,
      member_id: member.id,
      paid_pos: sPos,
      paid_cash: sCash,
      paid_card_to_card: sC2c,
      card_to_card_account: sC2c > 0 ? sC2cAccount : "",
      note: "تسویه بدهی",
      operator_name: "اپراتور",
      dev_mode: devMode,
    });
    onToast("تسویه بدهی ثبت شد");
    setSettleSub(null);
    await loadSubs();
    onRefresh();
  };

  return (
    <div className="space-y-5">
      {(devMode || member.is_dev) && (
        <div className="rounded-xl bg-indigo-500/15 border border-indigo-400/40 px-4 py-2.5 text-xs font-bold text-indigo-200">
          حالت Dev فعال است — هیچ مبلغی در بخش مالی و دفتر مدیریت ثبت نمی‌شود.
        </div>
      )}
      {activeSub && (
        <div data-tour="sub-active-card" className="rounded-2xl border border-sky-500/30 bg-[#0e1f38] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="text-[11px] font-bold text-sky-400 bg-sky-500/20 px-2.5 py-0.5 rounded-full">
                اشتراک فعال فعلی
              </span>
              <h4 className="font-extrabold text-slate-100 mt-1">
                {activeSub.plan_title}{" "}
                <span className="text-sky-400 font-semibold">({activeSub.sans_title})</span>
              </h4>
            </div>
            <div className="flex gap-2 text-xs">
              <button
                onClick={() => setEditSubId(editSubId === activeSub.id ? null : activeSub.id)}
                className="px-3 py-1.5 rounded-xl bg-[#0c1728] border border-[#1a2e4d] hover:bg-[#0a1424] text-slate-200 font-semibold flex items-center gap-1"
              >
                <CalendarPlus className="w-3.5 h-3.5" />
                ویرایش روز/جلسه
              </button>
              {activeSub.debt_amount > 0 && (
                <button
                  onClick={() => {
                    setSettleSub(activeSub);
                    setSPos(activeSub.debt_amount);
                    setSCash(0);
                    setSC2c(0);
                  }}
                  className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold flex items-center gap-1"
                >
                  <CreditCard className="w-3.5 h-3.5" />
                  تسویه بدهی ({formatToman(activeSub.debt_amount)})
                </button>
              )}
              <button
                onClick={async () => {
                  if (!confirm("این اشتراک حذف شود؟")) return;
                  await api.deleteSubscription(activeSub.id);
                  onToast("اشتراک حذف شد");
                  await loadSubs();
                  onRefresh();
                }}
                className="p-1.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-400"
                title="حذف اشتراک"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="flex flex-wrap gap-5 text-xs text-slate-300">
            <span>شروع: {toJalaliDate(activeSub.start_date)}</span>
            <span>پایان: {toJalaliDate(activeSub.end_date)}</span>
            <span>
              جلسات باقی‌مانده:{" "}
              <strong className="text-sky-200 text-sm">{activeSub.remaining_sessions}</strong> از{" "}
              {activeSub.total_sessions}
            </span>
          </div>

          {editSubId === activeSub.id && (
            <div className="pt-3 border-t border-sky-500/25 grid grid-cols-1 md:grid-cols-12 items-end gap-2.5">
              <div className="md:col-span-3">
                <label className="block text-xs text-slate-300 font-semibold mb-1">
                  تغییر روز (مثبت یا منفی)
                </label>
                <NumberInput
                  value={addDays}
                  onChange={setAddDays}
                  allowNegative
                  formatThousands={false}
                  showSteppers
                  suffix="روز"
                />
              </div>
              <div className="md:col-span-3">
                <label className="block text-xs text-slate-300 font-semibold mb-1">
                  تغییر جلسه (مثبت یا منفی)
                </label>
                <NumberInput
                  value={addSessions}
                  onChange={setAddSessions}
                  allowNegative
                  formatThousands={false}
                  showSteppers
                  suffix="جلسه"
                />
              </div>
              <div className="md:col-span-4">
                <label className="block text-xs text-slate-400 mb-1">توضیح (اختیاری)</label>
                <input
                  value={editReason}
                  onChange={(e) => setEditReason(e.target.value)}
                  placeholder="دلیل تغییر..."
                  className="w-full rounded-xl border border-[#1a2e4d] bg-[#0a1424] px-3 py-2 text-sm outline-none focus:border-sky-500"
                />
              </div>
              <div className="md:col-span-2">
                <button
                  onClick={submitEdit}
                  className="w-full py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-bold transition"
                >
                  ذخیره
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {reservedSubs.length > 0 && (
        <div className="rounded-2xl border border-amber-500/35 bg-amber-500/10 p-4 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-extrabold text-amber-300">
              اشتراک‌های رزرو ({reservedSubs.length}) — پس از پایان اشتراک فعلی خودکار فعال می‌شوند
            </span>
          </div>
          {reservedSubs.map((r) => (
            <div
              key={r.id}
              className="rounded-xl border border-amber-500/25 bg-[#0c1728]/90 p-3.5 flex flex-wrap items-center justify-between gap-3 text-sm"
            >
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="font-extrabold text-slate-100">{r.plan_title}</span>
                  <span className="px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 text-[11px] font-bold">
                    رزرو
                  </span>
                </div>
                <div className="text-xs text-slate-300 flex flex-wrap gap-3">
                  <span>سانس: {r.sans_title}</span>
                  <span>تعداد جلسه: {r.total_sessions}</span>
                  <span>ثبت: {toJalaliDate(r.start_date)}</span>
                  {r.debt_amount > 0 && (
                    <span className="text-rose-400 font-bold">
                      بدهی: {formatToman(r.debt_amount)}
                    </span>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-2">
                {r.debt_amount > 0 && (
                  <button
                    onClick={() => {
                      setSettleSub(r);
                      setSPos(r.debt_amount);
                      setSCash(0);
                      setSC2c(0);
                    }}
                    className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
                  >
                    تسویه بدهی
                  </button>
                )}
                <button
                  onClick={async () => {
                    await api.activateSubscriptionNow(r.id);
                    onToast("اشتراک رزرو همین الان فعال شد");
                    await loadSubs();
                    onRefresh();
                  }}
                  className="px-3.5 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold flex items-center gap-1"
                >
                  <Play className="w-3.5 h-3.5" />
                  فعال‌سازی همین الان
                </button>
                <button
                  onClick={async () => {
                    if (!confirm("این اشتراک رزرو حذف شود؟")) return;
                    await api.deleteSubscription(r.id);
                    onToast("اشتراک رزرو حذف شد");
                    await loadSubs();
                    onRefresh();
                  }}
                  className="px-3 py-1.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-500/35 text-xs font-bold flex items-center gap-1"
                  title="حذف رزرو"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  حذف رزرو
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {otherDebtorSubs.filter((d) => d.status !== "reserved").length > 0 && (
        <div className="rounded-2xl border border-rose-500/35 bg-rose-500/10 p-3.5 space-y-2">
          <div className="text-xs font-extrabold text-rose-300">بدهی‌های قبلی تسویه‌نشده</div>
          {otherDebtorSubs
            .filter((d) => d.status !== "reserved")
            .map((d) => (
              <div
                key={d.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#0c1728]/90 border border-rose-500/25 px-3.5 py-2.5 text-xs"
              >
                <span className="text-slate-200">
                  <strong>{d.plan_title}</strong> ({toJalaliDate(d.start_date)}) — بدهی:{" "}
                  <strong className="text-rose-400">{formatToman(d.debt_amount)}</strong>
                </span>
                <button
                  onClick={() => {
                    setSettleSub(d);
                    setSPos(d.debt_amount);
                    setSCash(0);
                    setSC2c(0);
                  }}
                  className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
                >
                  تسویه این بدهی
                </button>
              </div>
            ))}
        </div>
      )}

      {settleSub && (
        <div className="rounded-2xl border border-emerald-500/40 bg-emerald-500/10 p-4 space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="font-extrabold text-emerald-200 text-sm flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-400" />
              <span>
                تسویه بدهی {formatToman(settleSub.debt_amount)} — {settleSub.plan_title} ({toJalaliDate(settleSub.start_date)})
              </span>
            </div>
            <div className="flex gap-1.5 text-xs">
              <button
                type="button"
                onClick={() => {
                  setSPos(settleSub.debt_amount);
                  setSCash(0);
                  setSC2c(0);
                }}
                className="px-2.5 py-1 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 text-sky-200 font-bold"
              >
                همه کارتخوان
              </button>
              <button
                type="button"
                onClick={() => {
                  setSPos(0);
                  setSCash(settleSub.debt_amount);
                  setSC2c(0);
                }}
                className="px-2.5 py-1 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-200 font-bold"
              >
                همه نقدی
              </button>
              <button
                type="button"
                onClick={() => {
                  setSPos(0);
                  setSCash(0);
                  setSC2c(settleSub.debt_amount);
                }}
                className="px-2.5 py-1 rounded-lg bg-indigo-500/20 hover:bg-indigo-500/30 text-indigo-200 font-bold"
              >
                همه کارت‌به‌کارت
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
            <div>
              <label className="block text-xs text-slate-300 font-semibold mb-1">کارتخوان</label>
              <NumberInput value={sPos} onChange={setSPos} suffix="ت" />
            </div>
            <div>
              <label className="block text-xs text-slate-300 font-semibold mb-1">نقدی</label>
              <NumberInput value={sCash} onChange={setSCash} suffix="ت" />
            </div>
            <div>
              <label className="block text-xs text-slate-300 font-semibold mb-1">کارت‌به‌کارت</label>
              <NumberInput value={sC2c} onChange={setSC2c} suffix="ت" />
            </div>
          </div>

          {sC2c > 0 && bankCards.length > 0 && (
            <Select
              value={sC2cAccount}
              onChange={setSC2cAccount}
              options={bankCards.map((c) => ({ value: c.name, label: `کارت‌به‌کارت به: ${c.name}` }))}
            />
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
            <div className="flex gap-4">
              <span className="text-emerald-300 font-bold">
                مبلغ تسویه: {formatToman(sPos + sCash + sC2c)}
              </span>
              <span className="text-slate-300">
                مانده بدهی پس از تسویه:{" "}
                <strong className="text-amber-300">
                  {formatToman(Math.max(0, settleSub.debt_amount - (sPos + sCash + sC2c)))}
                </strong>
              </span>
            </div>
            <div className="flex gap-2">
              <button
                onClick={submitSettle}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
              >
                ثبت نهایی تسویه
              </button>
              <button
                onClick={() => setSettleSub(null)}
                className="px-3.5 py-2 rounded-xl bg-[#0c1728] border border-[#1a2e4d] text-slate-300 text-xs font-semibold"
              >
                انصراف
              </button>
            </div>
          </div>
        </div>
      )}

      <form
        onSubmit={submitSub}
        className="rounded-2xl border border-[#1a2e4d] bg-[#0c1728] p-4 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="font-bold text-slate-100 text-sm flex items-center gap-2">
            <PlusCircle className="w-4 h-4 text-sky-600" />
            <span>
              {programOnly
                ? "ثبت برنامه تمرینی جدید"
                : isFirstEver
                ? "ثبت اشتراک جدید"
                : "تمدید اشتراک"}
            </span>
          </h4>
          <Checkbox
            checked={programOnly}
            onChange={setProgramOnly}
            label="فقط برنامه تمرینی"
          />
        </div>

        <div data-tour="sub-form-plan" className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1.5">سانس</label>
            <Select
              value={String(sansId)}
              onChange={(v) => setSansId(Number(v))}
              options={allowedSans.map((s) => ({
                value: String(s.id),
                label: `${s.title} (${s.start_time} تا ${s.end_time})`,
              }))}
            />
          </div>
          {!programOnly && (
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">شهریه</label>
              <Select
                value={String(planId ?? "")}
                onChange={(v) => setPlanId(Number(v))}
                options={filteredPlans.map((p) => ({
                  value: String(p.id),
                  label: `${p.title} — ${p.session_count} جلسه — ${formatToman(p.price)}`,
                }))}
              />
            </div>
          )}
        </div>

        <div className="flex flex-wrap gap-5">
          <Checkbox
            checked={includeCard}
            onChange={setIncludeCard}
            label={`هزینه کارت (${formatToman(settings.prices.card_price)})`}
          />
          {!programOnly && (
            <Checkbox
              checked={includeProgram}
              onChange={setIncludeProgram}
              label={`هزینه برنامه (${formatToman(settings.prices.program_price)})`}
            />
          )}
        </div>

        <div data-tour="sub-form-pay" className="space-y-3">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5">
          <div>
            <label className="block text-xs text-slate-300 font-semibold mb-1">کارتخوان</label>
            <NumberInput value={paidPos} onChange={setPaidPos} suffix="ت" />
          </div>
          <div>
            <label className="block text-xs text-slate-300 font-semibold mb-1">نقدی</label>
            <NumberInput value={paidCash} onChange={setPaidCash} suffix="ت" />
          </div>
          <div>
            <label className="block text-xs text-slate-300 font-semibold mb-1">کارت‌به‌کارت</label>
            <NumberInput value={paidC2c} onChange={setPaidC2c} suffix="ت" />
          </div>
          <div>
            <label className="block text-xs text-slate-300 font-semibold mb-1">تخفیف</label>
            <NumberInput value={discount} onChange={setDiscount} suffix="ت" />
          </div>
        </div>

        {paidC2c > 0 && bankCards.length > 0 && (
          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1.5">
              کارت‌به‌کارت به کدام کارت؟
            </label>
            <Select
              value={c2cAccount}
              onChange={setC2cAccount}
              options={bankCards.map((c) => ({ value: c.name, label: c.name }))}
            />
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[#0a1424] border border-[#192c4a] px-4 py-3 text-sm">
          <div className="flex flex-wrap gap-4">
            <span>
              کل: <strong className="text-slate-100">{formatToman(finalTotal)}</strong>
            </span>
            <span>
              پرداختی: <strong className="text-emerald-400">{formatToman(paidTotal)}</strong>
            </span>
            <span>
              بدهکار:{" "}
              <strong className={debt > 0 ? "text-rose-400" : "text-slate-400"}>
                {formatToman(debt)}
              </strong>
            </span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => {
                setPaidPos(finalTotal);
                setPaidCash(0);
                setPaidC2c(0);
              }}
              className="px-2.5 py-1.5 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 text-xs font-bold"
            >
              همه کارتخوان
            </button>
            <button
              type="button"
              onClick={() => {
                setPaidPos(0);
                setPaidCash(finalTotal);
                setPaidC2c(0);
              }}
              className="px-2.5 py-1.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 text-xs font-bold"
            >
              همه نقدی
            </button>
            <button
              type="button"
              onClick={() => {
                setPaidPos(0);
                setPaidCash(0);
                setPaidC2c(finalTotal);
              }}
              className="px-2.5 py-1.5 rounded-xl bg-indigo-500/15 hover:bg-indigo-500/25 text-indigo-300 text-xs font-bold"
            >
              همه کارت‌به‌کارت
            </button>
            <button
              type="submit"
              className="px-5 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-bold text-sm"
            >
              ثبت نهایی
            </button>
          </div>
        </div>
        </div>
      </form>

      {confirmReserveOpen && activeSub && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/75 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl bg-[#0c1728] border border-amber-500/45 shadow-2xl p-5 space-y-4">
            <h3 className="font-extrabold text-base text-amber-300">
              تأیید ثبت اشتراک به‌صورت رزرو
            </h3>
            <p className="text-sm text-slate-200 leading-relaxed">
              این عضو هم‌اکنون اشتراک فعال{" "}
              <strong className="text-white">«{activeSub.plan_title}»</strong> با{" "}
              <strong className="text-sky-300">{activeSub.remaining_sessions} جلسه</strong> باقی‌مانده
              تا تاریخ <strong className="text-sky-300">{toJalaliDate(activeSub.end_date)}</strong>{" "}
              دارد.
              <br />
              اشتراک جدید (<strong>{selectedPlan?.title}</strong>) به‌صورت{" "}
              <strong className="text-amber-300">رزرو</strong> ثبت می‌شود و پس از اتمام اشتراک فعلی
              به‌طور خودکار فعال خواهد شد.
            </p>
            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  if (isHighDebt) {
                    setConfirmReserveOpen(false);
                    setConfirmHighDebtOpen(true);
                  } else {
                    doRegisterSub();
                  }
                }}
                className="flex-1 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold text-sm"
              >
                بله، ثبت به‌عنوان رزرو
              </button>
              <button
                type="button"
                onClick={() => setConfirmReserveOpen(false)}
                className="px-4 py-2.5 rounded-xl bg-[#132440] hover:bg-[#1c3359] text-slate-200 font-bold text-sm"
              >
                انصراف
              </button>
            </div>
          </div>
        </div>
      )}

      {confirmHighDebtOpen && (
        <div className="fixed inset-0 z-[75] flex items-center justify-center bg-black/75 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl bg-[#0c1728] border border-rose-500/50 shadow-2xl p-5 space-y-4">
            <h3 className="font-extrabold text-base text-rose-400">
              {debt >= finalTotal
                ? "هشدار: ثبت اشتراک به‌صورت ۱۰۰٪ بدهکار"
                : `هشدار: مبلغ بدهی بیش از ۵۰٪ کل شهریه است (${debtPercent}٪)`}
            </h3>
            <p className="text-sm text-slate-200 leading-relaxed">
              {debt >= finalTotal ? (
                <>
                  هیچ مبلغی دریافت نشده و کل مبلغ{" "}
                  <strong className="text-rose-300">{formatToman(debt)}</strong> به‌عنوان بدهی ثبت
                  خواهد شد.
                </>
              ) : (
                <>
                  از کل مبلغ <strong className="text-white">{formatToman(finalTotal)}</strong> فقط{" "}
                  <strong className="text-emerald-300">{formatToman(paidTotal)}</strong> پرداخت شده و{" "}
                  <strong className="text-rose-300">
                    {formatToman(debt)} ({debtPercent}٪)
                  </strong>{" "}
                  بدهکار باقی می‌ماند.
                </>
              )}
              <br />
              آیا از ثبت این اشتراک با این میزان بدهی مطمئن هستید؟
            </p>
            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={doRegisterSub}
                className="flex-1 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-sm"
              >
                تأیید و ثبت بدهی
              </button>
              <button
                type="button"
                onClick={() => setConfirmHighDebtOpen(false)}
                className="px-4 py-2.5 rounded-xl bg-[#132440] hover:bg-[#1c3359] text-slate-200 font-bold text-sm"
              >
                انصراف و اصلاح پرداخت
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
