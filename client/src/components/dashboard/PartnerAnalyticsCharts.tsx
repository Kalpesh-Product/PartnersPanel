import { useState, type ReactNode } from "react";
import Chart from "react-apexcharts";
import type { ApexOptions } from "apexcharts";
import { ChevronDown, ClipboardList, Clock3, TrendingUp, Wallet } from "lucide-react";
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

export interface PartnerPeriodStats {
  commissions: number[];
  followUps: number[];
  paid: number;
  pending: number;
  open: number;
  resolved: number;
}

export interface PartnerPerformancePeriod {
  labels: string[];
  overall: PartnerPeriodStats;
  services: Record<string, PartnerPeriodStats>;
}

export interface PartnerDashboardAnalytics {
  services: PartnerServiceAnalytics[];
  monthlyActivity: PartnerMonthlyActivity[];
  performance?: {
    weekly: PartnerPerformancePeriod;
    monthly: PartnerPerformancePeriod;
    yearly: PartnerPerformancePeriod;
  };
}

type Period = "weekly" | "monthly" | "yearly";

const PERIOD_TABS: Array<{ key: Period; label: string }> = [
  { key: "weekly", label: "Weekly" },
  { key: "monthly", label: "Monthly" },
  { key: "yearly", label: "Yearly" },
];

const emptyStats = (): PartnerPeriodStats => ({
  commissions: [],
  followUps: [],
  paid: 0,
  pending: 0,
  open: 0,
  resolved: 0,
});

const serviceLabel = (service: PartnerService) => SERVICE_LABELS[service] || String(service);
const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);

// Card chrome matching HostPanel's dashboard sections: title + subtitle, then
// the chart, with a consistent empty state.
const ChartCard = ({
  title,
  subtitle,
  badge,
  children,
}: {
  title: string;
  subtitle: string;
  badge?: string;
  children: ReactNode;
}) => (
  <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
    <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-4 py-3">
      <div className="min-w-0">
        <h4 className="truncate text-[13px] font-pmedium text-slate-900">{title}</h4>
        <p className="mt-0.5 text-[10px] font-pmedium text-slate-500">{subtitle}</p>
      </div>
      {badge ? (
        <span className="shrink-0 rounded-full border border-blue-100 bg-blue-50 px-2.5 py-1 text-[9px] font-pmedium uppercase tracking-[0.06em] text-blue-700">
          {badge}
        </span>
      ) : null}
    </div>
    <div className="p-3 sm:p-4">{children}</div>
  </section>
);

const EmptyChart = ({ height = 300, children }: { height?: number; children: ReactNode }) => (
  <div
    className="flex items-center justify-center px-6 text-center text-[11px] font-pmedium text-slate-500"
    style={{ height }}
  >
    {children}
  </div>
);

