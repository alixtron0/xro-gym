import { useEffect, useRef, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { enable as enableAutostart, isEnabled as isAutostartEnabled } from "@tauri-apps/plugin-autostart";
import {
  Activity,
  AlertTriangle,
  BookOpen,
  Clock,
  Dumbbell,
  GraduationCap,
  KeyRound,
  Minus,
  Settings,
  Square,
  TrendingUp,
  User,
  Users,
  Wifi,
  WifiOff,
  X,
} from "lucide-react";
import { api } from "./lib/api";
import { isTutorialActive, setTutorialSandbox } from "./lib/tutorialSandbox";
import { offsetIsoDate, toJalaliDate } from "./lib/format";
import type { BankCard, CheckinRow, DeviceConfig, Plan, Sans, SettingsMap } from "./types";
import { MainDeskPage } from "./pages/MainDeskPage";
import { MembersPage } from "./pages/MembersPage";
import { NotebookPage } from "./pages/NotebookPage";
import { LockersPage } from "./pages/LockersPage";
import { MaliPage } from "./pages/MaliPage";
import { SettingsPage } from "./pages/SettingsPage";
import { MemberProfileModal } from "./components/MemberProfileModal";
import { DropInModal } from "./components/DropInModal";
import { BuffetModal } from "./components/BuffetModal";
import { PasswordModal } from "./components/PasswordModal";
import { TutorialOverlay } from "./components/TutorialOverlay";

type PageId = "desk" | "members" | "lockers" | "notebook" | "mali" | "settings";

export default function App() {
  const [page, setPage] = useState<PageId>("desk");
  const [settings, setSettings] = useState<SettingsMap | null>(null);
  const settingsRef = useRef<SettingsMap | null>(null);
  settingsRef.current = settings;
  const [sansList, setSansList] = useState<Sans[]>([]);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [devices, setDevices] = useState<DeviceConfig[]>([]);
  const [bankCards, setBankCards] = useState<BankCard[]>([]);
  const [checkins, setCheckins] = useState<CheckinRow[]>([]);
  const [sansFilter, setSansFilter] = useState("all");
  const [refreshTick, setRefreshTick] = useState(0);
  const [toast, setToast] = useState<string | null>(null);

  const capturingCardRef = useRef(false);

  // End-of-sans popup & deferred button state
  const [endSansModal, setEndSansModal] = useState<Sans | null>(null);
  const [endedSansPending, setEndedSansPending] = useState<Sans | null>(null);
  const promptedSansRef = useRef<Set<string>>(new Set());

  const [profileModal, setProfileModal] = useState<{
    open: boolean;
    memberId: number | null;
    prefillCard?: number | null;
    alertReason?: string | null;
    initialTab?: "info" | "subs" | "checkins" | "tx";
  }>({ open: false, memberId: null });
  const profileModalRef = useRef(profileModal);
  profileModalRef.current = profileModal;
  const [minimizedProfiles, setMinimizedProfiles] = useState<
    { key: string; label: string; memberId: number | null; prefillCard?: number | null; alertReason?: string | null }[]
  >([]);
  const [devMode, setDevMode] = useState(false);
  const devModeRef = useRef(false);
  devModeRef.current = devMode;
  const heldKeysRef = useRef<Set<string>>(new Set());
  const devSeqRef = useRef("");
  const [dropInOpen, setDropInOpen] = useState(false);
  const [buffetTarget, setBuffetTarget] = useState<CheckinRow | null>(null);
  const [closeConfirmOpen, setCloseConfirmOpen] = useState(false);
  const [tutorialOpen, setTutorialOpen] = useState(false);
  const [pendingLock, setPendingLock] = useState<{
    title: string;
    onUnlock: () => void;
  } | null>(null);
  const modalStateRef = useRef({
    dropInOpen: false,
    hasPendingLock: false,
    hasEndSans: false,
    closeConfirmOpen: false,
  });
  modalStateRef.current = {
    dropInOpen,
    hasPendingLock: Boolean(pendingLock),
    hasEndSans: Boolean(endSansModal),
    closeConfirmOpen,
  };

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 4500);
  };

  const loadAll = async () => {
    const [st, sn, pl, dv, ch, bc] = await Promise.all([
      api.getAllSettings(),
      api.listSans(),
      api.listPlans(),
      api.listDevices(),
      api.listTodayCheckins(),
      api.listBankCards(),
    ]);
    setSettings(st);
    setSansList(sn);
    setPlans(pl);
    setDevices(dv);
    setCheckins(ch);
    setBankCards(bc);
    setRefreshTick((t) => t + 1);
  };

  useEffect(() => {
    loadAll();
    isAutostartEnabled()
      .then((on) => {
        if (!on) enableAutostart().catch(() => {});
      })
      .catch(() => {});

    const unlistenScan = listen<{
      device_id: number;
      card_or_finger_id: number;
      auth_type: string;
      raw_cmd_low?: number;
      source_ip?: string;
    }>("sensor-scan", async (ev) => {
      if (capturingCardRef.current || isTutorialActive()) return;
      await processScan(
        ev.payload.card_or_finger_id,
        ev.payload.auth_type,
        ev.payload.device_id,
        ev.payload.source_ip,
        ev.payload.raw_cmd_low
      );
    });

    const unlistenStatus = listen("sensor-status", () => {
      api.listDevices().then(setDevices);
    });

    const unlistenClose = getCurrentWindow().onCloseRequested((event) => {
      event.preventDefault();
      setCloseConfirmOpen(true);
    });

    // Global keyboard shortcuts + hidden Dev Mode (Ctrl + X + Z held + type 8787)
    const onKeyDown = (e: KeyboardEvent) => {
      const code = e.code.toLowerCase();
      heldKeysRef.current.add(code);
      const holdingCombo =
        e.ctrlKey &&
        heldKeysRef.current.has("keyx") &&
        heldKeysRef.current.has("keyz");

      if (holdingCombo) {
        const digitMatch = e.code.match(/^(?:Digit|Numpad)(\d)$/);
        if (digitMatch) {
          e.preventDefault();
          devSeqRef.current = (devSeqRef.current + digitMatch[1]).slice(-4);
          if (devSeqRef.current === "8787") {
            devSeqRef.current = "";
            setDevMode((prev) => {
              const next = !prev;
              showToast(next ? "حالت Dev فعال شد" : "حالت Dev غیرفعال شد");
              return next;
            });
          }
        }
        return;
      }

      if (e.key === "Escape") {
        if (modalStateRef.current.closeConfirmOpen) {
          e.preventDefault();
          setCloseConfirmOpen(false);
          return;
        }
        if (modalStateRef.current.hasPendingLock) {
          e.preventDefault();
          setPendingLock(null);
          return;
        }
        if (modalStateRef.current.hasEndSans) {
          e.preventDefault();
          setEndSansModal(null);
          return;
        }
        if (modalStateRef.current.dropInOpen) {
          e.preventDefault();
          api.cancelFingerEnroll().catch(() => {});
          setDropInOpen(false);
          return;
        }
        if (profileModalRef.current.open) {
          e.preventDefault();
          api.cancelFingerEnroll().catch(() => {});
          setProfileModal({ open: false, memberId: null });
          return;
        }
      }

      const tag = (e.target as HTMLElement | null)?.tagName;
      const inInput = tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
      if (!inInput && !e.ctrlKey && !e.altKey) {
        if (e.key === "F1") { e.preventDefault(); navigate("desk"); }
        else if (e.key === "F2") { e.preventDefault(); navigate("members"); }
        else if (e.key === "F3") { e.preventDefault(); navigate("lockers"); }
        else if (e.key === "F4") { e.preventDefault(); navigate("notebook"); }
        else if (e.key === "F5") { e.preventDefault(); navigate("mali"); }
        else if (e.key === "F6") { e.preventDefault(); navigate("settings"); }
      }
      if (e.ctrlKey && !e.shiftKey && !e.altKey && code === "keyn") {
        e.preventDefault();
        setProfileModal({ open: true, memberId: null });
      }
      if (e.ctrlKey && !e.shiftKey && !e.altKey && code === "keyd") {
        e.preventDefault();
        setDropInOpen(true);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      heldKeysRef.current.delete(e.code.toLowerCase());
      if (!e.ctrlKey) {
        heldKeysRef.current.clear();
        devSeqRef.current = "";
      }
    };
    const onBlur = () => {
      heldKeysRef.current.clear();
      devSeqRef.current = "";
    };
    const onContextMenu = (e: MouseEvent) => {
      e.preventDefault();
    };
    window.addEventListener("contextmenu", onContextMenu);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);

    return () => {
      window.removeEventListener("contextmenu", onContextMenu);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
      unlistenScan.then((f) => f());
      unlistenStatus.then((f) => f());
      unlistenClose.then((f) => f());
    };
  }, []);

  // Periodic check for end-of-sans popup
  useEffect(() => {
    const checkSansEnd = () => {
      const now = new Date();
      const hhmm = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
      const isThu = now.getDay() === 4;
      const todayKey = offsetIsoDate(0);
      for (const s of sansList) {
        if (!s.is_active) continue;
        const endT = isThu && s.thu_end_time ? s.thu_end_time : s.end_time;
        const hasInside = checkins.some(
          (c) => c.status === "inside" && c.sans_title === s.title
        );
        const key = `${todayKey}-${s.id}`;
        if (hasInside && hhmm >= endT && !promptedSansRef.current.has(key)) {
          promptedSansRef.current.add(key);
          setEndSansModal(s);
          break;
        }
      }
    };
    const timer = setInterval(checkSansEnd, 30_000);
    return () => clearInterval(timer);
  }, [sansList, checkins]);

  const openScannedModal = (next: {
    open: boolean;
    memberId: number | null;
    prefillCard?: number | null;
    alertReason?: string | null;
  }) => {
    const cur = profileModalRef.current;
    if (
      cur.open &&
      (cur.memberId !== next.memberId || cur.prefillCard !== next.prefillCard)
    ) {
      const key = `${cur.memberId ?? "new"}-${cur.prefillCard ?? Date.now()}`;
      const label = cur.memberId
        ? `عضو #${cur.memberId}`
        : cur.prefillCard
        ? `کارت ${cur.prefillCard}`
        : "عضو جدید";
      setMinimizedProfiles((prev) => [
        ...prev.filter((x) => x.key !== key),
        {
          key,
          label,
          memberId: cur.memberId,
          prefillCard: cur.prefillCard,
          alertReason: cur.alertReason,
        },
      ]);
    }
    setProfileModal(next);
  };

  const processScan = async (
    cardOrFingerId: number,
    authType: string,
    deviceId = 9,
    sourceIp?: string,
    cmdLow?: number
  ) => {
    try {
      const res = await api.handleScan(cardOrFingerId, authType, deviceId, sourceIp, cmdLow);
      showToast(res.message);
      await loadAll();
      if (res.open_register) {
        openScannedModal({
          open: true,
          memberId: null,
          prefillCard: res.card_number,
          alertReason: res.alert_reason,
        });
      } else if (res.open_profile && res.member_id) {
        openScannedModal({
          open: true,
          memberId: res.member_id,
          alertReason: res.alert_reason,
        });
      }
    } catch (err) {
      showToast(String(err));
    }
  };

  const navigate = (target: PageId) => {
    const curSettings = settingsRef.current;
    if (!curSettings || devModeRef.current) {
      setPage(target);
      return;
    }
    const sec = curSettings.security;
    if (target === "mali" && sec.lock_mali) {
      setPendingLock({ title: "مالی", onUnlock: () => setPage("mali") });
      return;
    }
    if (target === "notebook" && sec.lock_notebook) {
      setPendingLock({ title: "دفتر مدیریت", onUnlock: () => setPage("notebook") });
      return;
    }
    if (target === "settings" && sec.lock_settings) {
      setPendingLock({ title: "تنظیمات", onUnlock: () => setPage("settings") });
      return;
    }
    setPage(target);
  };

  const handleSelectSansFilter = (val: string) => {
    if (!devModeRef.current && settings?.security.lock_desk_sans_filter) {
      setPendingLock({ title: "فیلتر سانس", onUnlock: () => setSansFilter(val) });
    } else {
      setSansFilter(val);
    }
  };

  const handleEndSans = async (sansId: number) => {
    const cnt = await api.endSansCheckoutAll(sansId);
    showToast(`خروج ${cnt} نفر ثبت شد و همه کمدها آزاد گردید`);
    setEndSansModal(null);
    setEndedSansPending(null);
    loadAll();
  };

  const handleOpenDropIn = () => {
    if (!devModeRef.current && settings?.security.lock_drop_in) {
      setPendingLock({ title: "سانس آزاد", onUnlock: () => setDropInOpen(true) });
    } else {
      setDropInOpen(true);
    }
  };

  const startTutorial = async () => {
    setTutorialSandbox(true);
    setProfileModal({ open: false, memberId: null });
    setDropInOpen(false);
    setPendingLock(null);
    setPage("desk");
    setTutorialOpen(true);
    await loadAll();
    showToast("حالت آموزش تعاملی فعال شد — هیچ تغییری در اطلاعات واقعی ثبت نمی‌شود");
  };

  const stopTutorial = async () => {
    setTutorialSandbox(false);
    setTutorialOpen(false);
    setProfileModal({ open: false, memberId: null });
    setDropInOpen(false);
    setPage("desk");
    await loadAll();
    showToast("از حالت آموزش خارج شدید — برنامه به حالت عادی برگشت");
  };

  const toggleShowProfile = async (val: boolean) => {
    if (!settings) return;
    const next = { ...settings.behavior, show_profile_on_scan: val };
    if (!isTutorialActive()) {
      await api.saveSetting("behavior", next);
    }
    setSettings({ ...settings, behavior: next });
  };

  const navItems: { id: PageId; label: string; icon: typeof Activity }[] = [
    { id: "desk", label: "تردد زنده", icon: Activity },
    { id: "members", label: "اعضا", icon: Users },
    { id: "lockers", label: "کمدها", icon: KeyRound },
    { id: "notebook", label: "دفتر مدیریت", icon: BookOpen },
    { id: "mali", label: "مالی", icon: TrendingUp },
    { id: "settings", label: "تنظیمات", icon: Settings },
  ];

  const appWin = getCurrentWindow();

  return (
    <div className="h-screen flex flex-col bg-[#060d18] text-slate-100 border border-[#1d3559] overflow-hidden select-none">
      <div
        data-tauri-drag-region
        className="h-9 bg-[#050b15] border-b border-[#162742] flex items-center justify-between px-3 shrink-0 relative z-[99]"
      >
        <div data-tauri-drag-region className="flex items-center gap-2 pointer-events-none">
          <div className="w-5 h-5 rounded-md bg-sky-500 flex items-center justify-center">
            <Dumbbell className="w-3 h-3 text-white" />
          </div>
          <span className="text-xs font-extrabold text-slate-200 tracking-wide">
            {settings?.gym?.gym_name ?? "XRO-GYM"}
          </span>
          <span className="text-[11px] text-slate-500">• مدیریت باشگاه</span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => (tutorialOpen ? stopTutorial() : startTutorial())}
            className={`px-3 py-1 rounded-lg text-xs font-extrabold flex items-center gap-1.5 border transition ${
              tutorialOpen
                ? "bg-rose-600 hover:bg-rose-700 text-white border-rose-400 shadow shadow-rose-500/30"
                : "bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 border-sky-500/35"
            }`}
          >
            <GraduationCap className="w-3.5 h-3.5" />
            <span>{tutorialOpen ? "خروج از آموزش" : "آموزش کامل"}</span>
          </button>

          <div className="flex items-center gap-1" dir="ltr">
          <button
            type="button"
            onClick={() => appWin.minimize()}
            title="کوچک کردن"
            className="w-8 h-7 rounded-lg hover:bg-[#132440] text-slate-400 hover:text-white flex items-center justify-center transition"
          >
            <Minus className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => appWin.toggleMaximize()}
            title="بزرگ‌نمایی / بازگردانی"
            className="w-8 h-7 rounded-lg hover:bg-[#132440] text-slate-400 hover:text-white flex items-center justify-center transition"
          >
            <Square className="w-3 h-3" />
          </button>
          <button
            type="button"
            onClick={() => setCloseConfirmOpen(true)}
            title="بستن برنامه"
            className="w-8 h-7 rounded-lg hover:bg-rose-600 text-slate-400 hover:text-white flex items-center justify-center transition"
          >
            <X className="w-3.5 h-3.5" />
          </button>
          </div>
        </div>
      </div>

      <div className="flex-1 flex min-h-0 select-text">
      <aside className="w-56 bg-[#081222] border-l border-[#162742] flex flex-col shrink-0">
        <div className="px-5 py-5 border-b border-[#162742] flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-sky-500 flex items-center justify-center shadow-lg shadow-sky-500/20">
            <Dumbbell className="w-5 h-5 text-white" />
          </div>
          <div className="min-w-0">
            <h1 className="font-extrabold text-sm text-white truncate">
              {settings?.gym?.gym_name ?? "XRO-GYM"}
            </h1>
            <p className="text-[11px] text-sky-300/70">مدیریت باشگاه</p>
          </div>
        </div>

        <nav className="flex-1 p-3 space-y-1">
          {navItems.map((item) => (
            <button
              key={item.id}
              onClick={() => navigate(item.id)}
              className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl font-semibold text-sm transition ${
                page === item.id
                  ? "bg-sky-500 text-white shadow-md shadow-sky-500/20"
                  : "text-slate-300 hover:bg-[#10203a] hover:text-white"
              }`}
            >
              <item.icon className="w-4 h-4" />
              <span>{item.label}</span>
            </button>
          ))}
        </nav>

        <div className="p-3.5 border-t border-[#162742] space-y-1.5 text-xs">
          <div className="text-slate-400 font-semibold px-1">سنسورها</div>
          {devices.map((d) => (
            <div
              key={d.id}
              className="flex items-center justify-between bg-[#0c1a30] border border-[#1a2e4d] rounded-xl px-2.5 py-1.5"
            >
              <span className="truncate text-slate-200 font-medium">
                {d.role === "entrance" ? "ورودی" : "کمد"}
              </span>
              {d.connected ? (
                <span className="text-emerald-400 flex items-center gap-1 font-bold">
                  <Wifi className="w-3.5 h-3.5" /> متصل
                </span>
              ) : (
                <span className="text-rose-400 flex items-center gap-1">
                  <WifiOff className="w-3.5 h-3.5" /> قطع
                </span>
              )}
            </div>
          ))}
        </div>
      </aside>

      <main className="flex-1 flex flex-col min-w-0 bg-[#060d18]">
        <header className="h-14 bg-[#081222]/90 border-b border-[#162742] px-6 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <span className="font-extrabold text-white text-sm">
              {navItems.find((x) => x.id === page)?.label}
            </span>
            {devMode && (
              <button
                onClick={() => setDevMode(false)}
                className="px-2 py-0.5 rounded-lg bg-indigo-500/20 border border-indigo-400/40 text-indigo-300 text-[11px] font-bold"
                title="برای خروج از حالت Dev کلیک کنید"
              >
                DEV
              </button>
            )}
          </div>
          <div className="text-xs text-sky-200/80 font-medium">
            {toJalaliDate(offsetIsoDate(0))}
          </div>
        </header>

        <div className="flex-1 p-6 overflow-y-auto bg-[#060d18]">
          {!settings ? (
            <div className="py-20 text-center text-slate-400 text-sm">در حال بارگذاری...</div>
          ) : (
            <>
              {page === "desk" && (
                <MainDeskPage
                  checkins={checkins}
                  sansList={sansList}
                  selectedSansFilter={sansFilter}
                  onSelectSansFilter={handleSelectSansFilter}
                  endedSansPending={endedSansPending}
                  onEndSans={handleEndSans}
                  settings={settings}
                  onToggleShowProfile={toggleShowProfile}
                  onOpenMember={(id) => setProfileModal({ open: true, memberId: id })}
                  onOpenNewMember={() => setProfileModal({ open: true, memberId: null })}
                  onOpenDropIn={handleOpenDropIn}
                  onOpenBuffet={(row) => setBuffetTarget(row)}
                  onRefresh={loadAll}
                />
              )}
              {page === "members" && (
                <MembersPage
                  sansList={sansList}
                  onOpenMember={(id) => setProfileModal({ open: true, memberId: id })}
                  onOpenNewMember={() => setProfileModal({ open: true, memberId: null })}
                  refreshTick={refreshTick}
                />
              )}
              {page === "lockers" && (
                <LockersPage
                  onToast={showToast}
                  onChanged={loadAll}
                  refreshTick={refreshTick}
                />
              )}
              {page === "notebook" && (
                <NotebookPage
                  sansList={sansList}
                  devMode={devMode}
                  onToast={showToast}
                />
              )}
              {page === "mali" && (
                <MaliPage
                  onOpenMember={(id) => setProfileModal({ open: true, memberId: id })}
                />
              )}
              {page === "settings" && (
                <SettingsPage
                  settings={settings}
                  sansList={sansList}
                  plans={plans}
                  devices={devices}
                  bankCards={bankCards}
                  onRefresh={loadAll}
                  onToast={showToast}
                />
              )}
            </>
          )}
        </div>
      </main>

      {toast && (
        <div className="fixed bottom-5 left-5 z-[100] rounded-2xl bg-[#0e1f38] text-sky-50 border border-sky-400/60 px-5 py-3 shadow-2xl text-sm font-bold">
          {toast}
        </div>
      )}

      {endSansModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4">
          <div className="w-full max-w-sm rounded-2xl bg-[#0c1728] border border-[#1f3554] shadow-2xl p-6 space-y-4 text-center">
            <div className="w-12 h-12 rounded-2xl bg-sky-500/15 text-sky-400 flex items-center justify-center mx-auto">
              <Clock className="w-6 h-6" />
            </div>
            <h3 className="font-extrabold text-base text-white">
              پایان سانس {endSansModal.title}
            </h3>
            <p className="text-sm text-slate-300">
              خروج همه افراد حاضر در این سانس ثبت شود و کمدها آزاد شوند؟
            </p>
            <div className="flex gap-2 pt-2">
              <button
                onClick={() => handleEndSans(endSansModal.id)}
                className="flex-1 py-2.5 rounded-xl bg-sky-500 hover:bg-sky-600 text-white font-bold text-sm"
              >
                بله، پایان سانس
              </button>
              <button
                onClick={() => {
                  setEndedSansPending(endSansModal);
                  setEndSansModal(null);
                }}
                className="flex-1 py-2.5 rounded-xl bg-[#152642] hover:bg-[#1c3254] text-slate-200 font-bold text-sm"
              >
                فعلاً خیر
              </button>
            </div>
          </div>
        </div>
      )}

      {minimizedProfiles.length > 0 && (
        <div className="fixed bottom-0 left-0 right-56 z-40 bg-[#081222]/95 border-t border-[#1a2e4d] backdrop-blur-sm px-4 py-2 flex items-center gap-2 overflow-x-auto">
          <span className="text-[11px] text-slate-400 font-semibold shrink-0 ml-1">
            پروفایل‌های باز:
          </span>
          {minimizedProfiles.map((mp) => (
            <div
              key={mp.key}
              onContextMenu={(e) => {
                e.preventDefault();
                setMinimizedProfiles((prev) => prev.filter((x) => x.key !== mp.key));
              }}
              title="کلیک چپ: باز کردن • کلیک راست: بستن"
              className={`inline-flex items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-bold shrink-0 ${
                mp.alertReason
                  ? "bg-rose-500/15 border-rose-500/40 text-rose-200"
                  : "bg-[#0e1f38] border-sky-500/35 text-sky-200"
              }`}
            >
              <button
                onClick={() => {
                  setMinimizedProfiles((prev) => prev.filter((x) => x.key !== mp.key));
                  setProfileModal({
                    open: true,
                    memberId: mp.memberId,
                    prefillCard: mp.prefillCard,
                    alertReason: mp.alertReason,
                  });
                }}
                className="flex items-center gap-1.5 hover:text-white"
              >
                <User className="w-3.5 h-3.5" />
                <span>{mp.label}</span>
              </button>
              <button
                onClick={() =>
                  setMinimizedProfiles((prev) => prev.filter((x) => x.key !== mp.key))
                }
                className="text-slate-400 hover:text-rose-400"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}

      {profileModal.open && settings && (
        <MemberProfileModal
          key={`${profileModal.memberId ?? "new"}-${profileModal.prefillCard ?? ""}-${profileModal.initialTab ?? "info"}`}
          memberId={profileModal.memberId}
          prefillCardNumber={profileModal.prefillCard}
          alertReason={profileModal.alertReason}
          initialTab={profileModal.initialTab}
          devMode={devMode}
          activeCheckinId={
            profileModal.memberId
              ? checkins.find(
                  (c) => c.member_id === profileModal.memberId && c.status === "inside"
                )?.id ?? null
              : null
          }
          activeLockerNumber={
            profileModal.memberId
              ? checkins.find(
                  (c) => c.member_id === profileModal.memberId && c.status === "inside"
                )?.locker_number ?? null
              : null
          }
          sansList={sansList}
          plans={plans}
          bankCards={bankCards}
          settings={settings}
          onCardCaptureChange={(c) => {
            capturingCardRef.current = c;
          }}
          onMinimize={(label) => {
            const key = `${profileModal.memberId ?? "new"}-${profileModal.prefillCard ?? Date.now()}`;
            setMinimizedProfiles((prev) => [
              ...prev.filter((x) => x.key !== key),
              {
                key,
                label,
                memberId: profileModal.memberId,
                prefillCard: profileModal.prefillCard,
                alertReason: profileModal.alertReason,
              },
            ]);
            setProfileModal({ open: false, memberId: null });
          }}
          onClose={() => setProfileModal({ open: false, memberId: null })}
          onSaved={loadAll}
          onToast={showToast}
        />
      )}

      {dropInOpen && settings && (
        <DropInModal
          defaultPrice={settings.prices.drop_in_price}
          bankCards={bankCards}
          devMode={devMode}
          onClose={() => setDropInOpen(false)}
          onCreated={(m) => {
            showToast(m);
            loadAll();
          }}
        />
      )}

      {buffetTarget && (
        <BuffetModal
          memberId={buffetTarget.member_id ?? null}
          memberName={buffetTarget.member_name || buffetTarget.guest_name || "مهمان"}
          checkinId={buffetTarget.id}
          bankCards={bankCards}
          devMode={devMode}
          onClose={() => setBuffetTarget(null)}
          onSaved={(m) => {
            showToast(m);
            loadAll();
          }}
        />
      )}

      {pendingLock && (
        <PasswordModal
          title={pendingLock.title}
          onSuccess={() => {
            const cb = pendingLock.onUnlock;
            setPendingLock(null);
            cb();
          }}
          onCancel={() => setPendingLock(null)}
        />
      )}

      {tutorialOpen && (
        <TutorialOverlay
          onNavigate={(p) => setPage(p)}
          onScenario={(sc) => {
            if (sc === "close_modals") {
              setProfileModal({ open: false, memberId: null });
              setDropInOpen(false);
            } else if (sc === "open_raw_card") {
              setProfileModal({
                open: true,
                memberId: null,
                prefillCard: 55123,
                initialTab: "info",
                alertReason: "کارت خام است — آماده ثبت‌نام عضو جدید (حالت آموزش)",
              });
            } else if (sc === "open_renewal_ali") {
              setProfileModal({
                open: true,
                memberId: 9001,
                initialTab: "subs",
                alertReason: "تعداد جلسات اشتراک تمام شده است (حالت آموزش)",
              });
            } else if (sc === "open_finger_ali") {
              setProfileModal({
                open: true,
                memberId: 9001,
                initialTab: "info",
                alertReason: null,
              });
            }
          }}
          onClose={stopTutorial}
        />
      )}

      {closeConfirmOpen && (
        <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/75 backdrop-blur-xs p-4">
          <div className="w-full max-w-sm rounded-2xl bg-[#0c1728] border border-rose-500/40 shadow-2xl p-6 space-y-4 text-center">
            <div className="w-12 h-12 rounded-2xl bg-rose-500/15 text-rose-400 flex items-center justify-center mx-auto">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <h3 className="font-extrabold text-base text-white">خروج از برنامه XRO-GYM</h3>
            <p className="text-sm text-slate-300 leading-relaxed">
              آیا از بستن برنامه مطمئن هستید؟ در صورت بستن برنامه، ارتباط با سنسورها قطع می‌شود و بکاپ خودکار ذخیره خواهد شد.
            </p>
            <div className="flex gap-2 pt-2">
              <button
                onClick={() => appWin.destroy()}
                className="flex-1 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-sm transition"
              >
                بله، بستن برنامه
              </button>
              <button
                onClick={() => setCloseConfirmOpen(false)}
                className="flex-1 py-2.5 rounded-xl bg-[#152642] hover:bg-[#1c3254] text-slate-200 font-bold text-sm transition"
              >
                انصراف
              </button>
            </div>
          </div>
        </div>
      )}
      </div>
    </div>
  );
}
