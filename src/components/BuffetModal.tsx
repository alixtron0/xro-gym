import { useEffect, useState } from "react";
import { Coffee, Minus, Plus, X } from "lucide-react";
import { api } from "../lib/api";
import { formatToman } from "../lib/format";
import type { BankCard, BuffetItem } from "../types";
import { Select } from "./ui/Controls";
import { NumberInput } from "./ui/NumberInput";

interface Props {
  memberId: number | null;
  memberName: string;
  checkinId: number | null;
  bankCards: BankCard[];
  devMode?: boolean;
  onClose: () => void;
  onSaved: (msg: string) => void;
}

export function BuffetModal({
  memberId,
  memberName,
  checkinId,
  bankCards,
  devMode = false,
  onClose,
  onSaved,
}: Props) {
  const [items, setItems] = useState<BuffetItem[]>([]);
  const [qtys, setQtys] = useState<Record<number, number>>({});
  const [paidPos, setPaidPos] = useState(0);
  const [paidCash, setPaidCash] = useState(0);
  const [paidC2c, setPaidC2c] = useState(0);
  const [c2cAccount, setC2cAccount] = useState(bankCards[0]?.name ?? "");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    api.listBuffetItems().then(setItems);
  }, []);

  const total = items.reduce((s, it) => s + (qtys[it.id] || 0) * it.price, 0);
  const paidTotal = paidPos + paidCash + paidC2c;
  const debt = Math.max(0, total - paidTotal);

  const changeQty = (id: number, delta: number) => {
    setQtys((prev) => {
      const next = Math.max(0, (prev[id] || 0) + delta);
      return { ...prev, [id]: next };
    });
  };

  const submitOrder = async (unpaidOverride = false) => {
    const lines = items
      .filter((it) => (qtys[it.id] || 0) > 0)
      .map((it) => ({
        item_id: it.id,
        name: it.name,
        qty: qtys[it.id],
        unit_price: it.price,
      }));
    if (lines.length === 0) return;

    setSaving(true);
    try {
      const res = await api.createBuffetOrder({
        member_id: memberId,
        member_name: memberName,
        checkin_id: checkinId,
        lines,
        paid_pos: unpaidOverride ? 0 : paidPos,
        paid_cash: unpaidOverride ? 0 : paidCash,
        paid_card_to_card: unpaidOverride ? 0 : paidC2c,
        card_to_card_account: !unpaidOverride && paidC2c > 0 ? c2cAccount : "",
        note,
        dev_mode: devMode,
      });
      onSaved(
        res.debt_amount > 0
          ? `سفارش بوفه برای ${memberName} ثبت شد (پرداخت‌نشده: ${formatToman(res.debt_amount)})`
          : `سفارش بوفه ${memberName} تسویه و ثبت شد`
      );
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-4">
      <div className="w-full max-w-lg rounded-2xl bg-[#0c1728] border border-[#1a2e4d] shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#152642]">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-amber-500/20 text-amber-400 flex items-center justify-center">
              <Coffee className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-extrabold text-sm text-white">بوفه — {memberName}</h3>
              <p className="text-[11px] text-slate-400">آیتم‌ها و روش پرداخت را انتخاب کنید</p>
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-[#132440] text-slate-400">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4 max-h-[80vh] overflow-y-auto">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {items.map((it) => {
              const q = qtys[it.id] || 0;
              return (
                <div
                  key={it.id}
                  className={`rounded-xl border p-3 flex items-center justify-between gap-2 transition ${
                    q > 0
                      ? "bg-amber-500/15 border-amber-500/45"
                      : "bg-[#0a1424] border-[#1a2e4d]"
                  }`}
                >
                  <div>
                    <div className="font-bold text-sm text-slate-100">{it.name}</div>
                    <div className="text-xs text-amber-300 font-semibold">{formatToman(it.price)}</div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => changeQty(it.id, -1)}
                      className="w-7 h-7 rounded-lg bg-[#132440] hover:bg-[#1c3359] text-slate-200 flex items-center justify-center"
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <span className="w-6 text-center font-mono font-extrabold text-sm text-white">
                      {q}
                    </span>
                    <button
                      type="button"
                      onClick={() => changeQty(it.id, 1)}
                      className="w-7 h-7 rounded-lg bg-amber-600 hover:bg-amber-700 text-white flex items-center justify-center"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="grid grid-cols-3 gap-2.5">
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">کارتخوان</label>
              <NumberInput value={paidPos} onChange={setPaidPos} suffix="ت" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">نقدی</label>
              <NumberInput value={paidCash} onChange={setPaidCash} suffix="ت" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">کارت‌به‌کارت</label>
              <NumberInput value={paidC2c} onChange={setPaidC2c} suffix="ت" />
            </div>
          </div>

          {paidC2c > 0 && bankCards.length > 0 && (
            <Select
              value={c2cAccount}
              onChange={setC2cAccount}
              options={bankCards.map((c) => ({ value: c.name, label: `کارت‌به‌کارت به: ${c.name}` }))}
            />
          )}

          <div className="flex flex-wrap gap-1.5 text-xs">
            <button
              type="button"
              disabled={total === 0}
              onClick={() => {
                setPaidPos(total);
                setPaidCash(0);
                setPaidC2c(0);
              }}
              className="px-2.5 py-1.5 rounded-xl bg-sky-500/20 hover:bg-sky-500/30 text-sky-200 font-bold disabled:opacity-40"
            >
              همه کارتخوان
            </button>
            <button
              type="button"
              disabled={total === 0}
              onClick={() => {
                setPaidPos(0);
                setPaidCash(total);
                setPaidC2c(0);
              }}
              className="px-2.5 py-1.5 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-200 font-bold disabled:opacity-40"
            >
              همه نقدی
            </button>
            <button
              type="button"
              disabled={total === 0}
              onClick={() => {
                setPaidPos(0);
                setPaidCash(0);
                setPaidC2c(total);
              }}
              className="px-2.5 py-1.5 rounded-xl bg-indigo-500/20 hover:bg-indigo-500/30 text-indigo-200 font-bold disabled:opacity-40"
            >
              همه کارت‌به‌کارت
            </button>
          </div>

          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="توضیحات (اختیاری)..."
            className="w-full rounded-xl border border-[#1a2e4d] bg-[#0a1424] px-3.5 py-2 text-xs outline-none focus:border-sky-500"
          />

          <div className="rounded-xl bg-[#0a1424] border border-[#192c4a] px-4 py-2.5 flex items-center justify-between text-xs">
            <span>
              جمع کل: <strong className="text-white text-sm">{formatToman(total)}</strong>
            </span>
            <span>
              پرداختی: <strong className="text-emerald-400">{formatToman(paidTotal)}</strong>
            </span>
            <span>
              مانده: <strong className={debt > 0 ? "text-rose-400" : "text-slate-400"}>{formatToman(debt)}</strong>
            </span>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={saving || total === 0}
              onClick={() => submitOrder(false)}
              className="flex-1 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-bold text-sm disabled:opacity-40"
            >
              ثبت و پرداخت
            </button>
            <button
              type="button"
              disabled={saving || total === 0}
              onClick={() => submitOrder(true)}
              className="px-4 py-2.5 rounded-xl bg-rose-600/25 hover:bg-rose-600/35 border border-rose-500/45 text-rose-200 font-bold text-xs disabled:opacity-40"
            >
              پرداخت نکرد (هشدار هنگام خروج)
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
