import { useState } from "react";
import { Clock, Coffee, Eye, LogOut, Search, Ticket, UserPlus, Users } from "lucide-react";
import { api } from "../lib/api";
import type { CheckinRow, Sans, SettingsMap } from "../types";
import { Select, Switch } from "../components/ui/Controls";

interface Props {
  checkins: CheckinRow[];
  sansList: Sans[];
  selectedSansFilter: string;
  onSelectSansFilter: (val: string) => void;
  endedSansPending: Sans | null;
  onEndSans: (sansId: number) => void;
  settings: SettingsMap;
  onToggleShowProfile: (val: boolean) => void;
  onOpenMember: (id: number) => void;
  onOpenNewMember: () => void;
  onOpenDropIn: () => void;
  onOpenBuffet: (row: CheckinRow) => void;
  onRefresh: () => void;
}

export function MainDeskPage({
  checkins,
  sansList,
  selectedSansFilter,
  onSelectSansFilter,
  endedSansPending,
  onEndSans,
  settings,
  onToggleShowProfile,
  onOpenMember,
  onOpenNewMember,
  onOpenDropIn,
  onOpenBuffet,
  onRefresh,
}: Props) {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [authFilter, setAuthFilter] = useState("all");

  const filtered = checkins.filter((c) => {
    if (selectedSansFilter !== "all" && c.sans_title !== selectedSansFilter) return false;
    if (statusFilter !== "all" && c.status !== statusFilter) return false;
    if (authFilter !== "all" && c.auth_type !== authFilter) return false;
    if (search.trim()) {
      const q = search.trim();
      const hay = `${c.member_name} ${c.guest_name} ${c.locker_number ?? ""}`;
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const insideCount = filtered.filter((c) => c.status === "inside").length;

  const checkout = async (id: number) => {
    await api.manualCheckout(id);
    onRefresh();
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="rounded-2xl bg-sky-600 text-white px-4 py-2.5 flex items-center gap-2.5 shadow-xs">
            <Users className="w-5 h-5" />
            <div>
              <div className="text-[11px] text-sky-100">حاضر در باشگاه</div>
              <div className="text-xl font-extrabold leading-tight">{insideCount} نفر</div>
            </div>
          </div>
          <div className="rounded-2xl bg-[#0c1728] border border-[#192c4a] px-4 py-2.5">
            <div className="text-[11px] text-slate-400">ترددهای امروز</div>
            <div className="text-xl font-extrabold text-slate-100 leading-tight">
              {filtered.length}
            </div>
          </div>
          <div data-tour="desk-sans-filter">
            <Select
              value={selectedSansFilter}
              onChange={onSelectSansFilter}
              className="w-48"
              options={[
                { value: "all", label: "همه سانس‌ها" },
                ...sansList.map((s) => ({ value: s.title, label: s.title })),
                { value: "سانس آزاد", label: "سانس آزاد" },
              ]}
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {endedSansPending && (
            <button
              onClick={() => onEndSans(endedSansPending.id)}
              className="px-4 py-2.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-400 border border-rose-500/30 font-bold text-sm flex items-center gap-2 transition"
            >
              <Clock className="w-4 h-4" />
              <span>پایان سانس {endedSansPending.title}</span>
            </button>
          )}

          <button
            data-tour="desk-drop-in"
            onClick={onOpenDropIn}
            className="px-4 py-2.5 rounded-xl bg-[#0c1728] hover:bg-sky-500/15 text-sky-300 border border-sky-500/30 font-bold text-sm flex items-center gap-2 transition"
          >
            <Ticket className="w-4 h-4 text-sky-600" />
            <span>سانس آزاد</span>
          </button>

          <button
            data-tour="desk-new-member"
            onClick={onOpenNewMember}
            className="px-4 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-bold text-sm flex items-center gap-2 shadow-xs transition"
          >
            <UserPlus className="w-4 h-4" />
            <span>ثبت عضو جدید</span>
          </button>
        </div>
      </div>

      <div className="rounded-2xl bg-[#0c1728] border border-[#192c4a] shadow-2xs overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#152642] flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="font-bold text-slate-100 text-sm">ورود و خروج امروز</h2>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute right-3 top-2.5" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="جستجو نام یا کمد..."
                className="w-40 rounded-xl bg-[#0e1b30] border border-[#1f3554] pr-8 pl-3 py-1.5 text-xs text-slate-100 outline-none focus:border-sky-400"
              />
            </div>
            <Select
              className="w-36"
              value={statusFilter}
              onChange={setStatusFilter}
              options={[
                { value: "all", label: "وضعیت: همه" },
                { value: "inside", label: "داخل باشگاه" },
                { value: "exited", label: "خارج شده" },
              ]}
            />
            <Select
              className="w-36"
              value={authFilter}
              onChange={setAuthFilter}
              options={[
                { value: "all", label: "نوع: همه" },
                { value: "card", label: "کارت" },
                { value: "finger", label: "اثر انگشت" },
                { value: "manual", label: "ورود دستی" },
                { value: "drop_in", label: "سانس آزاد" },
              ]}
            />
          </div>
          <div data-tour="desk-show-profile">
            <Switch
              checked={settings.behavior.show_profile_on_scan}
              onChange={onToggleShowProfile}
              label="نمایش پروفایل هنگام کارت یا انگشت"
            />
          </div>
        </div>

        <div data-tour="desk-table" className="overflow-x-auto">
          <table className="w-full text-sm text-right">
            <thead className="bg-[#0a1424] text-slate-400 text-xs">
              <tr>
                <th className="px-3 py-3 font-semibold w-14 text-center">#</th>
                <th className="px-4 py-3 font-semibold">نام ورزشکار</th>
                <th className="px-4 py-3 font-semibold">سانس</th>
                <th className="px-4 py-3 font-semibold">ورود</th>
                <th className="px-4 py-3 font-semibold">خروج</th>
                <th className="px-4 py-3 font-semibold">جلسات باقی‌مانده</th>
                <th className="px-4 py-3 font-semibold">کمد</th>
                <th className="px-4 py-3 font-semibold">وضعیت</th>
                <th className="px-4 py-3 text-left font-semibold">عملیات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#152642]">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-14 text-center text-slate-400 text-sm">
                    ترددی ثبت نشده است.
                  </td>
                </tr>
              ) : (
                filtered.map((row, idx) => (
                  <tr key={row.id} className="hover:bg-[#0e1f38]/50 transition">
                    <td className="px-3 py-3 text-center">
                      <span className="inline-flex items-center justify-center min-w-7 px-2 py-0.5 rounded-lg bg-[#10203a] border border-[#1d3559] font-mono text-xs font-bold text-sky-300">
                        {filtered.length - idx}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-semibold text-slate-100">
                      {row.member_name || row.guest_name}
                    </td>
                    <td className="px-4 py-3 text-slate-300">
                      {row.sans_title === "بدون سانس" ? (
                        <span className="px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 text-xs font-bold">
                          بدون سانس
                        </span>
                      ) : (
                        row.sans_title
                      )}
                    </td>
                    <td className="px-4 py-3 font-mono text-sky-400">{row.enter_time}</td>
                    <td className="px-4 py-3 font-mono text-slate-400">
                      {row.exit_time ?? "—"}
                    </td>
                    <td className="px-4 py-3">
                      {row.sessions_left_after !== null && row.sessions_left_after !== undefined ? (
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${
                            row.sessions_left_after <= 2
                              ? "bg-amber-500/20 text-amber-300"
                              : "bg-sky-500/15 text-sky-400"
                          }`}
                        >
                          {row.sessions_left_after} جلسه
                        </span>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="px-4 py-3">
                      {row.locker_number ? (
                        <span className="px-2.5 py-1 rounded-lg bg-sky-600 text-white font-bold text-xs">
                          کمد {row.locker_number}
                        </span>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="px-4 py-3">
                      {row.status === "inside" ? (
                        <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400 text-xs font-semibold">
                          داخل باشگاه
                        </span>
                      ) : (
                        <span className="px-2.5 py-0.5 rounded-full bg-[#132440] text-slate-400 text-xs">
                          خارج شده
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-left flex justify-end gap-1.5">
                      <button
                        data-tour={idx === 0 ? "desk-buffet-btn" : undefined}
                        onClick={() => onOpenBuffet(row)}
                        className="px-2.5 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/30 text-xs font-bold flex items-center gap-1 transition"
                      >
                        <Coffee className="w-3.5 h-3.5" />
                        بوفه
                      </button>
                      {row.member_id && (
                        <button
                          onClick={() => onOpenMember(row.member_id!)}
                          className="px-2.5 py-1 rounded-lg bg-[#132440] hover:bg-sky-500/15 text-slate-200 hover:text-sky-400 text-xs font-semibold flex items-center gap-1 transition"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          پروفایل
                        </button>
                      )}
                      {row.status === "inside" && (
                        <button
                          onClick={() => checkout(row.id)}
                          className="px-2.5 py-1 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-rose-400 text-xs font-semibold flex items-center gap-1 transition"
                        >
                          <LogOut className="w-3.5 h-3.5" />
                          خروج
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
