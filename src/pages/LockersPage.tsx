import { useEffect, useState } from "react";
import { Ban, Check, CheckCircle2, KeyRound, Unlock, Wrench } from "lucide-react";
import { api } from "../lib/api";
import type { Locker } from "../types";
import { NumberInput } from "../components/ui/NumberInput";

interface Props {
  onToast: (msg: string) => void;
  onChanged: () => void;
  refreshTick: number;
}

export function LockersPage({ onToast, onChanged, refreshTick }: Props) {
  const [lockers, setLockers] = useState<Locker[]>([]);
  const [selected, setSelected] = useState<Locker | null>(null);
  const [selectedNums, setSelectedNums] = useState<number[]>([]);
  const [multiMode, setMultiMode] = useState(false);
  const [newTotal, setNewTotal] = useState(42);

  const load = async () => {
    const list = await api.listLockers();
    setLockers(list);
    setNewTotal(list.length || 42);
  };

  useEffect(() => {
    load();
  }, [refreshTick]);

  const toggleSelect = (num: number) => {
    setSelectedNums((prev) =>
      prev.includes(num) ? prev.filter((x) => x !== num) : [...prev, num]
    );
  };

  const setStatus = async (num: number, status: string, note = "") => {
    await api.updateLockerStatus(num, status, note);
    onToast(
      status === "free"
        ? `کمد ${num} آزاد شد و خروج عضو ثبت گردید`
        : `وضعیت کمد ${num} تغییر کرد`
    );
    setSelected(null);
    load();
    onChanged();
  };

  const openLocker = async (num: number) => {
    try {
      onToast(await api.openLocker(num));
    } catch (err) {
      onToast(String(err));
    }
  };

  const bulkRelease = async () => {
    if (selectedNums.length === 0) return;
    const cnt = await api.bulkReleaseLockers(selectedNums);
    onToast(`${cnt} کمد آزاد شد و خروج اعضا ثبت گردید`);
    setSelectedNums([]);
    setMultiMode(false);
    load();
    onChanged();
  };

  const bulkOpen = async () => {
    if (selectedNums.length === 0) return;
    onToast(await api.bulkOpenLockers(selectedNums));
  };

  const resize = async () => {
    await api.resizeLockers(newTotal);
    onToast(`تعداد کمدها به ${newTotal} تغییر یافت`);
    load();
  };

  const freeCnt = lockers.filter((l) => l.status === "free").length;
  const occCnt = lockers.filter((l) => l.status === "occupied").length;
  const brokenCnt = lockers.filter((l) => l.status === "broken").length;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 bg-[#0c1728] border border-[#192c4a] rounded-2xl p-4">
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <span className="font-extrabold text-slate-100 flex items-center gap-2">
            <KeyRound className="w-5 h-5 text-sky-600" />
            کمدها ({lockers.length})
          </span>
          <span className="px-2.5 py-1 rounded-lg bg-emerald-500/15 text-emerald-400 font-bold text-xs">
            آزاد: {freeCnt}
          </span>
          <span className="px-2.5 py-1 rounded-lg bg-sky-500/15 text-sky-400 font-bold text-xs">
            پر: {occCnt}
          </span>
          <span className="px-2.5 py-1 rounded-lg bg-amber-500/15 text-amber-700 font-bold text-xs">
            خراب: {brokenCnt}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <button
            onClick={() => {
              setMultiMode((m) => !m);
              setSelectedNums([]);
            }}
            className={`px-3.5 py-2 rounded-xl font-bold border transition ${
              multiMode
                ? "bg-sky-600 text-white border-sky-600"
                : "bg-[#0c1728] text-slate-200 border-[#1a2e4d] hover:bg-[#0a1424]"
            }`}
          >
            انتخاب چندتایی
          </button>

          <div className="flex items-center gap-1.5 border-r border-[#1a2e4d] pr-2.5">
            <span className="text-slate-400">تعداد کل:</span>
            <NumberInput
              className="w-28"
              value={newTotal}
              onChange={setNewTotal}
              min={1}
              max={500}
              formatThousands={false}
              showSteppers
            />
            <button
              onClick={resize}
              className="px-3 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-bold"
            >
              اعمال
            </button>
          </div>
        </div>
      </div>

      {multiMode && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-sky-500/15 border border-sky-500/30 px-4 py-3 text-xs">
          <div className="flex items-center gap-2">
            <span className="font-bold text-sky-200">{selectedNums.length} کمد انتخاب شده</span>
            <button
              onClick={() =>
                setSelectedNums(lockers.filter((l) => l.status === "occupied").map((l) => l.number))
              }
              className="px-2.5 py-1 rounded-lg bg-[#0c1728] border border-sky-500/30 text-sky-300 font-semibold"
            >
              انتخاب همه پرها
            </button>
            <button
              onClick={() => setSelectedNums(lockers.map((l) => l.number))}
              className="px-2.5 py-1 rounded-lg bg-[#0c1728] border border-sky-500/30 text-sky-300 font-semibold"
            >
              انتخاب همه
            </button>
            <button
              onClick={() => setSelectedNums([])}
              className="px-2.5 py-1 rounded-lg text-slate-300 hover:bg-[#0c1728]"
            >
              لغو انتخاب
            </button>
          </div>
          <div className="flex gap-2">
            <button
              disabled={selectedNums.length === 0}
              onClick={bulkOpen}
              className="px-3.5 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-bold disabled:opacity-40"
            >
              باز کردن انتخاب‌شده‌ها
            </button>
            <button
              disabled={selectedNums.length === 0}
              onClick={bulkRelease}
              className="px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold disabled:opacity-40"
            >
              آزاد کردن همه و ثبت خروج
            </button>
          </div>
        </div>
      )}

      <div data-tour="lockers-grid" className="grid grid-cols-3 sm:grid-cols-5 md:grid-cols-7 lg:grid-cols-8 gap-3">
        {lockers.map((l) => {
          const isSel = selectedNums.includes(l.number);
          const style =
            l.status === "occupied"
              ? "bg-sky-600 text-white border-sky-700"
              : l.status === "broken"
              ? "bg-amber-500/15 text-amber-200 border-amber-500/35"
              : l.status === "disabled"
              ? "bg-purple-500/15 text-purple-200 border-purple-500/35"
              : "bg-[#0c1728] text-slate-100 border-[#1a2e4d] hover:border-sky-400";
          const owner = l.current_member_name || l.current_guest_name;

          return (
            <button
              key={l.id}
              data-tour={l.number === 5 ? "locker-item-5" : undefined}
              onClick={() => (multiMode ? toggleSelect(l.number) : setSelected(l))}
              className={`relative rounded-2xl border p-3 text-right transition flex flex-col justify-between min-h-24 ${style} ${
                isSel ? "ring-2 ring-sky-500 ring-offset-2" : ""
              }`}
            >
              <div className="flex items-center justify-between w-full">
                <span className="text-lg font-extrabold">{l.number}</span>
                {multiMode ? (
                  <span
                    className={`w-5 h-5 rounded-md border flex items-center justify-center ${
                      isSel
                        ? "bg-sky-500/150 border-sky-500 text-white"
                        : "bg-[#0e1b30] border-[#233b5e]"
                    }`}
                  >
                    {isSel && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                  </span>
                ) : (
                  <>
                    {l.status === "broken" && <Wrench className="w-4 h-4 text-amber-400" />}
                    {l.status === "disabled" && <Ban className="w-4 h-4 text-purple-400" />}
                    {l.status === "free" && <CheckCircle2 className="w-4 h-4 text-emerald-500" />}
                  </>
                )}
              </div>
              <div className="text-xs truncate w-full mt-2 font-medium">
                {l.status === "occupied"
                  ? owner || "اشغال‌شده"
                  : l.status === "broken"
                  ? "خراب"
                  : l.status === "disabled"
                  ? "غیرفعال"
                  : "آزاد"}
              </div>
            </button>
          );
        })}
      </div>

      {selected && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-4">
          <div className="w-full max-w-sm rounded-2xl bg-[#0c1728] border border-[#1a2e4d] shadow-2xl p-5 space-y-4">
            <h3 className="font-extrabold text-lg text-slate-100">کمد شماره {selected.number}</h3>
            <p className="text-sm text-slate-300">
              وضعیت:{" "}
              <strong>
                {selected.status === "occupied"
                  ? `در اختیار ${selected.current_member_name || selected.current_guest_name}`
                  : selected.status === "broken"
                  ? "خراب"
                  : selected.status === "disabled"
                  ? "غیرفعال"
                  : "آزاد"}
              </strong>
            </p>
            <div className="grid grid-cols-2 gap-2 text-sm">
              <button
                data-tour="locker-modal-open"
                onClick={() => openLocker(selected.number)}
                className="py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-bold flex items-center justify-center gap-1.5"
              >
                <Unlock className="w-4 h-4" />
                باز کردن
              </button>
              <button
                onClick={() => setStatus(selected.number, "free")}
                className="py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
              >
                آزاد کردن و خروج
              </button>
              {selected.status === "broken" ? (
                <button
                  onClick={() => setStatus(selected.number, "free", "")}
                  className="py-2.5 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-500/40 font-bold"
                >
                  برداشتن حالت خراب
                </button>
              ) : (
                <button
                  onClick={() => setStatus(selected.number, "broken", "خراب")}
                  className="py-2.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/35 font-bold"
                >
                  کمد خراب است
                </button>
              )}
              {selected.status === "disabled" ? (
                <button
                  onClick={() => setStatus(selected.number, "free", "")}
                  className="py-2.5 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-500/40 font-bold"
                >
                  برداشتن واگذار نشود
                </button>
              ) : (
                <button
                  data-tour="locker-modal-disable"
                  onClick={() => setStatus(selected.number, "disabled", "واگذار نشود")}
                  className="py-2.5 rounded-xl bg-purple-600/25 hover:bg-purple-600/35 text-purple-200 border border-purple-500/45 font-bold"
                >
                  واگذار نشود
                </button>
              )}
            </div>
            <button
              onClick={() => setSelected(null)}
              className="w-full py-2 rounded-xl border border-[#1a2e4d] text-slate-300 text-sm"
            >
              بستن
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
