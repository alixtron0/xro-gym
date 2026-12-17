import { useEffect, useState } from "react";
import { CalendarPlus, CheckCircle2, CreditCard, Play, PlusCircle, Trash2 } from "lucide-react";
import { api } from "../lib/api";
import { formatToman, toJalaliDate } from "../lib/format";
import type { BankCard, Member, Plan, Sans, SettingsMap, Subscription } from "../types";
import { Checkbox, Select } from "./ui/Controls";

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
  const isFirstEver = subs.filter((s) => s.sub_type !== "program_only").length === 0;
  const subType = programOnly ? "program_only" : isFirstEver ? "new" : "renewal";

  const selectedPlan = filteredPlans.find((p) => p.id === planId);
  const planPrice = programOnly ? 0 : selectedPlan?.price ?? 0;
  const cardFee = includeCard ? settings.prices.card_price : 0;
  const progFee = includeProgram || programOnly ? settings.prices.program_price : 0;
  const finalTotal = Math.max(0, planPrice + cardFee + progFee - discount);
  const paidTotal = paidPos + paidCash + paidC2c;
  const debt = Math.max(0, finalTotal - paidTotal);

  const submitSub = async (e: React.FormEvent) => {
    e.preventDefault();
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
      await loadSubs();
      onRefresh();
    } catch (err) {
      onToast(String(err));
    }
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
        <div className="rounded-2xl border border-sky-500/30 bg-[#0e1f38] p-4 space-y-3">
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
            <div className="pt-3 border-t border-sky-500/25 flex flex-wrap items-end gap-2">
              <div>
                <label className="block text-xs text-slate-400 mb-1">تغییر روز</label>
                <input
                  type="number"
                  value={addDays}
                  onChange={(e) => setAddDays(Number(e.target.value) || 0)}
                  className="w-24 rounded-xl border border-[#1a2e4d] bg-[#0c1728] px-2.5 py-1.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">تغییر جلسه</label>
                <input
                  type="number"
                  value={addSessions}
                  onChange={(e) => setAddSessions(Number(e.target.value) || 0)}
                  className="w-24 rounded-xl border border-[#1a2e4d] bg-[#0c1728] px-2.5 py-1.5 text-sm"
                />
              </div>
              <input
                value={editReason}
                onChange={(e) => setEditReason(e.target.value)}
                placeholder="توضیح (اختیاری)"
                className="flex-1 min-w-40 rounded-xl border border-[#1a2e4d] bg-[#0c1728] px-3 py-1.5 text-sm"
              />
              <button
                onClick={submitEdit}
                className="px-4 py-1.5 rounded-xl bg-sky-600 text-white text-sm font-semibold"
              >
                ذخیره
              </button>
            </div>
          )}
        </div>
      )}

      {reservedSubs.length > 0 && (
        <div className="space-y-2">
          <div className="text-xs font-bold text-slate-400">اشتراک‌های رزرو</div>
          {reservedSubs.map((r) => (
            <div
              key={r.id}
              className="rounded-xl border border-amber-500/30 bg-amber-500/150/15 p-3 flex flex-wrap items-center justify-between gap-2 text-sm"
            >
              <div>
                <span className="font-bold text-slate-100">{r.plan_title}</span>
                <span className="text-xs text-slate-300 mr-2">
                  ({r.sans_title} • {r.total_sessions} جلسه)
                </span>
              </div>
              <button
                onClick={async () => {
                  await api.activateSubscriptionNow(r.id);
                  onToast("اشتراک رزرو همین الان فعال شد");
                  await loadSubs();
                  onRefresh();
                }}
                className="px-3 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold flex items-center gap-1"
              >
                <Play className="w-3.5 h-3.5" />
                فعال‌سازی همین الان
              </button>
            </div>
          ))}
        </div>
      )}

      {settleSub && (
        <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/150/15 p-4 space-y-3">
          <div className="font-bold text-emerald-200 text-sm flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4" />
            <span>
              تسویه بدهی {formatToman(settleSub.debt_amount)} (تاریخ {toJalaliDate(settleSub.start_date)})
            </span>
          </div>
          <div className="grid grid-cols-3 gap-2">
            <input
              type="number"
              value={sPos}
              onChange={(e) => setSPos(Number(e.target.value) || 0)}
              placeholder="کارتخوان"
              className="rounded-xl border border-emerald-500/30 bg-[#0c1728] px-3 py-2 text-sm"
            />
            <input
              type="number"
              value={sCash}
              onChange={(e) => setSCash(Number(e.target.value) || 0)}
              placeholder="نقدی"
              className="rounded-xl border border-emerald-500/30 bg-[#0c1728] px-3 py-2 text-sm"
            />
            <input
              type="number"
              value={sC2c}
              onChange={(e) => setSC2c(Number(e.target.value) || 0)}
              placeholder="کارت‌به‌کارت"
              className="rounded-xl border border-emerald-500/30 bg-[#0c1728] px-3 py-2 text-sm"
            />
          </div>
          {sC2c > 0 && bankCards.length > 0 && (
            <Select
              value={sC2cAccount}
              onChange={setSC2cAccount}
              options={bankCards.map((c) => ({ value: c.name, label: `کارت‌به‌کارت به: ${c.name}` }))}
            />
          )}
          <div className="flex gap-2">
            <button
              onClick={submitSettle}
              className="px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold"
            >
              ثبت تسویه
            </button>
            <button
              onClick={() => setSettleSub(null)}
              className="px-3 py-2 rounded-xl bg-[#0c1728] border border-[#1a2e4d] text-xs"
            >
              انصراف
            </button>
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

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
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

        <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5">
          <div>
            <label className="block text-xs text-slate-400 mb-1">کارتخوان</label>
            <input
              type="number"
              value={paidPos}
              onChange={(e) => setPaidPos(Number(e.target.value) || 0)}
              className="w-full rounded-xl border border-[#1a2e4d] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-400 mb-1">نقدی</label>
            <input
              type="number"
              value={paidCash}
              onChange={(e) => setPaidCash(Number(e.target.value) || 0)}
              className="w-full rounded-xl border border-[#1a2e4d] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-400 mb-1">کارت‌به‌کارت</label>
            <input
              type="number"
              value={paidC2c}
              onChange={(e) => setPaidC2c(Number(e.target.value) || 0)}
              className="w-full rounded-xl border border-[#1a2e4d] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-400 mb-1">تخفیف</label>
            <input
              type="number"
              value={discount}
              onChange={(e) => setDiscount(Number(e.target.value) || 0)}
              className="w-full rounded-xl border border-[#1a2e4d] px-3 py-2 text-sm"
            />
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
      </form>
    </div>
  );
}
