import { useEffect, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { TrendingUp } from "lucide-react";
import { api } from "../lib/api";
import { formatToman, toJalaliDate } from "../lib/format";
import type { MaliReport } from "../types";

interface Props {
  onOpenMember: (id: number) => void;
}

const PIE_COLORS = ["#0284c7", "#10b981", "#6366f1"];

export function MaliPage({ onOpenMember }: Props) {
  const [days, setDays] = useState(30);
  const [debtorSearch, setDebtorSearch] = useState("");
  const [report, setReport] = useState<MaliReport | null>(null);

  useEffect(() => {
    api.getMaliReport(days).then(setReport);
  }, [days]);

  if (!report) return <div className="p-8 text-center text-slate-400">در حال بارگذاری...</div>;

  const pieData = [
    { name: "کارتخوان", value: report.total_pos },
    { name: "نقدی", value: report.total_cash },
    { name: "کارت‌به‌کارت", value: report.total_card_to_card },
  ].filter((x) => x.value > 0);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 bg-[#0c1728] border border-[#1a2e4d] rounded-2xl p-4 shadow-xs">
        <div className="flex items-center gap-2.5">
          <TrendingUp className="w-6 h-6 text-sky-600" />
          <h2 className="font-extrabold text-lg text-white">گزارش مالی و نمودارها</h2>
        </div>
        <div className="flex gap-2 text-xs">
          {[
            [7, "۷ روز اخیر"],
            [30, "۳۰ روز اخیر"],
            [90, "۳ ماه اخیر"],
            [365, "امسال"],
          ].map(([d, lbl]) => (
            <button
              key={String(d)}
              onClick={() => setDays(d as number)}
              className={`px-3.5 py-2 rounded-xl font-bold ${
                days === d ? "bg-sky-600 text-white" : "bg-sky-500/15 text-sky-200 hover:bg-sky-500/20"
              }`}
            >
              {lbl}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="rounded-2xl bg-gradient-to-l from-sky-700 to-sky-600 text-white p-5 shadow-sm">
          <div className="text-xs text-sky-100">کل درآمد دوره</div>
          <div className="text-xl font-extrabold mt-1.5">{formatToman(report.total_revenue)}</div>
        </div>
        <div className="rounded-2xl bg-[#0c1728] border border-[#1a2e4d] p-5">
          <div className="text-xs text-slate-400">درآمد سانس آزاد</div>
          <div className="text-lg font-extrabold text-sky-200 mt-1.5">
            {formatToman(report.total_drop_in)}
          </div>
        </div>
        <div className="rounded-2xl bg-[#0c1728] border border-[#1a2e4d] p-5">
          <div className="text-xs text-slate-400">کارت + برنامه تمرینی</div>
          <div className="text-lg font-extrabold text-indigo-300 mt-1.5">
            {formatToman(report.total_card_fees + report.total_program_fees)}
          </div>
        </div>
        <div className="rounded-2xl bg-[#0c1728] border border-rose-500/25 p-5">
          <div className="text-xs text-slate-400">کل طلب (بدهکاران)</div>
          <div className="text-lg font-extrabold text-rose-400 mt-1.5">
            {formatToman(report.total_outstanding_debt)}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 rounded-2xl bg-[#0c1728] border border-[#1a2e4d] p-5">
          <h3 className="font-bold text-white mb-4 text-sm">روند درآمد روزانه</h3>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={report.daily_series.map((p) => ({
                  ...p,
                  jDate: toJalaliDate(p.date),
                }))}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#1b2f4d" />
                <XAxis dataKey="jDate" fontSize={11} stroke="#94a3b8" />
                <YAxis fontSize={11} stroke="#94a3b8" />
                <Tooltip
                  contentStyle={{ backgroundColor: "#0e1b30", borderColor: "#243d61", borderRadius: "12px", color: "#f1f5f9" }}
                  formatter={(v: number) => formatToman(v)}
                />
                <Bar dataKey="total" name="درآمد کل" fill="#38bdf8" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-2xl bg-[#0c1728] border border-[#1a2e4d] p-5">
          <h3 className="font-bold text-white mb-4 text-sm">تفکیک روش پرداخت</h3>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={pieData.length ? pieData : [{ name: "بدون داده", value: 1 }]}
                  dataKey="value"
                  nameKey="name"
                  innerRadius={48}
                  outerRadius={78}
                  paddingAngle={4}
                >
                  {(pieData.length ? pieData : [{ name: "x", value: 1 }]).map((_, i) => (
                    <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip
                  contentStyle={{ backgroundColor: "#0e1b30", borderColor: "#243d61", borderRadius: "12px", color: "#f1f5f9" }}
                  formatter={(v: number) => formatToman(v)}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="space-y-1.5 text-xs pt-2 border-t border-[#152642]">
            <div className="flex justify-between">
              <span className="text-sky-400 font-semibold">کارتخوان:</span>
              <span>{formatToman(report.total_pos)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-emerald-400 font-semibold">نقدی:</span>
              <span>{formatToman(report.total_cash)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-indigo-300 font-semibold">کارت‌به‌کارت:</span>
              <span>{formatToman(report.total_card_to_card)}</span>
            </div>
          </div>
        </div>
      </div>

      <div className="rounded-2xl bg-[#0c1728] border border-[#1a2e4d] p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-bold text-white text-sm">
            لیست بدهکاران ({report.debtors.length} نفر)
          </h3>
          <input
            value={debtorSearch}
            onChange={(e) => setDebtorSearch(e.target.value)}
            placeholder="جستجو در بدهکاران..."
            className="w-52 rounded-xl bg-[#0e1b30] border border-[#1f3554] px-3 py-1.5 text-xs text-slate-100 outline-none focus:border-sky-400"
          />
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5 max-h-80 overflow-y-auto">
          {report.debtors
            .filter((d) => {
              if (!debtorSearch.trim()) return true;
              const q = debtorSearch.trim();
              return `${d.first_name} ${d.last_name} ${d.mobile}`.includes(q);
            })
            .map((d) => (
            <button
              key={d.id}
              onClick={() => onOpenMember(d.id)}
              className="rounded-xl border border-rose-500/25 bg-rose-500/150/10 hover:bg-rose-500/200/15 p-3 flex items-center justify-between text-right transition"
            >
              <div>
                <div className="font-bold text-slate-100 text-sm">
                  {d.first_name} {d.last_name}
                </div>
                <div className="text-xs text-slate-400">{d.mobile || "بدون موبایل"}</div>
              </div>
              <span className="font-extrabold text-rose-400 text-sm">
                {formatToman(d.total_debt)}
              </span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
