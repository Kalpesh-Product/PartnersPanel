import { BarChart3, ChartPie, TrendingUp } from "lucide-react";
import { SERVICE_LABELS, type PartnerService } from "../../lib/partnerServices";

export interface PartnerServiceAnalytics {
  service: PartnerService;
  markets: number;
  offerings: number;
  paidCommissions: number;
  pendingCommissions: number;
  openFollowUps: number;
  resolvedFollowUps: number;
}

export interface PartnerMonthlyActivity {
  month: string;
  commissions: number;
  followUps: number;
}

export interface PartnerDashboardAnalytics {
  services: PartnerServiceAnalytics[];
  monthlyActivity: PartnerMonthlyActivity[];
}

const SERVICE_COLORS = ["#2563EB", "#059669", "#EA580C", "#7C3AED", "#0891B2"];

const monthLabel = (month: string) => {
  const [year, value] = month.split("-").map(Number);
  return new Intl.DateTimeFormat("en-US", { month: "short" }).format(new Date(year, value - 1, 1));
};

const widthPercent = (value: number, maximum: number) => `${maximum > 0 ? Math.max((value / maximum) * 100, value > 0 ? 5 : 0) : 0}%`;

const PartnerAnalyticsCharts = ({ data }: { data: PartnerDashboardAnalytics }) => {
  const serviceMax = Math.max(
    1,
    ...data.services.flatMap((service) => [
      service.markets,
      service.openFollowUps,
      service.paidCommissions + service.pendingCommissions,
    ]),
  );
  const totalMarkets = data.services.reduce((sum, service) => sum + service.markets, 0);
  const donutStops = data.services.reduce<{ offset: number; stops: string[] }>(
    (result, service, index) => {
      if (service.markets <= 0 || totalMarkets <= 0) return result;
      const nextOffset = result.offset + (service.markets / totalMarkets) * 100;
      return {
        offset: nextOffset,
        stops: [...result.stops, `${SERVICE_COLORS[index % SERVICE_COLORS.length]} ${result.offset}% ${nextOffset}%`],
      };
    },
    { offset: 0, stops: [] },
  ).stops;
  const monthlyMax = Math.max(1, ...data.monthlyActivity.map((item) => Math.max(item.commissions, item.followUps)));
  const hasMonthlyActivity = data.monthlyActivity.some((item) => item.commissions || item.followUps);

  return (
    <section className="rounded-[1.75rem] border border-blue-100 bg-white p-5 shadow-[0_12px_34px_rgba(30,61,115,0.06)] sm:p-6" data-tour="dashboard-analytics">
      <div className="mb-5 flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#1E3D73] text-white"><TrendingUp size={18} /></div>
        <div>
          <p className="text-[9px] font-pmedium uppercase tracking-[0.2em] text-[#2563EB]">Live analytics</p>
          <h3 className="mt-0.5 text-lg font-pmedium text-[#1E3D73]">Service Performance</h3>
          <p className="mt-1 text-xs font-pmedium text-slate-500">Compare your active services using saved markets, follow-ups and commission records.</p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <div className="rounded-2xl border border-slate-100 bg-[#F8FAFD] p-4 xl:col-span-2">
          <div className="mb-4 flex items-center gap-2"><BarChart3 size={16} className="text-[#2563EB]" /><h4 className="text-[13px] font-pmedium text-slate-900">Service comparison</h4></div>
          <div className="mb-4 flex flex-wrap gap-x-4 gap-y-2 text-[10px] font-pmedium text-slate-500">
            <span className="inline-flex items-center gap-1.5"><i className="h-2 w-2 rounded-full bg-[#2563EB]" />Markets</span>
            <span className="inline-flex items-center gap-1.5"><i className="h-2 w-2 rounded-full bg-[#EA580C]" />Open follow-ups</span>
            <span className="inline-flex items-center gap-1.5"><i className="h-2 w-2 rounded-full bg-[#059669]" />Commission records</span>
          </div>
          <div className="space-y-4">
            {data.services.map((service) => {
              const commissions = service.paidCommissions + service.pendingCommissions;
              return (
                <div key={service.service} className="grid grid-cols-1 gap-2 sm:grid-cols-[150px_1fr] sm:items-center">
                  <p className="truncate text-[11px] font-pmedium text-slate-700" title={SERVICE_LABELS[service.service]}>{SERVICE_LABELS[service.service]}</p>
                  <div className="space-y-1.5">
                    {[
                      { value: service.markets, color: "#2563EB", label: "markets" },
                      { value: service.openFollowUps, color: "#EA580C", label: "open follow-ups" },
                      { value: commissions, color: "#059669", label: "commission records" },
                    ].map((metric) => (
                      <div key={metric.label} className="flex items-center gap-2">
                        <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-200/70"><div className="h-full rounded-full transition-all duration-500" style={{ width: widthPercent(metric.value, serviceMax), backgroundColor: metric.color }} /></div>
                        <span className="w-5 text-right text-[10px] font-pmedium text-slate-500">{metric.value}</span>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-100 bg-[#F8FAFD] p-4">
          <div className="mb-4 flex items-center gap-2"><ChartPie size={16} className="text-[#2563EB]" /><h4 className="text-[13px] font-pmedium text-slate-900">Market coverage share</h4></div>
          {totalMarkets > 0 ? (
            <>
              <div className="mx-auto flex h-36 w-36 items-center justify-center rounded-full" style={{ background: `conic-gradient(${donutStops.join(", ")})` }}>
                <div className="flex h-24 w-24 flex-col items-center justify-center rounded-full bg-white shadow-inner"><span className="text-2xl font-pmedium text-[#1E3D73]">{totalMarkets}</span><span className="text-[9px] font-pmedium uppercase tracking-wider text-slate-400">Markets</span></div>
              </div>
              <div className="mt-4 space-y-2">
                {data.services.map((service, index) => (
                  <div key={service.service} className="flex items-center justify-between gap-3 text-[10px] font-pmedium"><span className="flex min-w-0 items-center gap-2 text-slate-600"><i className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: SERVICE_COLORS[index % SERVICE_COLORS.length] }} /><span className="truncate">{SERVICE_LABELS[service.service]}</span></span><span className="text-slate-900">{service.markets}</span></div>
                ))}
              </div>
            </>
          ) : <p className="flex min-h-40 items-center justify-center text-center text-[12px] font-pmedium text-slate-500">Add markets served in Company Profile to populate this chart.</p>}
        </div>

        <div className="rounded-2xl border border-slate-100 bg-[#F8FAFD] p-4 xl:col-span-3">
          <div className="mb-4 flex items-center justify-between gap-3"><h4 className="text-[13px] font-pmedium text-slate-900">Six-month operational activity</h4><div className="flex gap-3 text-[10px] font-pmedium text-slate-500"><span className="inline-flex items-center gap-1.5"><i className="h-2 w-2 rounded-full bg-[#2563EB]" />Commissions</span><span className="inline-flex items-center gap-1.5"><i className="h-2 w-2 rounded-full bg-[#EA580C]" />Follow-ups</span></div></div>
          {hasMonthlyActivity ? (
            <div className="flex h-44 items-end justify-around gap-3 border-b border-slate-200 px-2 pt-4">
              {data.monthlyActivity.map((item) => (
                <div key={item.month} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-2">
                  <div className="flex h-[125px] w-full max-w-16 items-end justify-center gap-1.5">
                    <div title={`${item.commissions} commission records`} className="w-3 rounded-t bg-[#2563EB] transition-all duration-500" style={{ height: widthPercent(item.commissions, monthlyMax) }} />
                    <div title={`${item.followUps} follow-ups`} className="w-3 rounded-t bg-[#EA580C] transition-all duration-500" style={{ height: widthPercent(item.followUps, monthlyMax) }} />
                  </div>
                  <span className="text-[10px] font-pmedium uppercase text-slate-500">{monthLabel(item.month)}</span>
                </div>
              ))}
            </div>
          ) : <p className="flex min-h-36 items-center justify-center text-center text-[12px] font-pmedium text-slate-500">Operational activity will appear after commission or follow-up records are created.</p>}
        </div>
      </div>
    </section>
  );
};

export default PartnerAnalyticsCharts;
