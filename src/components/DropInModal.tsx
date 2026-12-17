import { useEffect, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { Fingerprint, Ticket, X } from "lucide-react";
import { api } from "../lib/api";
import { formatToman } from "../lib/format";
import type { BankCard } from "../types";
import { Checkbox, Select } from "./ui/Controls";

interface Props {
  defaultPrice: number;
  bankCards: BankCard[];
  devMode?: boolean;
  onClose: () => void;
  onCreated: (msg: string) => void;
}

export function DropInModal({ defaultPrice, bankCards, devMode = false, onClose, onCreated }: Props) {
  const [guestName, setGuestName] = useState("");
  const [paidPos, setPaidPos] = useState(defaultPrice);
  const [paidCash, setPaidCash] = useState(0);
  const [paidC2c, setPaidC2c] = useState(0);
  const [c2cAccount, setC2cAccount] = useState(bankCards[0]?.name ?? "");
  const [assignLocker, setAssignLocker] = useState(true);
  const [manualLocker, setManualLocker] = useState("");
  const [tempFingerSlot, setTempFingerSlot] = useState<number | null>(null);
  const [enrollingFinger, setEnrollingFinger] = useState(false);
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);

  const total = paidPos + paidCash + paidC2c;

  useEffect(() => {
    if (!enrollingFinger) return;
    const unlisten = listen<{
      member_id: number | null;
      slot_id: number;
      success: boolean;
      message: string;
    }>("finger-enrolled", (ev) => {
      if (ev.payload.member_id === null) {
        setTempFingerSlot(ev.payload.slot_id);
        setEnrollingFinger(false);
        onCreated(ev.payload.message);
      }
    });
    return () => {
      unlisten.then((f) => f());
    };
  }, [enrollingFinger]);

  const enrollGuestFinger = async () => {
    setEnrollingFinger(true);
    try {
      await api.startDropInFingerEnroll();
    } catch (err) {
      setEnrollingFinger(false);
      onCreated(String(err));
    }
  };

  const cancelGuestFinger = async () => {
    setEnrollingFinger(false);
    try {
      await api.cancelFingerEnroll();
    } catch {}
  };

  const handleClose = () => {
    if (enrollingFinger) {
      api.cancelFingerEnroll().catch(() => {});
      setEnrollingFinger(false);
    }
    onClose();
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const locker = await api.createDropIn({
        guest_name: guestName,
        paid_pos: paidPos,
        paid_cash: paidCash,
        paid_card_to_card: paidC2c,
        card_to_card_account: paidC2c > 0 ? c2cAccount : "",
        assign_locker: assignLocker,
        manual_locker_number: manualLocker ? Number(manualLocker) : null,
        temp_finger_slot: tempFingerSlot,
        note,
        dev_mode: devMode,
      });
      onCreated(
        locker ? `سانس آزاد ثبت شد — کمد شماره ${locker}` : "سانس آزاد ثبت شد"
      );
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-4">
      <div className="w-full max-w-md rounded-2xl bg-[#0c1728] border border-[#1a2e4d] shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#152642]">
          <div className="flex items-center gap-2 text-slate-100 font-bold text-sm">
            <Ticket className="w-5 h-5 text-sky-600" />
            <span>ثبت سانس آزاد</span>
          </div>
          <button onClick={handleClose} className="p-1 rounded-lg hover:bg-[#132440] text-slate-400">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={submit} className="p-5 space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1.5">نام مهمان</label>
            <input
              value={guestName}
              onChange={(e) => setGuestName(e.target.value)}
              placeholder="اختیاری"
              className="w-full rounded-xl border border-[#1a2e4d] px-3.5 py-2.5 text-sm focus:border-sky-500 focus:ring-2 focus:ring-sky-100 outline-none"
            />
          </div>

          <div className="grid grid-cols-3 gap-2.5">
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">کارتخوان</label>
              <input
                type="number"
                value={paidPos}
                onChange={(e) => setPaidPos(Number(e.target.value) || 0)}
                className="w-full rounded-xl border border-[#1a2e4d] px-3 py-2 text-sm focus:border-sky-500 outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">نقدی</label>
              <input
                type="number"
                value={paidCash}
                onChange={(e) => setPaidCash(Number(e.target.value) || 0)}
                className="w-full rounded-xl border border-[#1a2e4d] px-3 py-2 text-sm focus:border-sky-500 outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">کارت‌به‌کارت</label>
              <input
                type="number"
                value={paidC2c}
                onChange={(e) => setPaidC2c(Number(e.target.value) || 0)}
                className="w-full rounded-xl border border-[#1a2e4d] px-3 py-2 text-sm focus:border-sky-500 outline-none"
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
                placeholder="انتخاب کارت مقصد..."
              />
            </div>
          )}

          <div className="flex items-center justify-between rounded-xl bg-[#0e1f38] border border-[#1a2e4d] px-4 py-2.5 text-sm">
            <span className="text-slate-300">جمع دریافتی</span>
            <span className="font-bold text-sky-300">{formatToman(total)}</span>
          </div>

          <div className="flex items-center justify-between gap-3 pt-1">
            <Checkbox
              checked={assignLocker}
              onChange={setAssignLocker}
              label="تخصیص و باز کردن کمد"
            />
            {assignLocker && (
              <input
                type="number"
                value={manualLocker}
                onChange={(e) => setManualLocker(e.target.value)}
                placeholder="شماره کمد (خودکار)"
                className="w-36 rounded-xl border border-[#1a2e4d] px-3 py-1.5 text-xs focus:border-sky-500 outline-none"
              />
            )}
          </div>

          <div className="flex items-center justify-between gap-2 rounded-xl bg-[#0e1f38] border border-sky-500/30 p-3">
            <div className="text-xs text-sky-200">
              {enrollingFinger ? (
                <span className="animate-pulse font-semibold">در انتظار قرار دادن انگشت روی سنسور...</span>
              ) : tempFingerSlot ? (
                <span>اثر انگشت موقت روی اسلات <strong>{tempFingerSlot}</strong> ثبت شد (پس از خروج خودکار پاک می‌شود)</span>
              ) : (
                <span>ثبت اثر انگشت موقت برای باز کردن کمد</span>
              )}
            </div>
            {enrollingFinger ? (
              <button
                type="button"
                onClick={cancelGuestFinger}
                className="px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold flex items-center gap-1.5 shrink-0"
              >
                <X className="w-4 h-4" />
                <span>لغو</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={enrollGuestFinger}
                className="px-3 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold flex items-center gap-1.5 shrink-0"
              >
                <Fingerprint className="w-4 h-4" />
                <span>{tempFingerSlot ? "ثبت مجدد" : "ثبت انگشت موقت"}</span>
              </button>
            )}
          </div>

          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="توضیحات..."
            className="w-full rounded-xl border border-[#1a2e4d] px-3.5 py-2 text-sm focus:border-sky-500 outline-none"
          />

          <div className="flex gap-2 pt-1">
            <button
              type="submit"
              disabled={saving}
              className="flex-1 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-semibold py-2.5 text-sm transition"
            >
              ثبت سانس آزاد
            </button>
            <button
              type="button"
              onClick={handleClose}
              className="px-4 rounded-xl bg-[#132440] hover:bg-[#223b66] text-slate-200 text-sm"
            >
              بستن
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