// Service performance: service dropdown + Weekly/Monthly/Yearly pills, KPI
// tiles, then the same chart language HostPanel dashboards use — a gradient
// area trend, donut splits, a resolution gauge and a coverage bar.
const PartnerAnalyticsCharts = ({ data }: { data: PartnerDashboardAnalytics }) => {
  const [scope, setScope] = useState<"all" | PartnerService>("all");
  const [period, setPeriod] = useState<Period>("monthly");

  const scopedServices = scope === "all" ? data.services : data.services.filter((item) => item.service === scope);
  const allTime = scopedServices.reduce(
    (accumulator, service) => ({
      markets: accumulator.markets + service.markets,
      offerings: accumulator.offerings + service.offerings,
      paid: accumulator.paid + service.paidCommissions,
      pending: accumulator.pending + service.pendingCommissions,
      open: accumulator.open + service.openFollowUps,
      resolved: accumulator.resolved + service.resolvedFollowUps,
    }),
    { markets: 0, offerings: 0, paid: 0, pending: 0, open: 0, resolved: 0 },
  );

  const periodData = data.performance?.[period];
  const labels = periodData
    ? periodData.labels
    : period === "monthly"
      ? data.monthlyActivity.map((item) => item.month.split("-")[1])
      : [];

  const stats: PartnerPeriodStats = periodData
    ? scope === "all"
      ? periodData.overall
      : periodData.services[scope] ?? emptyStats()
    : period === "monthly"
      ? {
          commissions: data.monthlyActivity.map((item) => item.commissions),
          followUps: data.monthlyActivity.map((item) => item.followUps),
          paid: allTime.paid,
          pending: allTime.pending,
          open: allTime.open,
          resolved: allTime.resolved,
        }
      : { ...emptyStats(), paid: allTime.paid, pending: allTime.pending, open: allTime.open, resolved: allTime.resolved };

  const commissionSeries = labels.map((_, index) => stats.commissions[index] ?? 0);
  const followUpSeries = labels.map((_, index) => stats.followUps[index] ?? 0);
  const periodCommissions = sum(commissionSeries);
  const periodFollowUps = sum(followUpSeries);
  const periodRecords = periodCommissions + periodFollowUps;
  const followUpTotal = stats.open + stats.resolved;
  const commissionTotal = stats.paid + stats.pending;
  const resolutionRate = followUpTotal ? Math.round((stats.resolved / followUpTotal) * 100) : 0;

  const trendOptions: ApexOptions = {
    chart: { type: "area", toolbar: { show: false }, zoom: { enabled: false }, fontFamily: "Poppins-Regular" },
    colors: ["#2563EB", "#10B981"],
    dataLabels: { enabled: false },
    stroke: { curve: "smooth", width: 3 },
    fill: { type: "gradient", gradient: { opacityFrom: 0.26, opacityTo: 0.04, stops: [0, 95, 100] } },
    grid: { borderColor: "#E2E8F0", strokeDashArray: 4 },
    legend: { position: "top", horizontalAlign: "right", fontSize: "11px" },
    xaxis: {
      categories: labels,
      labels: { style: { colors: "#64748B", fontSize: "10px" } },
      axisBorder: { show: false },
      axisTicks: { show: false },
    },
    yaxis: {
      min: 0,
      forceNiceScale: true,
      labels: { style: { colors: "#64748B", fontSize: "10px" }, formatter: (value) => String(Math.round(Number(value))) },
    },
    tooltip: { shared: true, intersect: false },
  };
  const trendSeries = [
    { name: "Commissions", data: commissionSeries },
    { name: "Follow-ups", data: followUpSeries },
  ];

  const donutOptions = (labelsList: string[], colors: string[], centerLabel: string, total: number): ApexOptions => ({
    chart: { type: "donut", fontFamily: "Poppins-Regular", toolbar: { show: false } },
    labels: labelsList,
    colors,
    legend: { position: "bottom", fontSize: "11px", itemMargin: { horizontal: 8, vertical: 3 } },
    dataLabels: { enabled: true, formatter: (value) => `${Number(value).toFixed(0)}%` },
    stroke: { width: 2, colors: ["#ffffff"] },
    tooltip: { y: { formatter: (value) => `${value} records` } },
    plotOptions: {
      pie: {
        donut: {
          size: "66%",
          labels: {
            show: true,
            value: { show: true, fontSize: "16px", fontWeight: 600 },
            total: { show: true, label: centerLabel, fontSize: "11px", fontWeight: 600, formatter: () => String(total) },
          },
        },
      },
    },
  });

  const gaugeOptions: ApexOptions = {
    chart: { type: "radialBar", fontFamily: "Poppins-Regular", toolbar: { show: false } },
    colors: ["#10B981"],
    plotOptions: {
      radialBar: {
        hollow: { size: "62%" },
        track: { background: "#EEF2F7" },
        dataLabels: {
          name: { fontSize: "11px", color: "#64748B" },
          value: { fontSize: "22px", fontWeight: 600, color: "#1E3D73" },
        },
      },
    },
    labels: ["Resolved"],
    fill: { type: "gradient", gradient: { shadeIntensity: 1, opacityFrom: 1, opacityTo: 1, stops: [0, 100] } },
  };

  const coverageOptions: ApexOptions = {
    chart: { type: "bar", fontFamily: "Poppins-Regular", toolbar: { show: false } },
    plotOptions: { bar: { horizontal: true, borderRadius: 5, barHeight: "46%" } },
    colors: ["#7C3AED", "#2563EB"],
    dataLabels: {
      enabled: true,
      style: { colors: ["#ffffff"], fontSize: "10px", fontWeight: 500 },
    },
    grid: { borderColor: "#E2E8F0", strokeDashArray: 4 },
    xaxis: {
      categories: ["Offerings", "Markets"],
      labels: { style: { colors: "#64748B", fontSize: "10px" } },
      axisBorder: { show: false },
      axisTicks: { show: false },
    },
    yaxis: { labels: { style: { colors: "#475569", fontSize: "10px" } } },
    legend: { show: false },
    tooltip: { y: { formatter: (value) => `${value} saved` } },
  };

  const tiles = [
    { label: "Total records", value: periodRecords, icon: ClipboardList, tone: "bg-blue-50 text-blue-700" },
    { label: "Commissions", value: periodCommissions, icon: Wallet, tone: "bg-emerald-50 text-emerald-700" },
    { label: "Follow-ups", value: periodFollowUps, icon: Clock3, tone: "bg-amber-50 text-amber-700" },
    { label: "Resolution rate", value: `${resolutionRate}%`, icon: TrendingUp, tone: "bg-violet-50 text-violet-700" },
  ];

  const scopeLabel = scope === "all" ? "All services" : serviceLabel(scope);

  return (
    <section
      className="rounded-[1.75rem] border border-blue-100 bg-white p-5 shadow-[0_12px_34px_rgba(30,61,115,0.06)] sm:p-6"
      data-tour="dashboard-analytics"
    >
      <div className="mb-5 flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#1E3D73] text-white">
            <TrendingUp size={18} />
          </div>
          <div>
            <p className="text-[9px] font-pmedium uppercase tracking-[0.2em] text-[#2563EB]">Live analytics</p>
            <h3 className="mt-0.5 text-lg font-pmedium text-[#1E3D73]">Service Performance</h3>
            <p className="mt-1 text-xs font-pmedium text-slate-500">
              Service-scoped commission and follow-up analytics for the window you choose.
            </p>
          </div>
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <label className="flex flex-col gap-1">
            <span className="text-[9px] font-pmedium uppercase tracking-[0.14em] text-slate-400">Service</span>
            <div className="relative">
              <select
                value={scope}
                onChange={(event) => setScope(event.target.value === "all" ? "all" : (event.target.value as PartnerService))}
                className="h-10 w-full min-w-[190px] appearance-none rounded-xl border border-slate-200 bg-white pl-3 pr-9 text-[11px] font-pmedium text-slate-700 outline-none transition focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/15 sm:w-auto"
              >
                <option value="all">All services</option>
                {data.services.map((item) => (
                  <option key={item.service} value={item.service}>
                    {serviceLabel(item.service)}
                  </option>
                ))}
              </select>
              <ChevronDown size={14} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-slate-400" />
            </div>
          </label>

          <div className="flex items-center gap-1 rounded-xl border border-slate-200 bg-white p-1" role="tablist" aria-label="Performance period">
            {PERIOD_TABS.map((tab) => {
              const isActive = period === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => setPeriod(tab.key)}
                  className={`rounded-md px-3.5 py-2 text-[10px] font-pmedium transition ${
                    isActive ? "bg-[#2563EB] text-white shadow-sm" : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {tiles.map(({ label, value, icon: Icon, tone }) => (
          <div key={label} className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
            <div className="min-w-0">
              <p className="truncate text-[9px] font-pmedium uppercase tracking-[0.08em] text-slate-500">{label}</p>
              <p className="mt-1 text-[20px] font-pmedium leading-none text-slate-900">{value}</p>
            </div>
            <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${tone}`}>
              <Icon size={16} />
            </span>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <div className="xl:col-span-2">
          <ChartCard
            title="Activity trend"
            subtitle="Commissions and follow-ups created in each bucket of the selected window."
            badge={`${periodRecords} in ${period}`}
          >
            {periodRecords > 0 ? (
              <Chart options={trendOptions} series={trendSeries} type="area" height={310} />
            ) : (
              <EmptyChart height={310}>No commission or follow-up records in this {period} window yet.</EmptyChart>
            )}
          </ChartCard>
        </div>

        <ChartCard title="Follow-up health" subtitle={`${scopeLabel} · open versus resolved follow-ups.`}>
          {followUpTotal > 0 ? (
            <Chart
              options={donutOptions(["Open", "Resolved"], ["#F59E0B", "#10B981"], "Follow-ups", followUpTotal)}
              series={[stats.open, stats.resolved]}
              type="donut"
              height={310}
            />
          ) : (
            <EmptyChart height={310}>No follow-up records for this service in the selected window.</EmptyChart>
          )}
        </ChartCard>

        <ChartCard title="Commission status" subtitle={`${scopeLabel} · paid versus pending ledger entries.`}>
          {commissionTotal > 0 ? (
            <Chart
              options={donutOptions(["Paid", "Pending"], ["#10B981", "#2563EB"], "Commissions", commissionTotal)}
              series={[stats.paid, stats.pending]}
              type="donut"
              height={310}
            />
          ) : (
            <EmptyChart height={310}>No commission records for this service in the selected window.</EmptyChart>
          )}
        </ChartCard>

        <ChartCard title="Resolution rate" subtitle="Resolved share of the follow-ups in this window.">
          {followUpTotal > 0 ? (
            <Chart options={gaugeOptions} series={[resolutionRate]} type="radialBar" height={310} />
          ) : (
            <EmptyChart height={310}>Resolution rate appears once follow-ups are logged.</EmptyChart>
          )}
        </ChartCard>

        <ChartCard title="Profile coverage" subtitle={`${scopeLabel} · markets and offerings saved on the account.`} badge="All time">
          {allTime.markets + allTime.offerings > 0 ? (
            <Chart options={coverageOptions} series={[{ name: "Saved", data: [allTime.offerings, allTime.markets] }]} type="bar" height={310} />
          ) : (
            <EmptyChart height={310}>Add markets served and services offered in Company Details to populate this chart.</EmptyChart>
          )}
        </ChartCard>
      </div>
    </section>
  );
};

export default PartnerAnalyticsCharts;
