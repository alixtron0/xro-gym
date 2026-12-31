import { useEffect, useState } from "react";
import {
  disable as disableAutostart,
  enable as enableAutostart,
  isEnabled as isAutostartEnabled,
} from "@tauri-apps/plugin-autostart";
import {
  Activity,
  CheckCircle2,
  Cloud,
  Coffee,
  Cpu,
  CreditCard,
  DatabaseBackup,
  Fingerprint,
  KeyRound,
  LayoutTemplate,
  Lock,
  Pencil,
  Plus,
  Rocket,
  Save,
  Sliders,
  Tag,
  Trash2,
  Volume2,
  Wrench,
  X,
  XCircle,
} from "lucide-react";
import { api } from "../lib/api";
import type {
  BankCard,
  BuffetItem,
  DeviceConfig,
  FieldVisibility,
  GymSetupReport,
  NetworkDiagReport,
  Plan,
  Sans,
  SettingsMap,
} from "../types";
import { Checkbox, Select, Switch } from "../components/ui/Controls";
import { NumberInput } from "../components/ui/NumberInput";
import { TimePicker } from "../components/ui/TimePicker";

interface Props {
  settings: SettingsMap;
  sansList: Sans[];
  plans: Plan[];
  devices: DeviceConfig[];
  bankCards: BankCard[];
  onRefresh: () => void;
  onToast: (msg: string) => void;
}

