import { useEffect, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import {
  AlertTriangle,
  ArrowLeftRight,
  Coffee,
  CreditCard,
  Fingerprint,
  History,
  LogIn,
  LogOut,
  Minus,
  Radio,
  Receipt,
  Trash2,
  User,
  X,
} from "lucide-react";
import { api } from "../lib/api";
import { isTutorialActive } from "../lib/tutorialSandbox";
import { formatToman, toJalaliDate, txTypeLabel } from "../lib/format";
import type {
  BankCard,
  BuffetOrder,
  CheckinRow,
  FingerprintInfo,
  Locker,
  Member,
  Plan,
  Sans,
  SettingsMap,
  Transaction,
} from "../types";
import { SubscriptionTab } from "./SubscriptionTab";
import { Checkbox, Select } from "./ui/Controls";
import { JalaliDatePicker } from "./ui/JalaliDatePicker";
import { NumberInput } from "./ui/NumberInput";

interface Props {
  memberId: number | null;
  prefillCardNumber?: number | null;
  alertReason?: string | null;
  initialTab?: "info" | "subs" | "checkins" | "tx";
  devMode?: boolean;
  activeCheckinId?: number | null;
  activeLockerNumber?: number | null;
  sansList: Sans[];
  plans: Plan[];
  bankCards: BankCard[];
  settings: SettingsMap;
  onCardCaptureChange: (capturing: boolean) => void;
  onMinimize: (label: string) => void;
  onClose: () => void;
  onSaved: () => void;
  onToast: (msg: string) => void;
}

export function MemberProfileModal({
  memberId,
  prefillCardNumber,
  alertReason,
  initialTab = "info",
  devMode = false,
  activeCheckinId,
  activeLockerNumber,
  sansList,
  plans,
  bankCards,
  settings,
  onCardCaptureChange,
  onMinimize,
  onClose,
  onSaved,
  onToast,
}: Props) {
  const [tab, setTab] = useState<"info" | "subs" | "checkins" | "tx">(initialTab);
  const [member, setMember] = useState<Member | null>(null);
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [fatherName, setFatherName] = useState("");
  const [nationalCode, setNationalCode] = useState("");
  const [mobile, setMobile] = useState("");
  const [homePhone, setHomePhone] = useState("");
  const [gender, setGender] = useState("male");
  const [birthDate, setBirthDate] = useState("");
  const [notes, setNotes] = useState("");
  const [isBlocked, setIsBlocked] = useState(false);
  const [isDev, setIsDev] = useState(!memberId && devMode);
  const [cardNumber, setCardNumber] = useState<number | null>(prefillCardNumber ?? null);
  const [waitingForCard, setWaitingForCard] = useState(false);
  const [waitingForFinger, setWaitingForFinger] = useState(false);
  const [fingerprints, setFingerprints] = useState<FingerprintInfo[]>([]);
  const [buffetOrders, setBuffetOrders] = useState<BuffetOrder[]>([]);
  const [settleBuffet, setSettleBuffet] = useState<BuffetOrder | null>(null);
  const [bPos, setBPos] = useState(0);
  const [bCash, setBCash] = useState(0);
  const [bC2c, setBC2c] = useState(0);
  const [bC2cAcc, setBC2cAcc] = useState(bankCards[0]?.name ?? "");
  const [checkins, setCheckins] = useState<CheckinRow[]>([]);
  const [txs, setTxs] = useState<Transaction[]>([]);
  const [saving, setSaving] = useState(false);
  const [switchLockerOpen, setSwitchLockerOpen] = useState(false);
  const [freeLockers, setFreeLockers] = useState<Locker[]>([]);
  const [switchingLocker, setSwitchingLocker] = useState(false);

  const loadMember = async (id: number) => {
    const [m, fps, bOrders] = await Promise.all([
      api.getMemberDetail(id),
      api.listMemberFingerprints(id),
      api.listMemberBuffetOrders(id),
    ]);
    setMember(m);
    setFingerprints(fps);
    setBuffetOrders(bOrders);
    setFirstName(m.first_name);
    setLastName(m.last_name);
    setFatherName(m.father_name ?? "");
    setNationalCode(m.national_code);
    setMobile(m.mobile);
    setHomePhone(m.home_phone);
    setGender(m.gender);
    setBirthDate(m.birth_date);
    setNotes(m.notes);
    setIsBlocked(m.is_blocked);
    setIsDev(Boolean(m.is_dev));
    setCardNumber(m.card_number ?? null);
  };

  useEffect(() => {
    if (memberId) loadMember(memberId);
  }, [memberId]);

  useEffect(() => {
    onCardCaptureChange(waitingForCard);
    if (!waitingForCard) return;
    const unlisten = listen<{ card_or_finger_id: number; auth_type: string }>(
      "sensor-scan",
      async (ev) => {
        if (ev.payload.auth_type === "card") {
          const num = ev.payload.card_or_finger_id;
          setCardNumber(num);
          setWaitingForCard(false);
          if (member) {
            await api.attachCard(member.id, num);
            loadMember(member.id);
            onSaved();
          }
          onToast(`کارت شماره ${num} روی عضو ثبت شد`);
        }
      }
    );
    return () => {
      onCardCaptureChange(false);
      unlisten.then((f) => f());
    };
  }, [waitingForCard, member?.id]);

  useEffect(() => {
    if (!member) return;
    if (tab === "checkins") api.getMemberCheckins(member.id).then(setCheckins);
    if (tab === "tx") api.getMemberTransactions(member.id).then(setTxs);
  }, [tab, member?.id]);

  const ff = settings.form_fields;

  const submitInfo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firstName.trim()) return onToast("نام عضو الزامی است");
    if ((ff.father_name ?? "optional") === "required" && !fatherName.trim())
      return onToast("نام پدر الزامی است");
    if (ff.mobile === "required" && !mobile.trim()) return onToast("شماره تماس الزامی است");
    if (ff.national_code === "required" && !nationalCode.trim())
      return onToast("کد ملی الزامی است");

    setSaving(true);
    try {
      const isNew = !member;
      const saved = await api.saveMember({
        id: member?.id ?? null,
        first_name: firstName,
        last_name: lastName,
        father_name: fatherName,
        national_code: nationalCode,
        mobile,
        home_phone: homePhone,
        gender,
        birth_date: birthDate,
        photo_base64: member?.photo_base64 ?? "",
        notes,
        is_blocked: isBlocked,
        is_dev: isDev,
        card_number: cardNumber,
      });
      setMember(saved);
      onSaved();
      if (isNew) {
        onToast("عضو جدید ثبت شد");
        setTab("subs");
      } else {
        onToast("اطلاعات عضو ذخیره شد");
      }
    } catch (err) {
      onToast(String(err));
    } finally {
      setSaving(false);
    }
  };

  useEffect(() => {
    if (!waitingForFinger) return;
    const unlisten = listen<{
      member_id: number | null;
      slot_id: number;
      finger_index: number;
      success: boolean;
      message: string;
    }>("finger-enrolled", async (ev) => {
      if (member && ev.payload.member_id === member.id) {
        setWaitingForFinger(false);
        await loadMember(member.id);
        onSaved();
        onToast(ev.payload.message);
      }
    });
    return () => {
      unlisten.then((f) => f());
    };
  }, [waitingForFinger, member?.id]);

  const enrollFinger = async () => {
    if (!member) return;
    try {
      if (isTutorialActive()) {
        const msg = await api.startFingerEnroll(member.id);
        await loadMember(member.id);
        onSaved();
        onToast(msg);
        return;
      }
      setWaitingForFinger(true);
      onToast(await api.startFingerEnroll(member.id));
    } catch (err) {
      setWaitingForFinger(false);
      onToast(String(err));
    }
  };

  const cancelFinger = async () => {
    setWaitingForFinger(false);
    try {
      onToast(await api.cancelFingerEnroll());
    } catch (err) {
      onToast(String(err));
    }
  };

  const handleClose = () => {
    if (waitingForFinger) {
      api.cancelFingerEnroll().catch(() => {});
      setWaitingForFinger(false);
    }
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-4">
      <div className="w-full max-w-4xl max-h-[90vh] flex flex-col rounded-2xl bg-[#0c1728] border border-[#1a2e4d] shadow-2xl overflow-hidden">
        {alertReason && (
          <div className="px-5 py-3.5 bg-rose-600 text-white flex items-center gap-2.5 font-bold text-sm">
            <AlertTriangle className="w-5 h-5 shrink-0" />
            <span>{alertReason}</span>
          </div>
        )}

        <div className="flex items-center justify-between px-6 py-4 border-b border-[#152642]">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-sky-500/15 text-sky-400 border border-[#1a2e4d] flex items-center justify-center font-extrabold text-lg">
              {member ? member.first_name.slice(0, 1) : "+"}
            </div>
            <div>
              <h3 className="font-extrabold text-base text-slate-100">
                {member ? `${member.first_name} ${member.last_name}` : "ثبت عضو جدید"}
              </h3>
              <p className="text-xs text-slate-400">
                {member
                  ? `کد #${member.id} • کارت: ${cardNumber ?? "بدون کارت"} • بدهی: ${formatToman(member.total_debt)}`
                  : "مشخصات فردی عضو را وارد کنید"}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {member && (
              <>
                {activeCheckinId ? (
                  <>
                    <button
                      type="button"
                      onClick={async () => {
                        const all = await api.listLockers();
                        setFreeLockers(all.filter((l) => l.status === "free"));
                        setSwitchLockerOpen(true);
                      }}
                      className="px-3.5 py-2 rounded-xl bg-sky-600/20 hover:bg-sky-600/35 border border-sky-500/40 text-sky-300 text-xs font-bold flex items-center gap-1.5 transition"
                    >
                      <ArrowLeftRight className="w-4 h-4" />
                      تعویض کمد{activeLockerNumber ? ` (${activeLockerNumber})` : ""}
                    </button>
                    <button
                      onClick={async () => {
                        await api.manualCheckout(activeCheckinId);
                        onToast(`خروج دستی ${member.first_name} ثبت شد و کمد آزاد گردید`);
                        onSaved();
                        onClose();
                      }}
                      className="px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold flex items-center gap-1.5 transition"
                    >
                      <LogOut className="w-4 h-4" />
                      خروج دستی
                    </button>
                  </>
                ) : (
                  <button
                    onClick={async () => {
                      try {
                        onToast(await api.manualCheckin(member.id));
                        onSaved();
                        onClose();
                      } catch (e) {
                        onToast(String(e));
                      }
                    }}
                    className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 transition"
                  >
                    <LogIn className="w-4 h-4" />
                    ورود دستی
                  </button>
                )}
                <button
                  onClick={async () => {
                    if (!confirm(`آیا از حذف «${member.first_name} ${member.last_name}» مطمئن هستید؟`)) return;
                    await api.deleteMember(member.id);
                    onToast("عضو حذف شد");
                    onSaved();
                    onClose();
                  }}
                  title="حذف عضو"
                  className="p-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-400 transition"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </>
            )}
            <button
              onClick={() =>
                onMinimize(
                  member
                    ? `${member.first_name} ${member.last_name}`.trim()
                    : prefillCardNumber
                    ? `ثبت کارت ${prefillCardNumber}`
                    : "عضو جدید"
                )
              }
              title="مخفی کردن در نوار پایین"
              className="p-2 rounded-xl bg-[#132440] hover:bg-[#1a2f52] text-sky-300 transition"
            >
              <Minus className="w-4 h-4" />
            </button>
            <button
              onClick={handleClose}
              className="p-2 rounded-xl hover:bg-[#132440] text-slate-400 transition"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="flex gap-1 px-6 pt-2.5 bg-[#0a1424] border-b border-[#152642] text-sm">
          {[
            { id: "info", label: "اطلاعات فردی", icon: User, disabled: false },
            { id: "subs", label: "جلسات و ثبت‌نام", icon: CreditCard, disabled: !member },
            { id: "checkins", label: "ترددها", icon: History, disabled: !member },
            { id: "tx", label: "تراکنش‌ها", icon: Receipt, disabled: !member },
          ].map((t) => (
            <button
              key={t.id}
              data-tour={t.id === "subs" ? "profile-tab-subs" : undefined}
              disabled={t.disabled}
              onClick={() => setTab(t.id as typeof tab)}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-t-xl font-semibold text-xs transition ${
                tab === t.id
                  ? "bg-[#0c1728] text-sky-400 border-t border-x border-[#192c4a] -mb-px"
                  : "text-slate-400 hover:text-slate-100 disabled:opacity-35"
              }`}
            >
              <t.icon className="w-4 h-4" />
              <span>{t.label}</span>
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto p-6 bg-[#0c1728]">
          {member && buffetOrders.some((b) => b.debt_amount > 0) && (
            <div className="mb-5 rounded-2xl border border-amber-500/45 bg-amber-500/10 p-4 space-y-2.5">
              <div className="flex items-center gap-2 text-amber-300 font-extrabold text-xs">
                <Coffee className="w-4 h-4" />
                <span>سفارش‌های بوفه پرداخت‌نشده</span>
              </div>
              {buffetOrders
                .filter((b) => b.debt_amount > 0)
                .map((b) => (
                  <div
                    key={b.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#0c1728]/90 border border-amber-500/25 px-3.5 py-2.5 text-xs"
                  >
                    <div>
                      <span className="font-bold text-slate-100">{b.items_summary}</span>
                      <span className="text-slate-400 mr-2">
                        ({toJalaliDate(b.order_date)} {b.order_time})
                      </span>
                      <span className="text-rose-400 font-extrabold mr-2">
                        بدهی: {formatToman(b.debt_amount)}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setSettleBuffet(b);
                        setBPos(b.debt_amount);
                        setBCash(0);
                        setBC2c(0);
                      }}
                      className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
                    >
                      تسویه بوفه
                    </button>
                  </div>
                ))}

              {settleBuffet && (
                <div className="rounded-xl bg-[#0a1424] border border-emerald-500/35 p-3 space-y-2.5">
                  <div className="text-xs font-bold text-emerald-300">
                    تسویه «{settleBuffet.items_summary}» — مبلغ: {formatToman(settleBuffet.debt_amount)}
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">کارتخوان</label>
                      <NumberInput value={bPos} onChange={setBPos} suffix="ت" />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">نقدی</label>
                      <NumberInput value={bCash} onChange={setBCash} suffix="ت" />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">کارت‌به‌کارت</label>
                      <NumberInput value={bC2c} onChange={setBC2c} suffix="ت" />
                    </div>
                  </div>
                  {bC2c > 0 && bankCards.length > 0 && (
                    <Select
                      value={bC2cAcc}
                      onChange={setBC2cAcc}
                      options={bankCards.map((c) => ({ value: c.name, label: `به کارت: ${c.name}` }))}
                    />
                  )}
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={async () => {
                        await api.settleBuffetOrder({
                          order_id: settleBuffet.id,
                          paid_pos: bPos,
                          paid_cash: bCash,
                          paid_card_to_card: bC2c,
                          card_to_card_account: bC2c > 0 ? bC2cAcc : "",
                          dev_mode: devMode,
                        });
                        setSettleBuffet(null);
                        await loadMember(member.id);
                        onSaved();
                        onToast("بدهی بوفه تسویه شد");
                      }}
                      className="px-4 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
                    >
                      ثبت تسویه بوفه
                    </button>
                    <button
                      type="button"
                      onClick={() => setSettleBuffet(null)}
                      className="px-3 py-1.5 rounded-xl bg-[#132440] text-slate-300 text-xs"
                    >
                      انصراف
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
          {tab === "info" && (
            <form
              onSubmit={submitInfo}
              onKeyDown={(e) => {
                if (e.key === "Enter" && (e.target as HTMLElement).tagName === "INPUT") {
                  const form = e.currentTarget;
                  const inputs = Array.from(
                    form.querySelectorAll<HTMLElement>("input:not([type=hidden]):not([disabled]), textarea:not([disabled])")
                  );
                  const idx = inputs.indexOf(e.target as HTMLElement);
                  if (idx >= 0 && idx < inputs.length - 1) {
                    e.preventDefault();
                    inputs[idx + 1].focus();
                  }
                }
              }}
              className="space-y-5"
            >
              <div data-tour="profile-name" className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                    نام <span className="text-rose-500">*</span>
                  </label>
                  <input
                    required
                    value={firstName}
                    onChange={(e) => setFirstName(e.target.value)}
                    className="w-full rounded-xl border border-[#1a2e4d] px-3.5 py-2.5 text-sm focus:border-sky-500 focus:ring-2 focus:ring-sky-100 outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                    نام خانوادگی
                  </label>
                  <input
                    value={lastName}
                    onChange={(e) => setLastName(e.target.value)}
                    className="w-full rounded-xl border border-[#1a2e4d] px-3.5 py-2.5 text-sm focus:border-sky-500 focus:ring-2 focus:ring-sky-100 outline-none"
                  />
                </div>

                {(ff.father_name ?? "optional") !== "hidden" && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                      نام پدر{" "}
                      {(ff.father_name ?? "optional") === "required" && (
                        <span className="text-rose-500">*</span>
                      )}
                    </label>
                    <input
                      value={fatherName}
                      onChange={(e) => setFatherName(e.target.value)}
                      className="w-full rounded-xl border border-[#1a2e4d] px-3.5 py-2.5 text-sm focus:border-sky-500 outline-none"
                    />
                  </div>
                )}

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1.5">جنسیت</label>
                  <div className="flex gap-2">
                    {[
                      ["male", "آقا"],
                      ["female", "خانم"],
                    ].map(([val, lbl]) => (
                      <button
                        key={val}
                        type="button"
                        onClick={() => setGender(val)}
                        className={`flex-1 py-2.5 rounded-xl font-semibold text-sm border transition ${
                          gender === val
                            ? "bg-sky-600 text-white border-sky-600"
                            : "bg-[#0c1728] text-slate-200 border-[#1a2e4d] hover:bg-[#0a1424]"
                        }`}
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>
                </div>

                {ff.mobile !== "hidden" && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                      شماره تماس {ff.mobile === "required" && <span className="text-rose-500">*</span>}
                    </label>
                    <input
                      value={mobile}
                      onChange={(e) => setMobile(e.target.value)}
                      className="w-full rounded-xl border border-[#1a2e4d] px-3.5 py-2.5 text-sm focus:border-sky-500 outline-none"
                    />
                  </div>
                )}

                {ff.national_code !== "hidden" && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                      کد ملی {ff.national_code === "required" && <span className="text-rose-500">*</span>}
                    </label>
                    <input
                      value={nationalCode}
                      onChange={(e) => setNationalCode(e.target.value)}
                      className="w-full rounded-xl border border-[#1a2e4d] px-3.5 py-2.5 text-sm focus:border-sky-500 outline-none"
                    />
                  </div>
                )}

                {ff.home_phone !== "hidden" && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                      شماره منزل
                    </label>
                    <input
                      value={homePhone}
                      onChange={(e) => setHomePhone(e.target.value)}
                      className="w-full rounded-xl border border-[#1a2e4d] px-3.5 py-2.5 text-sm focus:border-sky-500 outline-none"
                    />
                  </div>
                )}

                {ff.birth_date !== "hidden" && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                      تاریخ تولد
                    </label>
                    <JalaliDatePicker
                      value={birthDate}
                      onChange={setBirthDate}
                      placeholder="انتخاب تاریخ تولد"
                    />
                  </div>
                )}

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                    کارت RFID
                  </label>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setWaitingForCard((w) => !w)}
                      className={`flex-1 py-2.5 px-3.5 rounded-xl font-semibold text-xs flex items-center justify-center gap-2 border transition ${
                        waitingForCard
                          ? "bg-sky-600 text-white border-sky-600 animate-pulse"
                          : "bg-sky-500/15 hover:bg-sky-500/20 text-sky-300 border-sky-500/30"
                      }`}
                    >
                      <Radio className="w-4 h-4" />
                      <span>
                        {waitingForCard
                          ? "کارت را روی سنسور بکشید... (لغو)"
                          : cardNumber
                          ? `تغییر کارت (کارت فعلی: ${cardNumber})`
                          : "ثبت کارت روی سنسور"}
                      </span>
                    </button>
                    {member && cardNumber && (
                      <button
                        type="button"
                        onClick={async () => {
                          await api.detachCard(member.id);
                          setCardNumber(null);
                          loadMember(member.id);
                          onSaved();
                          onToast("کارت از عضو جدا شد");
                        }}
                        className="px-3 py-2.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-400 text-xs font-bold"
                      >
                        حذف کارت
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {ff.notes !== "hidden" && (
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1.5">توضیحات</label>
                  <textarea
                    rows={2}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    className="w-full rounded-xl border border-[#1a2e4d] px-3.5 py-2 text-sm focus:border-sky-500 outline-none"
                  />
                </div>
              )}

              {member && (
                <div data-tour="profile-finger-box" className="rounded-xl border border-[#1a2e4d] bg-[#0a1424] p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-200 flex items-center gap-1.5">
                      <Fingerprint className="w-4 h-4 text-sky-400" />
                      اثر انگشت‌های ثبت‌شده ({fingerprints.length})
                    </span>
                    {waitingForFinger ? (
                      <button
                        type="button"
                        onClick={cancelFinger}
                        className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold flex items-center gap-1.5"
                      >
                        <X className="w-3.5 h-3.5" />
                        لغو ثبت اثر انگشت
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={enrollFinger}
                        className="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold"
                      >
                        ثبت اثر انگشت جدید
                      </button>
                    )}
                  </div>
                  {waitingForFinger && (
                    <div className="flex items-center justify-between gap-3 rounded-xl bg-sky-500/15 border border-sky-500/40 px-3.5 py-2.5 text-xs text-sky-200 animate-pulse">
                      <div className="flex items-center gap-2 font-semibold">
                        <Fingerprint className="w-4 h-4 text-sky-400 shrink-0" />
                        <span>در انتظار ثبت اثر انگشت... انگشت را روی سنسور قرار دهید</span>
                      </div>
                    </div>
                  )}
                  {fingerprints.length === 0 ? (
                    <p className="text-xs text-slate-500">اثر انگشتی ثبت نشده است.</p>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      {fingerprints.map((fp, i) => (
                        <div
                          key={fp.id}
                          className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[#0e1f38] border border-sky-500/30 text-xs text-sky-200"
                        >
                          <span>
                            انگشت #{i + 1} (اسلات {fp.slot_id})
                          </span>
                          <button
                            type="button"
                            onClick={async () => {
                              if (!confirm("این اثر انگشت از دیتابیس و سنسورها حذف شود؟")) return;
                              await api.deleteMemberFingerprint(fp.id);
                              loadMember(member.id);
                              onSaved();
                              onToast("اثر انگشت حذف شد");
                            }}
                            className="text-rose-400 hover:text-rose-300"
                            title="حذف اثر انگشت"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-[#152642]">
                <div className="flex flex-wrap items-center gap-5">
                  <Checkbox
                    checked={isBlocked}
                    onChange={setIsBlocked}
                    label="مسدود کردن ورود عضو"
                  />
                  {(devMode || isDev) && (
                    <Checkbox
                      checked={isDev}
                      onChange={setIsDev}
                      label="Dev (بدون ثبت در مالی و دفتر)"
                    />
                  )}
                </div>
                <button
                  data-tour="profile-save-btn"
                  type="submit"
                  disabled={saving}
                  className="px-6 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-bold text-sm transition"
                >
                  {member ? "ذخیره تغییرات" : "ثبت عضو و ادامه"}
                </button>
              </div>
            </form>
          )}

          {tab === "subs" && member && (
            <SubscriptionTab
              member={member}
              devMode={devMode}
              sansList={sansList}
              plans={plans}
              bankCards={bankCards}
              settings={settings}
              onRefresh={() => {
                loadMember(member.id);
                onSaved();
              }}
              onToast={onToast}
            />
          )}

          {tab === "checkins" && (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-right">
                <thead className="bg-[#0a1424] text-slate-400 text-xs">
                  <tr>
                    <th className="p-2.5">تاریخ</th>
                    <th className="p-2.5">ورود</th>
                    <th className="p-2.5">خروج</th>
                    <th className="p-2.5">سانس</th>
                    <th className="p-2.5">کمد</th>
                    <th className="p-2.5">جلسه باقی‌مانده</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#152642]">
                  {checkins.map((c) => (
                    <tr key={c.id}>
                      <td className="p-2.5">{toJalaliDate(c.checkin_date)}</td>
                      <td className="p-2.5 font-mono">{c.enter_time}</td>
                      <td className="p-2.5 font-mono">{c.exit_time ?? "داخل باشگاه"}</td>
                      <td className="p-2.5">
                        {c.sans_title === "بدون سانس" || c.auth_type === "manual_no_sans" ? (
                          <span className="px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 text-xs font-bold">
                            بدون سانس
                          </span>
                        ) : (
                          c.sans_title
                        )}
                      </td>
                      <td className="p-2.5">{c.locker_number ?? "—"}</td>
                      <td className="p-2.5">{c.sessions_left_after ?? "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {tab === "tx" && (
            <div className="space-y-2.5">
              {txs.map((t) => (
                <div
                  key={t.id}
                  className="rounded-xl border border-[#1a2e4d] p-3.5 text-sm flex flex-wrap justify-between gap-2"
                >
                  <div>
                    <span className="font-bold text-slate-100">{txTypeLabel(t.tx_type)}</span>
                    <span className="text-slate-400 text-xs mr-2">
                      {toJalaliDate(t.tx_date)} ساعت {t.tx_time}
                    </span>
                    <p className="text-xs text-slate-300 mt-1">
                      {t.plan_title} {t.sans_title ? `(${t.sans_title})` : ""}
                      {t.card_to_card_account ? ` • کارت‌به‌کارت به: ${t.card_to_card_account}` : ""}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="text-xs text-left space-y-0.5">
                      <div className="text-emerald-400 font-bold">
                        پرداختی: {formatToman(t.paid_total)}
                      </div>
                      {t.debt_created > 0 && (
                        <div className="text-rose-400 font-bold">
                          بدهکار: {formatToman(t.debt_created)}
                        </div>
                      )}
                    </div>
                    <button
                      onClick={async () => {
                        if (!confirm("این تراکنش حذف شود؟")) return;
                        await api.deleteTransaction(t.id);
                        api.getMemberTransactions(member!.id).then(setTxs);
                        onSaved();
                        onToast("تراکنش حذف شد");
                      }}
                      className="p-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-rose-400"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {switchLockerOpen && member && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/75 backdrop-blur-xs p-4">
          <div className="w-full max-w-lg rounded-2xl bg-[#0c1728] border border-sky-500/45 shadow-2xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-extrabold text-base text-sky-300 flex items-center gap-2">
                  <ArrowLeftRight className="w-4 h-4" />
                  تعویض کمد — {member.first_name} {member.last_name}
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  کمد فعلی:{" "}
                  <strong className="text-slate-100">
                    {activeLockerNumber ? `شماره ${activeLockerNumber}` : "بدون کمد"}
                  </strong>{" "}
                  • یکی از کمدهای آزاد زیر را انتخاب کنید:
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSwitchLockerOpen(false)}
                className="p-1.5 rounded-xl hover:bg-[#132440] text-slate-400"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {freeLockers.length === 0 ? (
              <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 p-4 text-center text-sm text-rose-300 font-semibold">
                در حال حاضر هیچ کمد آزادی وجود ندارد
              </div>
            ) : (
              <div className="grid grid-cols-5 sm:grid-cols-6 gap-2 max-h-72 overflow-y-auto p-1">
                {freeLockers.map((l) => (
                  <button
                    key={l.number}
                    type="button"
                    disabled={switchingLocker}
                    onClick={async () => {
                      setSwitchingLocker(true);
                      try {
                        const msg = await api.switchMemberLocker(member.id, l.number);
                        onToast(msg);
                        setSwitchLockerOpen(false);
                        onSaved();
                      } catch (err) {
                        onToast(String(err));
                      } finally {
                        setSwitchingLocker(false);
                      }
                    }}
                    className="py-2.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/30 border border-emerald-500/40 text-emerald-200 font-extrabold text-sm transition disabled:opacity-50"
                  >
                    {l.number}
                  </button>
                ))}
              </div>
            )}

            <div className="flex justify-end pt-1">
              <button
                type="button"
                onClick={() => setSwitchLockerOpen(false)}
                className="px-4 py-2 rounded-xl bg-[#132440] hover:bg-[#1c3359] text-slate-200 font-bold text-xs"
              >
                بستن
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
