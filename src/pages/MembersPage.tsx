import { useEffect, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Fingerprint,
  RotateCcw,
  Search,
  UserPlus,
  Users,
} from "lucide-react";
import { api } from "../lib/api";
import { formatToman, toJalaliDate } from "../lib/format";
import type { PaginatedMembers, Sans } from "../types";
import { Select } from "../components/ui/Controls";

interface Props {
  sansList: Sans[];
  onOpenMember: (id: number) => void;
  onOpenNewMember: () => void;
  refreshTick: number;
}

export function MembersPage({
  sansList,
  onOpenMember,
  onOpenNewMember,
  refreshTick,
}: Props) {
  const [search, setSearch] = useState("");
  const [gender, setGender] = useState("all");
  const [sansId, setSansId] = useState("0");
  const [subStatus, setSubStatus] = useState("all");
  const [debtStatus, setDebtStatus] = useState("all");
  const [accessStatus, setAccessStatus] = useState("all");
  const [sortBy, setSortBy] = useState("newest");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [data, setData] = useState<PaginatedMembers | null>(null);

  useEffect(() => {
    setPage(1);
  }, [search, gender, sansId, subStatus, debtStatus, accessStatus, sortBy, pageSize]);

  const fetchMembers = () => {
    api
      .listMembers({
        search,
        gender,
        sans_id: Number(sansId) || 0,
        sub_status: subStatus,
        debt_status: debtStatus,
        access_status: accessStatus,
        sort_by: sortBy,
        page,
        page_size: pageSize,
      })
      .then(setData);
  };

  useEffect(() => {
    const t = setTimeout(fetchMembers, 80);
    return () => clearTimeout(t);
  }, [search, gender, sansId, subStatus, debtStatus, accessStatus, sortBy, page, pageSize]);

  useEffect(() => {
    if (refreshTick > 0) fetchMembers();
  }, [refreshTick]);

  const hasFilters =
    search.trim() !== "" ||
    gender !== "all" ||
    sansId !== "0" ||
    subStatus !== "all" ||
    debtStatus !== "all" ||
    accessStatus !== "all";

  const resetFilters = () => {
    setSearch("");
    setGender("all");
    setSansId("0");
    setSubStatus("all");
    setDebtStatus("all");
    setAccessStatus("all");
    setSortBy("newest");
    setPage(1);
  };

  const totalPages = Math.max(1, Math.ceil((data?.total_count ?? 0) / pageSize));
  const startRow = data && data.total_count > 0 ? (page - 1) * pageSize + 1 : 0;
  const endRow = data ? Math.min(page * pageSize, data.total_count) : 0;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div data-tour="members-search" className="relative flex-1 min-w-64">
          <Search className="w-4 h-4 text-slate-400 absolute right-3.5 top-3" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="جستجو با نام، فامیلی، موبایل، کد ملی، شماره کارت یا کد عضویت..."
            className="w-full rounded-xl bg-[#0e1b30] border border-[#1f3554] pr-10 pl-4 py-2.5 text-sm text-slate-100 focus:border-sky-400 outline-none"
          />
        </div>

        <div className="flex items-center gap-2.5">
          <div className="px-3.5 py-2 rounded-xl bg-[#0c1728] border border-[#1a2e4d] text-xs flex items-center gap-2">
            <Users className="w-4 h-4 text-sky-400" />
            <span className="text-slate-300">
              نتیجه: <strong className="text-white">{(data?.total_count ?? 0).toLocaleString("fa-IR")}</strong> از{" "}
              <strong className="text-sky-300">{(data?.total_all ?? 0).toLocaleString("fa-IR")}</strong> عضو
            </span>
          </div>

          <button
            onClick={onOpenNewMember}
            className="px-4 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-bold text-sm flex items-center gap-2"
          >
            <UserPlus className="w-4 h-4" />
            <span>عضو جدید</span>
          </button>
        </div>
      </div>

      <div data-tour="members-filters" className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 bg-[#0c1728] border border-[#1a2e4d] rounded-2xl p-3">
        <Select
          value={gender}
          onChange={setGender}
          options={[
            { value: "all", label: "جنسیت: همه" },
            { value: "female", label: "خانم" },
            { value: "male", label: "آقا" },
          ]}
        />
        <Select
          value={sansId}
          onChange={setSansId}
          options={[
            { value: "0", label: "سانس: همه" },
            ...sansList.filter((s) => s.is_active).map((s) => ({
              value: String(s.id),
              label: s.title,
            })),
          ]}
        />
        <Select
          value={subStatus}
          onChange={setSubStatus}
          options={[
            { value: "all", label: "اشتراک: همه" },
            { value: "active", label: "دارای اشتراک فعال" },
            { value: "migrated", label: "اشتراک انتقالی" },
            { value: "expired", label: "منقضی / بدون جلسه" },
            { value: "none", label: "بدون اشتراک" },
          ]}
        />
        <Select
          value={debtStatus}
          onChange={setDebtStatus}
          options={[
            { value: "all", label: "مالی: همه" },
            { value: "debtor", label: "بدهکاران" },
            { value: "clear", label: "تسویه‌شده" },
          ]}
        />
        <Select
          value={accessStatus}
          onChange={setAccessStatus}
          options={[
            { value: "all", label: "کارت/انگشت: همه" },
            { value: "has_card", label: "دارای کارت" },
            { value: "no_card", label: "بدون کارت" },
            { value: "has_finger", label: "دارای اثر انگشت" },
            { value: "blocked", label: "مسدودشده" },
          ]}
        />
        <Select
          value={sortBy}
          onChange={setSortBy}
          options={[
            { value: "newest", label: "مرتب‌سازی: جدیدترین" },
            { value: "name", label: "حروف الفبا" },
            { value: "debt_desc", label: "بیشترین بدهی" },
            { value: "sessions_asc", label: "کمترین جلسه" },
            { value: "oldest", label: "قدیمی‌ترین" },
          ]}
        />
        {hasFilters && (
          <button
            onClick={resetFilters}
            className="col-span-2 sm:col-span-3 lg:col-span-6 py-1.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 text-xs font-bold flex items-center justify-center gap-1.5"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            پاک کردن همه فیلترها
          </button>
        )}
      </div>

      <div className="rounded-2xl bg-[#0c1728] border border-[#1a2e4d] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-right">
            <thead className="bg-[#0a1424] text-slate-400 text-xs">
              <tr>
                <th className="px-4 py-3">کد</th>
                <th className="px-4 py-3">نام و نام خانوادگی</th>
                <th className="px-4 py-3">جنسیت</th>
                <th className="px-4 py-3">شماره تماس</th>
                <th className="px-4 py-3">کارت / انگشت</th>
                <th className="px-4 py-3">سانس فعال</th>
                <th className="px-4 py-3">جلسه / اعتبار</th>
                <th className="px-4 py-3">بدهی</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#152642]">
              {(data?.items ?? []).length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-14 text-center text-slate-400">
                    عضوی با این فیلتر یافت نشد.
                  </td>
                </tr>
              ) : (
                (data?.items ?? []).map((m) => (
                  <tr
                    key={m.id}
                    onClick={() => onOpenMember(m.id)}
                    className="hover:bg-[#10203a] cursor-pointer transition"
                  >
                    <td className="px-4 py-3 font-mono text-slate-400">#{m.id}</td>
                    <td className="px-4 py-3 font-bold text-slate-100">
                      {m.first_name} {m.last_name}
                      {m.is_blocked && (
                        <span className="mr-2 px-2 py-0.5 rounded bg-rose-500/20 text-rose-400 text-[11px]">
                          مسدود
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-300">
                      {m.gender === "female" ? "خانم" : "آقا"}
                    </td>
                    <td className="px-4 py-3 font-mono text-slate-300">{m.mobile || "—"}</td>
                    <td className="px-4 py-3 text-xs">
                      <div className="flex items-center gap-2">
                        <span className="px-2 py-0.5 rounded bg-[#132440] text-slate-200 font-mono">
                          {m.card_number ?? "بدون کارت"}
                        </span>
                        {m.finger_count > 0 && (
                          <span className="text-sky-400 flex items-center gap-0.5 font-semibold">
                            <Fingerprint className="w-3.5 h-3.5" />
                            {m.finger_count}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-slate-200">{m.active_sans_title ?? "—"}</td>
                    <td className="px-4 py-3 text-xs text-slate-300">
                      {m.active_sub_sessions !== null && m.active_sub_sessions !== undefined ? (
                        <span>
                          <strong className="text-sky-300">{m.active_sub_sessions}</strong> جلسه • تا{" "}
                          {toJalaliDate(m.active_sub_end)}
                        </span>
                      ) : (
                        <span className="text-slate-500">بدون اشتراک</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      {m.total_debt > 0 ? (
                        <span className="text-rose-400 font-bold">{formatToman(m.total_debt)}</span>
                      ) : (
                        <span className="text-emerald-400 text-xs">تسویه</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="px-5 py-3.5 bg-[#0a1424] border-t border-[#152642] flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-3 text-slate-300">
            <span>
              نمایش <strong>{startRow.toLocaleString("fa-IR")}</strong> تا{" "}
              <strong>{endRow.toLocaleString("fa-IR")}</strong> از{" "}
              <strong>{(data?.total_count ?? 0).toLocaleString("fa-IR")}</strong>
            </span>
            <Select
              className="w-32"
              value={String(pageSize)}
              onChange={(v) => setPageSize(Number(v))}
              options={[
                { value: "50", label: "۵۰ در صفحه" },
                { value: "100", label: "۱۰۰ در صفحه" },
                { value: "200", label: "۲۰۰ در صفحه" },
              ]}
            />
          </div>

          <div className="flex items-center gap-1.5">
            <button
              disabled={page <= 1}
              onClick={() => setPage(1)}
              className="px-2.5 py-1.5 rounded-lg bg-[#132440] hover:bg-[#1a2f52] text-slate-200 disabled:opacity-35"
            >
              اول
            </button>
            <button
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="p-1.5 rounded-lg bg-[#132440] hover:bg-[#1a2f52] text-slate-200 disabled:opacity-35"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
            <span className="px-3 py-1.5 rounded-lg bg-sky-500/20 text-sky-300 font-bold">
              صفحه {page.toLocaleString("fa-IR")} از {totalPages.toLocaleString("fa-IR")}
            </span>
            <button
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="p-1.5 rounded-lg bg-[#132440] hover:bg-[#1a2f52] text-slate-200 disabled:opacity-35"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              disabled={page >= totalPages}
              onClick={() => setPage(totalPages)}
              className="px-2.5 py-1.5 rounded-lg bg-[#132440] hover:bg-[#1a2f52] text-slate-200 disabled:opacity-35"
            >
              آخر
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