export function SettingsPage({
  settings,
  sansList,
  plans,
  devices,
  bankCards,
  onRefresh,
  onToast,
}: Props) {
  const [tab, setTab] = useState<
    "sensors" | "sync" | "sans" | "prices" | "lockers" | "templates" | "security"
  >("sensors");

  const [prices, setPrices] = useState(settings.prices);
  const [behavior, setBehavior] = useState(settings.behavior);
  const [formFields, setFormFields] = useState(settings.form_fields);
  const [security, setSecurity] = useState({
    ...settings.security,
    lock_desk_sans_filter: settings.security.lock_desk_sans_filter ?? false,
  });
  const [backup, setBackup] = useState(settings.backup);
  const [syncCfg, setSyncCfg] = useState(settings.sync);
  const [gymName, setGymName] = useState(settings.gym?.gym_name ?? "باشگاه XRO");

  const [diag, setDiag] = useState<NetworkDiagReport | null>(null);
  const [diagLoading, setDiagLoading] = useState(false);
  const [gymSetup, setGymSetup] = useState<GymSetupReport | null>(null);
  const [gymSetupLoading, setGymSetupLoading] = useState(false);

  const [newBankCard, setNewBankCard] = useState("");
  const [editBankId, setEditBankId] = useState<number | null>(null);
  const [editBankName, setEditBankName] = useState("");
  const [buffetItems, setBuffetItems] = useState<BuffetItem[]>([]);
  const [editBuffet, setEditBuffet] = useState<BuffetItem>({ id: 0, name: "", price: 0, is_active: true });

  const loadBuffetItems = () => api.listBuffetItems().then(setBuffetItems);

  useEffect(() => {
    loadBuffetItems();
  }, []);
  const [editDevice, setEditDevice] = useState<DeviceConfig | null>(null);
  const [newSans, setNewSans] = useState<Sans>({
    id: 0,
    title: "",
    start_time: "08:00",
    end_time: "22:00",
    allowed_gender: "both",
    cross_entry_mode: "same_only",
    allowed_other_sans_ids: [],
    is_active: true,
  });

  const [newPlan, setNewPlan] = useState<Plan>({
    id: 0,
    title: "",
    sans_id: sansList[0]?.id ?? 1,
    sans_title: "",
    session_count: 12,
    duration_days: 30,
    price: 800000,
    is_active: true,
  });

  const [oldPin, setOldPin] = useState("");
  const [newPin, setNewPin] = useState("");
  const [autostartOn, setAutostartOn] = useState(false);

  useEffect(() => {
    isAutostartEnabled().then(setAutostartOn).catch(() => {});
  }, []);

  const saveKey = async (key: string, val: unknown) => {
    await api.saveSetting(key, val);
    onToast("تنظیمات ذخیره شد");
    onRefresh();
  };

  const runDiag = async () => {
    setDiagLoading(true);
    try {
      setDiag(await api.diagnoseNetwork());
    } catch (e) {
      onToast(String(e));
    } finally {
      setDiagLoading(false);
    }
  };

  const runAutoFix = async () => {
    try {
      onToast(await api.autoFixNetwork());
      runDiag();
    } catch (e) {
      onToast(String(e));
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-1.5 bg-[#0c1728] border border-[#192c4a] rounded-2xl p-2">
        {[
          { id: "sensors", label: "سنسورها و شبکه", icon: Cpu },
          { id: "sans", label: "سانس‌ها", icon: Sliders },
          { id: "prices", label: "شهریه و کارت بانکی", icon: Tag },
          { id: "lockers", label: "کمد و فرم", icon: KeyRound },
          { id: "templates", label: "قالب‌های آماده", icon: LayoutTemplate },
          { id: "sync", label: "وب‌سرور", icon: Cloud },
          { id: "security", label: "رمز و بکاپ", icon: Lock },
        ].map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id as typeof tab)}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold transition ${
              tab === t.id
                ? "bg-sky-600 text-white"
                : "text-slate-300 hover:bg-[#132440] hover:text-slate-100"
            }`}
          >
            <t.icon className="w-4 h-4" />
            <span>{t.label}</span>
          </button>
        ))}
      </div>

      <div className="rounded-2xl bg-[#0c1728] border border-[#192c4a] p-6 space-y-6">
        {tab === "sensors" && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-bold text-slate-100 text-sm">
                  لیست سنسورها (بوق بزنید و نقش هر دستگاه را مشخص کنید)
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  سرور TCP روی پورت {behavior.tcp_port} فعال است
                </p>
              </div>
              <div className="flex gap-2">
                <button
                  onClick={runDiag}
                  disabled={diagLoading}
                  className="px-3.5 py-2 rounded-xl bg-sky-500/15 hover:bg-sky-500/20 text-sky-300 border border-sky-500/30 text-xs font-bold flex items-center gap-1.5"
                >
                  <Activity className="w-4 h-4" />
                  تشخیص و عیب‌یابی شبکه
                </button>
                <button
                  onClick={runAutoFix}
                  className="px-3.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold flex items-center gap-1.5"
                >
                  <Wrench className="w-4 h-4" />
                  تنظیم خودکار IP شبکه
                </button>
                <button
                  disabled={gymSetupLoading}
                  onClick={async () => {
                    setGymSetupLoading(true);
                    try {
                      const rep = await api.gymArrivalSetup();
                      setGymSetup(rep);
                      onRefresh();
                      onToast(
                        rep.all_ok
                          ? "راه‌اندازی و همگام‌سازی کامل باشگاه با موفقیت انجام شد"
                          : "راه‌اندازی انجام شد — برخی موارد نیاز به بررسی دارند"
                      );
                    } catch (e) {
                      onToast(String(e));
                    } finally {
                      setGymSetupLoading(false);
                    }
                  }}
                  className="px-4 py-2 rounded-xl bg-gradient-to-l from-sky-500 to-indigo-600 hover:from-sky-600 hover:to-indigo-700 text-white text-xs font-extrabold flex items-center gap-1.5 shadow-lg shadow-sky-500/20 disabled:opacity-60"
                >
                  <Rocket className="w-4 h-4" />
                  {gymSetupLoading ? "در حال راه‌اندازی باشگاه..." : "راه‌اندازی کامل در باشگاه (تک‌کلیک)"}
                </button>
                <button
                  onClick={async () => {
                    try {
                      onToast(await api.optimizeSensorFingerprints());
                    } catch (e) {
                      onToast(String(e));
                    }
                  }}
                  className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5"
                >
                  <Fingerprint className="w-4 h-4" />
                  بهینه‌سازی حافظه سنسورها
                </button>
              </div>
            </div>

            {gymSetup && (
              <div
                className={`rounded-2xl border p-4 space-y-2.5 text-xs ${
                  gymSetup.all_ok
                    ? "bg-emerald-500/10 border-emerald-500/35"
                    : "bg-amber-500/10 border-amber-500/35"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-extrabold text-sm text-white">
                    {gymSetup.all_ok
                      ? "همه بخش‌های باشگاه آماده به کار هستند"
                      : "گزارش راه‌اندازی باشگاه (موارد خطا را بررسی کنید):"}
                  </span>
                  <button
                    onClick={() => setGymSetup(null)}
                    className="text-slate-400 hover:text-white"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <div className="space-y-1.5">
                  {gymSetup.steps.map((st, idx) => (
                    <div
                      key={idx}
                      className={`flex items-start gap-2 rounded-xl px-3 py-2 border ${
                        st.ok
                          ? "bg-emerald-500/10 border-emerald-500/25 text-emerald-200"
                          : "bg-rose-500/15 border-rose-500/35 text-rose-200"
                      }`}
                    >
                      {st.ok ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                      ) : (
                        <XCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                      )}
                      <div>
                        <div className="font-bold">{st.title}</div>
                        <div className="opacity-90 mt-0.5">{st.detail}</div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {diag && (
              <div
                className={`rounded-2xl border p-4 space-y-2 text-xs ${
                  diag.ok
                    ? "bg-emerald-500/150/15 border-emerald-500/30 text-emerald-200"
                    : "bg-amber-500/150/15 border-amber-500/30 text-amber-200"
                }`}
              >
                <div className="font-bold text-sm">
                  {diag.ok ? "شبکه و سنسورها سالم هستند" : "موارد نیازمند بررسی:"}
                </div>
                <div>IPهای سیستم: {diag.local_ips.join(" ، ") || "—"}</div>
                <div>سنسورهای متصل: {diag.connected_sensors.join(" ، ") || "هیچ‌کدام"}</div>
                <div>سنسورهای یافت‌شده در شبکه: {diag.discovered_ips.join(" ، ") || "هیچ‌کدام"}</div>
                {diag.issues.map((iss, i) => (
                  <div key={i} className="font-semibold text-rose-400">
                    • {iss}
                  </div>
                ))}
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {devices.map((d) => (
                <div key={d.id} className="rounded-2xl border border-[#1a2e4d] p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="font-bold text-slate-100 text-sm">{d.title}</div>
                      <div className="text-xs font-mono text-slate-400">
                        {d.ip}:{d.port} (ID: {d.id})
                      </div>
                    </div>
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${
                        d.connected
                          ? "bg-emerald-500/15 text-emerald-400"
                          : "bg-rose-500/15 text-rose-400"
                      }`}
                    >
                      {d.connected ? "متصل" : "قطع"}
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    <Select
                      className="flex-1"
                      value={d.role}
                      onChange={async (role) => {
                        await api.saveDevice({ ...d, role });
                        onToast(`نقش دستگاه ${d.ip} ذخیره شد`);
                        onRefresh();
                      }}
                      options={[
                        { value: "entrance", label: "ورود / خروج / ثبت‌نام" },
                        { value: "locker", label: "باز کردن کمدها" },
                      ]}
                    />
                    <button
                      onClick={async () => {
                        try {
                          onToast(await api.testSensorBeep(d.id, d.ip));
                        } catch (e) {
                          onToast(String(e));
                        }
                      }}
                      className="px-3 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold flex items-center gap-1"
                    >
                      <Volume2 className="w-4 h-4" />
                      بوق
                    </button>
                    <button
                      onClick={() => setEditDevice({ ...d })}
                      title="ویرایش سنسور"
                      className="p-2.5 rounded-xl bg-[#132440] hover:bg-[#1a2f52] text-sky-300"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      onClick={async () => {
                        await api.deleteDevice(d.id);
                        onToast(`سنسور ${d.title} حذف شد`);
                        onRefresh();
                      }}
                      title="حذف سنسور"
                      className="p-2.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-400"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {editDevice && (
              <div className="rounded-2xl border border-sky-500/40 bg-[#0e1f38] p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-sm text-sky-200">ویرایش مشخصات سنسور</span>
                  <button onClick={() => setEditDevice(null)} className="text-slate-400 hover:text-white">
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                  <input
                    value={editDevice.title}
                    onChange={(e) => setEditDevice({ ...editDevice, title: e.target.value })}
                    placeholder="نام سنسور"
                    className="rounded-xl border border-[#1a2e4d] bg-[#0c1728] px-3 py-2 text-sm"
                  />
                  <input
                    value={editDevice.ip}
                    onChange={(e) => setEditDevice({ ...editDevice, ip: e.target.value })}
                    placeholder="IP سنسور"
                    className="rounded-xl border border-[#1a2e4d] bg-[#0c1728] px-3 py-2 text-sm text-left font-mono"
                  />
                  <input
                    type="number"
                    value={editDevice.port}
                    onChange={(e) => setEditDevice({ ...editDevice, port: Number(e.target.value) || 1500 })}
                    placeholder="پورت"
                    className="rounded-xl border border-[#1a2e4d] bg-[#0c1728] px-3 py-2 text-sm text-left font-mono"
                  />
                </div>
                <button
                  onClick={async () => {
                    await api.saveDevice(editDevice);
                    setEditDevice(null);
                    onToast("مشخصات سنسور ذخیره شد");
                    onRefresh();
                  }}
                  className="px-5 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold"
                >
                  ذخیره تغییرات سنسور
                </button>
              </div>
            )}
          </div>
        )}

        {tab === "sans" && (
          <div className="space-y-5">
            <div className="grid grid-cols-1 md:grid-cols-5 gap-2.5 items-end bg-[#0a1424] p-4 rounded-2xl border border-[#192c4a]">
              <input
                value={newSans.title}
                onChange={(e) => setNewSans({ ...newSans, title: e.target.value })}
                placeholder="نام سانس"
                className="rounded-xl border border-[#1a2e4d] bg-[#0c1728] px-3 py-2.5 text-sm"
              />
              <TimePicker
                value={newSans.start_time}
                onChange={(v) => setNewSans({ ...newSans, start_time: v })}
                placeholder="ساعت شروع"
              />
              <TimePicker
                value={newSans.end_time}
                onChange={(v) => setNewSans({ ...newSans, end_time: v })}
                placeholder="ساعت پایان"
              />
              <Select
                value={newSans.allowed_gender}
                onChange={(v) => setNewSans({ ...newSans, allowed_gender: v })}
                options={[
                  { value: "both", label: "آقا و خانم" },
                  { value: "male", label: "فقط آقا" },
                  { value: "female", label: "فقط خانم" },
                ]}
              />
              <Select
                value={newSans.cross_entry_mode}
                onChange={(v) => setNewSans({ ...newSans, cross_entry_mode: v })}
                options={[
                  { value: "same_only", label: "فقط همین سانس" },
                  { value: "custom", label: "سانس‌های انتخابی" },
                  { value: "all", label: "مجاز در همه سانس‌ها" },
                ]}
              />
              {newSans.cross_entry_mode === "custom" && (
                <div className="md:col-span-5 flex flex-wrap items-center gap-4 rounded-xl bg-[#0c1728] border border-sky-500/30 px-3.5 py-2.5">
                  <span className="text-xs font-bold text-sky-300">
                    مجاز به ورود در سانس‌های دیگر:
                  </span>
                  {sansList
                    .filter((s) => s.is_active && s.id !== newSans.id)
                    .map((s) => {
                      const ids = newSans.allowed_other_sans_ids ?? [];
                      const checked = ids.includes(s.id);
                      return (
                        <Checkbox
                          key={s.id}
                          checked={checked}
                          onChange={(on) =>
                            setNewSans({
                              ...newSans,
                              allowed_other_sans_ids: on
                                ? [...ids, s.id]
                                : ids.filter((x) => x !== s.id),
                            })
                          }
                          label={s.title}
                        />
                      );
                    })}
                </div>
              )}
              <div className="md:col-span-5 grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="flex items-center gap-2">
                  <span className="text-xs text-slate-400 shrink-0">شروع پنجشنبه (اختیاری):</span>
                  <TimePicker
                    className="flex-1"
                    value={newSans.thu_start_time ?? ""}
                    onChange={(v) => setNewSans({ ...newSans, thu_start_time: v })}
                    placeholder="مثل روزهای عادی"
                    allowClear
                  />
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-xs text-slate-400 shrink-0">پایان پنجشنبه (اختیاری):</span>
                  <TimePicker
                    className="flex-1"
                    value={newSans.thu_end_time ?? ""}
                    onChange={(v) => setNewSans({ ...newSans, thu_end_time: v })}
                    placeholder="مثل روزهای عادی"
                    allowClear
                  />
                </div>
              </div>
              <div className="md:col-span-5 flex gap-2">
                <button
                  onClick={async () => {
                    if (!newSans.title.trim()) return;
                    await api.saveSans(newSans);
                    onToast(newSans.id > 0 ? "سانس ویرایش شد" : "سانس جدید ذخیره شد");
                    setNewSans({
                      id: 0,
                      title: "",
                      start_time: "08:00",
                      end_time: "22:00",
                      allowed_gender: "both",
                      cross_entry_mode: "same_only",
                      allowed_other_sans_ids: [],
                      is_active: true,
                    });
                    onRefresh();
                  }}
                  className="flex-1 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-bold text-sm flex items-center justify-center gap-1"
                >
                  <Plus className="w-4 h-4" /> {newSans.id > 0 ? "ذخیره ویرایش سانس" : "افزودن سانس"}
                </button>
                {newSans.id > 0 && (
                  <button
                    onClick={() =>
                      setNewSans({
                        id: 0,
                        title: "",
                        start_time: "08:00",
                        end_time: "22:00",
                        allowed_gender: "both",
                        cross_entry_mode: "same_only",
                        allowed_other_sans_ids: [],
                        is_active: true,
                      })
                    }
                    className="px-4 py-2.5 rounded-xl bg-[#132440] text-slate-300 text-sm"
                  >
                    انصراف
                  </button>
                )}
              </div>
            </div>
            <div className="space-y-2">
              {sansList.filter((s) => s.is_active).map((s) => (
                <div key={s.id} className="rounded-xl border border-[#1a2e4d] p-3.5 flex flex-wrap items-center justify-between gap-2 text-sm">
                  <div>
                    <span className="font-bold text-slate-100">{s.title}</span>
                    <span className="text-slate-400 text-xs mr-3">
                      {s.start_time} تا {s.end_time}
                      {s.thu_start_time || s.thu_end_time
                        ? ` (پنجشنبه: ${s.thu_start_time || s.start_time} تا ${s.thu_end_time || s.end_time})`
                        : ""}{" "}
                      • {s.allowed_gender === "male" ? "فقط آقا" : s.allowed_gender === "female" ? "فقط خانم" : "هر دو"} •{" "}
                      {s.cross_entry_mode === "all"
                        ? "همه سانس‌ها"
                        : s.cross_entry_mode === "custom"
                        ? `مجاز در: ${
                            (s.allowed_other_sans_ids ?? [])
                              .map((id) => sansList.find((x) => x.id === id)?.title)
                              .filter(Boolean)
                              .join("، ") || "فقط همین سانس"
                          }`
                        : "فقط همین سانس"}
                    </span>
                  </div>
                  <div className="flex gap-1.5">
                    <button
                      onClick={() => setNewSans({ ...s })}
                      className="px-2.5 py-1.5 rounded-lg bg-[#132440] hover:bg-[#1a2f52] text-sky-300 text-xs font-semibold flex items-center gap-1"
                    >
                      <Pencil className="w-3.5 h-3.5" /> ویرایش
                    </button>
                    <button
                      onClick={async () => {
                        await api.deleteSans(s.id);
                        onToast(`سانس «${s.title}» حذف شد`);
                        onRefresh();
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-rose-400 text-xs font-semibold flex items-center gap-1"
                    >
                      <Trash2 className="w-3.5 h-3.5" /> حذف
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {tab === "prices" && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 bg-[#0a1424] p-4 rounded-2xl border border-[#192c4a]">
              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1">قیمت سانس آزاد</label>
                <NumberInput
                  value={prices.drop_in_price}
                  onChange={(v) => setPrices({ ...prices, drop_in_price: v })}
                  suffix="ت"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1">قیمت کارت</label>
                <NumberInput
                  value={prices.card_price}
                  onChange={(v) => setPrices({ ...prices, card_price: v })}
                  suffix="ت"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1">قیمت برنامه</label>
                <NumberInput
                  value={prices.program_price}
                  onChange={(v) => setPrices({ ...prices, program_price: v })}
                  suffix="ت"
                />
              </div>
              <button
                onClick={() => saveKey("prices", prices)}
                className="md:col-span-3 py-2 rounded-xl bg-sky-600 text-white font-bold text-sm"
              >
                ذخیره قیمت‌های پایه
              </button>
            </div>

            <div className="rounded-2xl border border-[#1a2e4d] p-4 space-y-3">
              <h4 className="font-bold text-slate-100 text-sm flex items-center gap-2">
                <CreditCard className="w-4 h-4 text-sky-600" />
                کارت‌های بانکی (برای انتخاب در پرداخت کارت‌به‌کارت)
              </h4>
              <div className="flex gap-2">
                <input
                  value={newBankCard}
                  onChange={(e) => setNewBankCard(e.target.value)}
                  placeholder="نام صاحب کارت (مثلاً: کارت مامان، کارت باشگاه)"
                  className="flex-1 rounded-xl border border-[#1a2e4d] px-3.5 py-2 text-sm"
                />
                <button
                  onClick={async () => {
                    if (!newBankCard.trim()) return;
                    await api.saveBankCard(newBankCard);
                    setNewBankCard("");
                    onToast("کارت بانکی اضافه شد");
                    onRefresh();
                  }}
                  className="px-4 py-2 rounded-xl bg-sky-600 text-white text-sm font-bold"
                >
                  افزودن
                </button>
              </div>
              <div className="flex flex-wrap gap-2">
                {bankCards.map((c) => (
                  <span
                    key={c.id}
                    className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-sky-500/15 border border-sky-500/30 text-sky-200 text-xs font-bold"
                  >
                    {editBankId === c.id ? (
                      <>
                        <input
                          value={editBankName}
                          onChange={(e) => setEditBankName(e.target.value)}
                          className="w-32 rounded bg-[#0c1728] border border-sky-500/40 px-2 py-0.5 text-xs"
                        />
                        <button
                          onClick={async () => {
                            await api.updateBankCard(c.id, editBankName);
                            setEditBankId(null);
                            onToast("نام کارت ویرایش شد");
                            onRefresh();
                          }}
                          className="text-emerald-400"
                        >
                          ذخیره
                        </button>
                      </>
                    ) : (
                      <>
                        {c.name}
                        <button
                          onClick={() => {
                            setEditBankId(c.id);
                            setEditBankName(c.name);
                          }}
                          className="text-sky-400 hover:text-sky-200"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={async () => {
                            await api.deleteBankCard(c.id);
                            onToast("کارت حذف شد");
                            onRefresh();
                          }}
                          className="text-rose-400 hover:text-rose-300"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}
                  </span>
                ))}
              </div>
            </div>

            <div className="bg-[#0a1424] p-4 rounded-2xl border border-[#192c4a] space-y-3">
              <div className="text-xs font-extrabold text-amber-300 flex items-center gap-1.5">
                <Coffee className="w-4 h-4" />
                مدیریت آیتم‌های بوفه (قهوه، آب کوچک، آب بزرگ و...)
              </div>
              <div className="grid grid-cols-1 md:grid-cols-4 gap-2">
                <input
                  value={editBuffet.name}
                  onChange={(e) => setEditBuffet({ ...editBuffet, name: e.target.value })}
                  placeholder="نام آیتم بوفه (مثلاً شکلات، قهوه...)"
                  className="md:col-span-2 rounded-xl border border-[#1a2e4d] bg-[#0c1728] px-3 py-2 text-sm"
                />
                <NumberInput
                  value={editBuffet.price}
                  onChange={(v) => setEditBuffet({ ...editBuffet, price: v })}
                  suffix="ت"
                />
                <div className="flex gap-1.5">
                  <button
                    onClick={async () => {
                      if (!editBuffet.name.trim()) return;
                      await api.saveBuffetItem(editBuffet);
                      onToast(editBuffet.id > 0 ? "آیتم بوفه ویرایش شد" : "آیتم بوفه اضافه شد");
                      setEditBuffet({ id: 0, name: "", price: 0, is_active: true });
                      loadBuffetItems();
                    }}
                    className="flex-1 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold"
                  >
                    {editBuffet.id > 0 ? "ذخیره" : "افزودن آیتم"}
                  </button>
                  {editBuffet.id > 0 && (
                    <button
                      onClick={() => setEditBuffet({ id: 0, name: "", price: 0, is_active: true })}
                      className="px-2.5 py-2 rounded-xl bg-[#132440] text-slate-300 text-xs"
                    >
                      لغو
                    </button>
                  )}
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                {buffetItems.map((it) => (
                  <div
                    key={it.id}
                    className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-amber-500/15 border border-amber-500/35 text-xs text-amber-200 font-bold"
                  >
                    <span>{it.name}</span>
                    <span className="text-white font-mono">{it.price.toLocaleString("fa-IR")} ت</span>
                    <button
                      onClick={() => setEditBuffet({ ...it })}
                      className="text-sky-300 hover:text-white"
                      title="ویرایش"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={async () => {
                        await api.deleteBuffetItem(it.id);
                        onToast(`«${it.name}» از بوفه حذف شد`);
                        loadBuffetItems();
                      }}
                      className="text-rose-400 hover:text-rose-300"
                      title="حذف"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-5 gap-2.5 bg-[#0a1424] p-4 rounded-2xl border border-[#192c4a]">
              <input
                value={newPlan.title}
                onChange={(e) => setNewPlan({ ...newPlan, title: e.target.value })}
                placeholder="عنوان شهریه"
                className="rounded-xl border border-[#1a2e4d] bg-[#0c1728] px-3 py-2 text-sm"
              />
              <Select
                value={String(newPlan.sans_id)}
                onChange={(v) => setNewPlan({ ...newPlan, sans_id: Number(v) })}
                options={sansList.map((s) => ({ value: String(s.id), label: s.title }))}
              />
              <NumberInput
                value={newPlan.session_count}
                onChange={(v) => setNewPlan({ ...newPlan, session_count: Math.max(1, v) })}
                min={1}
                formatThousands={false}
                suffix="جلسه"
              />
              <NumberInput
                value={newPlan.duration_days}
                onChange={(v) => setNewPlan({ ...newPlan, duration_days: Math.max(1, v) })}
                min={1}
                formatThousands={false}
                suffix="روز"
              />
              <NumberInput
                value={newPlan.price}
                onChange={(v) => setNewPlan({ ...newPlan, price: v })}
                suffix="ت"
              />
              <div className="md:col-span-5 flex gap-2">
                <button
                  onClick={async () => {
                    if (!newPlan.title.trim()) return;
                    await api.savePlan(newPlan);
                    onToast(newPlan.id > 0 ? "شهریه ویرایش شد" : "شهریه جدید اضافه شد");
                    setNewPlan({
                      id: 0,
                      title: "",
                      sans_id: sansList[0]?.id ?? 1,
                      sans_title: "",
                      session_count: 12,
                      duration_days: 30,
                      price: 800000,
                      is_active: true,
                    });
                    onRefresh();
                  }}
                  className="flex-1 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-bold text-sm"
                >
                  {newPlan.id > 0 ? "ذخیره ویرایش شهریه" : "افزودن شهریه"}
                </button>
                {newPlan.id > 0 && (
                  <button
                    onClick={() =>
                      setNewPlan({
                        id: 0,
                        title: "",
                        sans_id: sansList[0]?.id ?? 1,
                        sans_title: "",
                        session_count: 12,
                        duration_days: 30,
                        price: 800000,
                        is_active: true,
                      })
                    }
                    className="px-4 py-2 rounded-xl bg-[#132440] text-slate-300 text-sm"
                  >
                    انصراف
                  </button>
                )}
              </div>
            </div>

            <div className="space-y-2">
              {plans.filter((p) => p.is_active).map((p) => (
                <div key={p.id} className="rounded-xl border border-[#1a2e4d] p-3 flex flex-wrap items-center justify-between gap-2 text-sm">
                  <div>
                    <span className="font-bold text-slate-100">{p.title} ({p.sans_title})</span>
                    <span className="text-xs text-slate-400 mr-3">
                      {p.session_count} جلسه / {p.duration_days} روز —{" "}
                      <strong className="text-sky-300">{p.price.toLocaleString("fa-IR")} تومان</strong>
                    </span>
                  </div>
                  <div className="flex gap-1.5">
                    <button
                      onClick={() => setNewPlan({ ...p })}
                      className="px-2.5 py-1.5 rounded-lg bg-[#132440] hover:bg-[#1a2f52] text-sky-300 text-xs font-semibold flex items-center gap-1"
                    >
                      <Pencil className="w-3.5 h-3.5" /> ویرایش
                    </button>
                    <button
                      onClick={async () => {
                        await api.deletePlan(p.id);
                        onToast(`شهریه «${p.title}» حذف شد`);
                        onRefresh();
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-rose-400 text-xs font-semibold flex items-center gap-1"
                    >
                      <Trash2 className="w-3.5 h-3.5" /> حذف
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {tab === "lockers" && (
          <div className="space-y-6 max-w-xl">
            <div className="space-y-3">
              <h3 className="font-bold text-slate-100 text-sm">الگوریتم واگذاری کمد</h3>
              <Select
                value={behavior.locker_algorithm}
                onChange={(v) =>
                  setBehavior({
                    ...behavior,
                    locker_algorithm: v as SettingsMap["behavior"]["locker_algorithm"],
                  })
                }
                options={[
                  { value: "circular", label: "چرخشی (کم‌استفاده‌ترین کمد آزاد)" },
                  { value: "lowest", label: "از کمترین شماره آزاد" },
                  { value: "manual", label: "دستی" },
                ]}
              />
              <button
                onClick={() => saveKey("behavior", behavior)}
                className="px-5 py-2 rounded-xl bg-sky-600 text-white font-bold text-sm"
              >
                ذخیره
              </button>
            </div>

            <div className="space-y-3 pt-4 border-t border-[#152642]">
              <h3 className="font-bold text-slate-100 text-sm">فیلدهای فرم ثبت‌نام</h3>
              {(
                [
                  ["father_name", "نام پدر"],
                  ["mobile", "شماره تماس"],
                  ["national_code", "کد ملی"],
                  ["home_phone", "شماره منزل"],
                  ["birth_date", "تاریخ تولد"],
                  ["notes", "توضیحات"],
                ] as const
              ).map(([k, lbl]) => (
                <div key={k} className="flex items-center justify-between text-sm">
                  <span className="font-medium text-slate-200">{lbl}</span>
                  <Select
                    className="w-36"
                    value={formFields[k] ?? "optional"}
                    onChange={(v) =>
                      setFormFields({ ...formFields, [k]: v as FieldVisibility })
                    }
                    options={[
                      { value: "required", label: "اجباری" },
                      { value: "optional", label: "اختیاری" },
                      { value: "hidden", label: "مخفی" },
                    ]}
                  />
                </div>
              ))}
              <button
                onClick={() => saveKey("form_fields", formFields)}
                className="px-5 py-2 rounded-xl bg-sky-600 text-white font-bold text-sm"
              >
                ذخیره
              </button>
            </div>
          </div>
        )}

        {tab === "templates" && (
          <div className="space-y-5 max-w-xl">
            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1.5">
                نام باشگاه (برای نمایش روی سنسور و گزارش‌ها)
              </label>
              <div className="flex gap-2">
                <input
                  value={gymName}
                  onChange={(e) => setGymName(e.target.value)}
                  className="flex-1 rounded-xl border border-[#1a2e4d] px-3.5 py-2.5 text-sm"
                />
                <button
                  onClick={() => saveKey("gym", { gym_name: gymName })}
                  className="px-4 py-2.5 rounded-xl bg-sky-600 text-white text-sm font-bold"
                >
                  ذخیره نام
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2">
              <div className="md:col-span-2 rounded-2xl border border-sky-500/40 bg-[#0e1f38] p-4 space-y-3">
                <div className="font-extrabold text-sky-200 text-sm">
                  قالب اختصاصی باشگاه «استایل» (تعرفه‌های رسمی)
                </div>
                <p className="text-xs text-slate-300 leading-relaxed">
                  بانوان صبح (۸ تا ۱۴) • بانوان عصر (۱۴ تا ۱۸:۴۵ / پنجشنبه ۱۸:۳۰ با مجوز ورود صبح) • آقایان (۱۸:۴۵ / پنجشنبه ۱۸:۳۰ تا ۲۳) • تمامی شهریه‌های ۸ تا ۲۴ جلسه + خصوصی + سانس آزاد ۳۵۰ت + برنامه ۱م + رمز ۸۷۸۷
                </p>
                <button
                  onClick={async () => {
                    onToast(await api.applyTemplate("style", "استایل"));
                    onRefresh();
                  }}
                  className="w-full py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold"
                >
                  بارگذاری قالب باشگاه استایل
                </button>
              </div>

              <div className="rounded-2xl border border-[#1a2e4d] p-4 space-y-3">
                <div className="font-bold text-slate-100 text-sm">قالب دو سانس (بانوان + آقایان)</div>
                <p className="text-xs text-slate-400">
                  سانس بانوان صبح و آقایان عصر همراه با شهریه‌های ۱۲، ۱۶ و ۲۶ جلسه‌ای
                </p>
                <button
                  onClick={async () => {
                    onToast(await api.applyTemplate("two_sans", gymName));
                    onRefresh();
                  }}
                  className="w-full py-2 rounded-xl bg-sky-500/15 hover:bg-sky-500/20 text-sky-300 border border-sky-500/30 text-xs font-bold"
                >
                  بارگذاری این قالب
                </button>
              </div>

              <div className="rounded-2xl border border-[#1a2e4d] p-4 space-y-3">
                <div className="font-bold text-slate-100 text-sm">قالب تک‌سانس آزاد</div>
                <p className="text-xs text-slate-400">
                  یک سانس یکسره از صبح تا شب با شهریه ۱۲ جلسه‌ای و ماهانه
                </p>
                <button
                  onClick={async () => {
                    onToast(await api.applyTemplate("single_sans", gymName));
                    onRefresh();
                  }}
                  className="w-full py-2 rounded-xl bg-sky-500/15 hover:bg-sky-500/20 text-sky-300 border border-sky-500/30 text-xs font-bold"
                >
                  بارگذاری این قالب
                </button>
              </div>
            </div>
          </div>
        )}

        {tab === "sync" && (
          <div className="space-y-4 max-w-xl">
            <h3 className="font-bold text-slate-100 text-sm">همگام‌سازی با وب‌سرور</h3>
            <Checkbox
              checked={syncCfg.enabled}
              onChange={(v) => setSyncCfg({ ...syncCfg, enabled: v })}
              label="فعال‌سازی همگام‌سازی خودکار"
            />
            <input
              value={syncCfg.server_url}
              onChange={(e) => setSyncCfg({ ...syncCfg, server_url: e.target.value })}
              placeholder="https://gym-api.yourdomain.com"
              className="w-full rounded-xl border border-[#1a2e4d] px-3.5 py-2.5 text-sm text-left"
            />
            <input
              value={syncCfg.api_key}
              onChange={(e) => setSyncCfg({ ...syncCfg, api_key: e.target.value })}
              placeholder="API Key"
              className="w-full rounded-xl border border-[#1a2e4d] px-3.5 py-2.5 text-sm text-left"
            />
            <div className="flex gap-2">
              <button
                onClick={() => saveKey("sync", syncCfg)}
                className="px-5 py-2.5 rounded-xl bg-sky-600 text-white font-bold text-sm flex items-center gap-2"
              >
                <Save className="w-4 h-4" />
                ذخیره
              </button>
              <button
                onClick={async () => {
                  try {
                    onToast(await api.pushCloudSync());
                    onRefresh();
                  } catch (e) {
                    onToast(String(e));
                  }
                }}
                className="px-4 py-2.5 rounded-xl bg-[#132440] text-slate-100 font-bold text-sm"
              >
                تست همگام‌سازی
              </button>
            </div>
            {syncCfg.last_sync_at && (
              <p className="text-xs text-emerald-400">آخرین همگام‌سازی: {syncCfg.last_sync_at}</p>
            )}
          </div>
        )}

        {tab === "security" && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="space-y-3.5">
              <h3 className="font-bold text-slate-100 text-sm">قفل رمز بخش‌ها</h3>
              {(
                [
                  ["lock_mali", "رمز برای بخش مالی"],
                  ["lock_notebook", "رمز برای دفتر مدیریت"],
                  ["lock_settings", "رمز برای تنظیمات"],
                  ["lock_drop_in", "رمز برای سانس آزاد"],
                  ["lock_desk_sans_filter", "رمز برای تغییر فیلتر سانس صفحه اصلی"],
                ] as const
              ).map(([k, lbl]) => (
                <div key={k}>
                  <Checkbox
                    checked={Boolean(security[k])}
                    onChange={(v) => setSecurity({ ...security, [k]: v })}
                    label={lbl}
                  />
                </div>
              ))}
              <button
                onClick={() => saveKey("security", security)}
                className="px-4 py-2 rounded-xl bg-sky-600 text-white font-bold text-sm"
              >
                ذخیره
              </button>

              <div className="pt-4 border-t border-[#152642] space-y-2.5">
                <h4 className="font-bold text-sm text-slate-100">اجرای خودکار با ویندوز</h4>
                <Switch
                  checked={autostartOn}
                  onChange={async (on) => {
                    try {
                      if (on) await enableAutostart();
                      else await disableAutostart();
                      setAutostartOn(on);
                      onToast(
                        on
                          ? "برنامه روی استارتاپ ویندوز تنظیم شد"
                          : "اجرای خودکار با ویندوز غیرفعال شد"
                      );
                    } catch (e) {
                      onToast(String(e));
                    }
                  }}
                  label="اجرای خودکار XRO-GYM هنگام روشن شدن سیستم"
                />
              </div>

              <div className="pt-4 border-t border-[#152642] space-y-2.5">
                <h4 className="font-bold text-sm text-slate-100">تغییر رمز مدیریت</h4>
                <input
                  type="password"
                  value={oldPin}
                  onChange={(e) => setOldPin(e.target.value)}
                  placeholder="رمز فعلی"
                  className="w-full rounded-xl border border-[#1a2e4d] px-3 py-2 text-sm"
                />
                <input
                  type="password"
                  value={newPin}
                  onChange={(e) => setNewPin(e.target.value)}
                  placeholder="رمز جدید"
                  className="w-full rounded-xl border border-[#1a2e4d] px-3 py-2 text-sm"
                />
                <button
                  onClick={async () => {
                    try {
                      await api.changePassword(oldPin, newPin);
                      setOldPin("");
                      setNewPin("");
                      onToast("رمز مدیریت تغییر کرد");
                    } catch (e) {
                      onToast(String(e));
                    }
                  }}
                  className="px-4 py-2 rounded-xl bg-slate-800 text-white font-bold text-sm"
                >
                  تغییر رمز
                </button>
              </div>
            </div>

            <div className="space-y-4">
              <h3 className="font-bold text-slate-100 text-sm flex items-center gap-2">
                <DatabaseBackup className="w-5 h-5 text-sky-600" />
                بکاپ خودکار
              </h3>
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  تعداد نگهداری آخرین بکاپ‌ها
                </label>
                <NumberInput
                  className="w-36"
                  min={1}
                  max={50}
                  value={backup.max_backups}
                  onChange={(v) => setBackup({ ...backup, max_backups: Math.max(1, v) })}
                  formatThousands={false}
                  showSteppers
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  مسیر پوشه بکاپ
                </label>
                <input
                  value={backup.folder}
                  onChange={(e) => setBackup({ ...backup, folder: e.target.value })}
                  placeholder="D:\GymBackups"
                  className="w-full rounded-xl border border-[#1a2e4d] px-3 py-2 text-sm text-left"
                />
              </div>
              <div className="flex gap-2">
                <button
                  onClick={() => saveKey("backup", backup)}
                  className="px-4 py-2 rounded-xl bg-sky-600 text-white font-bold text-sm"
                >
                  ذخیره
                </button>
                <button
                  onClick={async () => {
                    const p = await api.triggerBackup();
                    onToast(`بکاپ ذخیره شد: ${p}`);
                  }}
                  className="px-4 py-2 rounded-xl bg-emerald-600 text-white font-bold text-sm"
                >
                  بکاپ همین الان
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
