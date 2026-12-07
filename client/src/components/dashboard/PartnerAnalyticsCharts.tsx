import { useState, type CSSProperties, type ElementType, type ReactNode } from "react";
import Chart from "react-apexcharts";
import type { ApexOptions } from "apexcharts";
import {
  ArrowRight,
  BarChart3,
  ChevronDown,
  ClipboardList,
  Clock3,
  Layers,
  Target,
  TrendingUp,
  Wallet,
} from "lucide-react";
import { SERVICE_LABELS, type PartnerService } from "../../lib/partnerServices";
import { serviceDashboardCopy } from "../../lib/partnerDashboard";

export interface PartnerServiceAnalytics {
  service: PartnerService;
  markets: number;
  offerings: number;
  paidCommissions: number;
  pendingCommissions: number;
  openFollowUps: number;
  resolvedFollowUps: number;
  totalCases?: number;
  awaitingCases?: number;
  activeCases?: number;
  completedCases?: number;
  closedCases?: number;
}

export interface PartnerMonthlyActivity {
  month: string;
  commissions: number;
  followUps: number;
  cases?: number;
}

export interface PartnerPeriodStats {
  commissions: number[];
  followUps: number[];
  cases?: number[];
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

export interface PartnerRecentLead {
  id: string;
  caseRef: string;
  service: PartnerService;
  clientName: string;
  status: string;
  detail: string;
  createdAt: string;
}

export interface PartnerOpenRequest {
  id: string;
  kind: "lead" | "followUp";
  service: PartnerService;
  clientName: string;
  reference: string;
  detail: string;
  status: string;
  dueAt: string | null;
  createdAt: string;
}

export interface PartnerDashboardAnalytics {
  services: PartnerServiceAnalytics[];
  recentLeads?: PartnerRecentLead[];
  openRequests?: PartnerOpenRequest[];
  monthlyActivity: PartnerMonthlyActivity[];
  performance?: {
    weekly: PartnerPerformancePeriod;
    monthly: PartnerPerformancePeriod;
    yearly: PartnerPerformancePeriod;
  };
}

type Period = "weekly" | "monthly" | "yearly";
type Metric = "commissions" | "followUps" | "cases";

const PERIOD_TABS: Array<{ key: Period; label: string }> = [
  { key: "weekly", label: "Weekly" },
  { key: "monthly", label: "Monthly" },
  { key: "yearly", label: "Yearly" },
];

// Leads come first by default, then follow-ups, then commissions — matching
// how a partner works through the dashboard: new opportunities, then replies,
// then money.
const METRIC_TABS: Array<{ key: Metric; label: string }> = [
  { key: "cases", label: "Leads" },
  { key: "followUps", label: "Follow-ups" },
  { key: "commissions", label: "Commissions" },
];

// One stable accent per service so the same colour follows a service through
// the comparison bar, activity mix, trend series and scorecards.
const SERVICE_COLORS: Record<PartnerService, string> = {
  visaPartner: "#2563EB",
  companySetupPartner: "#0891B2",
  activationSupportPartner: "#EA580C",
  consultationSupportPartner: "#7C3AED",
  workationPartner: "#059669",
};

const METRIC_COLORS: Record<Metric, string> = {
  commissions: "#2563EB",
  followUps: "#F59E0B",
  cases: "#7C3AED",
};

const emptyStats = (): PartnerPeriodStats => ({
  commissions: [],
  followUps: [],
  cases: [],
  paid: 0,
  pending: 0,
  open: 0,
  resolved: 0,
});

const serviceLabel = (service: PartnerService) => SERVICE_LABELS[service] || String(service);
const serviceShort = (service: PartnerService) => serviceDashboardCopy[service]?.short || serviceLabel(service);
const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);
const sumValues = (...values: Array<number | undefined>) => values.reduce<number>((total, value) => total + (value || 0), 0);
const percentage = (value: number, total: number) => (total > 0 ? Math.round((value / total) * 100) : 0);
const numberFormat = new Intl.NumberFormat("en-US");

const totalForService = (service: PartnerServiceAnalytics) =>
  sumValues(service.totalCases, service.paidCommissions, service.pendingCommissions, service.openFollowUps, service.resolvedFollowUps);

// Card chrome matching HostPanel's dashboard sections: title + subtitle, then
// the chart, with a consistent empty state.
const ChartCard = ({
  title,
  subtitle,
  badge,
  className = "",
  children,
}: {
  title: string;
  subtitle: string;
  badge?: string;
  className?: string;
  children: ReactNode;
}) => (
  <section className={`overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)] ${className}`}>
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

const StatTile = ({
  label,
  value,
  sub,
  icon: Icon,
  tone,
}: {
  label: string;
  value: string | number;
  sub: string;
  icon: ElementType;
  tone: string;
}) => (
  <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
    <div className="min-w-0">
      <p className="truncate text-[9px] font-pmedium uppercase tracking-[0.08em] text-slate-500">{label}</p>
      <p className="mt-1 text-[20px] font-pmedium leading-none text-slate-900">{value}</p>
      <p className="mt-1 truncate text-[9px] font-pmedium text-slate-400">{sub}</p>
    </div>
    <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${tone}`}>
      <Icon size={16} />
    </span>
  </div>
);

const MetricPill = ({ label, value, tone }: { label: string; value: number; tone: string }) => (
  <div className="rounded-lg border border-slate-100 bg-slate-50/70 px-2.5 py-2">
    <p className={`text-[15px] font-pmedium leading-none ${tone}`}>{value}</p>
    <p className="mt-1 truncate text-[8px] font-pmedium uppercase tracking-[0.08em] text-slate-500">{label}</p>
  </div>
);

const PartnerAnalyticsCharts = ({ data }: { data: PartnerDashboardAnalytics }) => {
  const [scope, setScope] = useState<"all" | PartnerService>("all");
  const [period, setPeriod] = useState<Period>("monthly");
  const [metric, setMetric] = useState<Metric>("cases");

  const hasComparison = data.services.length > 1;
  const scopedServices = scope === "all" ? data.services : data.services.filter((item) => item.service === scope);

  const allTime = scopedServices.reduce(
    (accumulator, service) => ({
      markets: accumulator.markets + service.markets,
      offerings: accumulator.offerings + service.offerings,
      paid: accumulator.paid + service.paidCommissions,
      pending: accumulator.pending + service.pendingCommissions,
      open: accumulator.open + service.openFollowUps,
      resolved: accumulator.resolved + service.resolvedFollowUps,
      cases: accumulator.cases + (service.totalCases || 0),
      awaiting: accumulator.awaiting + (service.awaitingCases || 0),
      active: accumulator.active + (service.activeCases || 0),
      completed: accumulator.completed + (service.completedCases || 0),
      closed: accumulator.closed + (service.closedCases || 0),
    }),
    { markets: 0, offerings: 0, paid: 0, pending: 0, open: 0, resolved: 0, cases: 0, awaiting: 0, active: 0, completed: 0, closed: 0 },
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
          cases: data.monthlyActivity.map((item) => item.cases || 0),
          paid: allTime.paid,
          pending: allTime.pending,
          open: allTime.open,
          resolved: allTime.resolved,
        }
      : { ...emptyStats(), paid: allTime.paid, pending: allTime.pending, open: allTime.open, resolved: allTime.resolved };

  const commissionSeries = labels.map((_, index) => stats.commissions[index] ?? 0);
  const followUpSeries = labels.map((_, index) => stats.followUps[index] ?? 0);
  const caseSeries = labels.map((_, index) => stats.cases?.[index] ?? 0);
  const periodCommissions = sum(commissionSeries);
  const periodFollowUps = sum(followUpSeries);
  const periodCases = sum(caseSeries);
  const periodRecords = periodCommissions + periodFollowUps + periodCases;

  const followUpTotal = stats.open + stats.resolved;
  const commissionTotal = stats.paid + stats.pending;
  const resolutionRate = followUpTotal ? Math.round((stats.resolved / followUpTotal) * 100) : 0;
  const caseTotal = allTime.cases;
  const caseOpenLoad = allTime.awaiting + allTime.active;
  const completionRate = caseTotal ? Math.round((allTime.completed / caseTotal) * 100) : 0;

  const metricSeriesByService = data.services.map((service) => ({
    name: serviceShort(service.service),
    data: labels.map((_, index) => {
      const serviceStats = periodData?.services[service.service];
      const values = serviceStats?.[metric];
      return values?.[index] ?? 0;
    }),
  }));
  const activeMetricSeries =
    scope === "all"
      ? metricSeriesByService
      : [
          {
            name: serviceShort(scope),
            data: labels.map((_, index) => {
              const values = stats[metric];
              return values?.[index] ?? 0;
            }),
          },
        ];
  const metricTotal = activeMetricSeries.reduce((total, series) => total + sum(series.data), 0);

  const trendOptions: ApexOptions = {
    chart: { type: "area", toolbar: { show: false }, zoom: { enabled: false }, fontFamily: "Poppins-SemiBold" },
    colors:
      scope === "all" && activeMetricSeries.length > 1
        ? data.services.map((service) => SERVICE_COLORS[service.service])
        : [METRIC_COLORS[metric]],
    dataLabels: { enabled: false },
    stroke: { curve: "smooth", width: 3 },
    fill: { type: "gradient", gradient: { opacityFrom: 0.24, opacityTo: 0.03, stops: [0, 95, 100] } },
    grid: { borderColor: "#E2E8F0", strokeDashArray: 4 },
    legend: {
      show: scope === "all" && activeMetricSeries.length > 1,
      position: "top",
      horizontalAlign: "right",
      fontSize: "11px",
    },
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

  const donutOptions = (labelsList: string[], colors: string[], centerLabel: string, total: number): ApexOptions => ({
    chart: { type: "donut", fontFamily: "Poppins-SemiBold", toolbar: { show: false } },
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

  const comparisonOptions: ApexOptions = {
    chart: { type: "bar", toolbar: { show: false }, fontFamily: "Poppins-SemiBold" },
    colors: ["#7C3AED", "#2563EB", "#F59E0B", "#10B981"],
    plotOptions: { bar: { borderRadius: 4, columnWidth: "48%" } },
    dataLabels: {
      enabled: true,
      formatter: (value) => String(Math.round(Number(value))),
      style: { fontSize: "10px", fontWeight: 600, colors: ["#ffffff"] },
    },
    grid: { borderColor: "#E2E8F0", strokeDashArray: 4 },
    legend: { position: "top", horizontalAlign: "right", fontSize: "11px" },
    xaxis: {
      categories: data.services.map((service) => serviceShort(service.service)),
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
  const comparisonSeries = [
    { name: "Leads", data: data.services.map((service) => service.totalCases || 0) },
    {
      name: "Commissions",
      data: data.services.map((service) => service.paidCommissions + service.pendingCommissions),
    },
    {
      name: "Follow-ups",
      data: data.services.map((service) => service.openFollowUps + service.resolvedFollowUps),
    },
    { name: "Coverage", data: data.services.map((service) => service.markets + service.offerings) },
  ];
  const comparisonTotal = comparisonSeries.reduce((total, series) => total + sum(series.data), 0);

  const mixDonut = {
    labels: data.services.map((service) => serviceShort(service.service)),
    colors: data.services.map((service) => SERVICE_COLORS[service.service]),
    series: data.services.map(totalForService),
  };
  const mixTotal = sum(mixDonut.series);

  const workloadOptions: ApexOptions = {
    chart: { type: "bar", toolbar: { show: false }, fontFamily: "Poppins-SemiBold", stacked: true },
    colors: ["#F59E0B", "#7C3AED", "#2563EB"],
    plotOptions: { bar: { horizontal: true, borderRadius: 4, barHeight: "54%" } },
    dataLabels: {
      enabled: true,
      formatter: (value) => String(Math.round(Number(value))),
      style: { fontSize: "10px", fontWeight: 600, colors: ["#ffffff"] },
    },
    grid: { borderColor: "#E2E8F0", strokeDashArray: 4 },
    legend: { position: "bottom", horizontalAlign: "center", fontSize: "11px" },
    xaxis: {
      categories: data.services.map((service) => serviceShort(service.service)),
      labels: { style: { colors: "#64748B", fontSize: "10px" } },
      axisBorder: { show: false },
      axisTicks: { show: false },
    },
    yaxis: { labels: { style: { colors: "#475569", fontSize: "10px" } } },
    tooltip: { shared: true, intersect: false },
  };
  const workloadSeries = [
    { name: "Awaiting review", data: data.services.map((service) => service.awaitingCases || 0) },
    { name: "Active leads", data: data.services.map((service) => service.activeCases || 0) },
    { name: "Open follow-ups", data: data.services.map((service) => service.openFollowUps) },
  ];
  const workloadTotal = workloadSeries.reduce((total, series) => total + sum(series.data), 0);

  const gaugeOptions: ApexOptions = {
    chart: { type: "radialBar", fontFamily: "Poppins-SemiBold", toolbar: { show: false } },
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
    chart: { type: "bar", fontFamily: "Poppins-SemiBold", toolbar: { show: false } },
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

  const scopeLabel = scope === "all" ? "All services" : serviceLabel(scope);
  const tiles = [
    {
      label: "Total activity",
      value: numberFormat.format(periodRecords),
      sub: `${period} records`,
      icon: ClipboardList,
      tone: "bg-blue-50 text-blue-700",
    },
    {
      label: "Leads",
      value: numberFormat.format(periodCases),
      sub: `${allTime.awaiting} awaiting now`,
      icon: Layers,
      tone: "bg-violet-50 text-violet-700",
    },
    {
      label: "Commissions",
      value: numberFormat.format(periodCommissions),
      sub: `${stats.paid} paid · ${stats.pending} pending`,
      icon: Wallet,
      tone: "bg-emerald-50 text-emerald-700",
    },
    {
      label: "Follow-ups",
      value: numberFormat.format(periodFollowUps),
      sub: `${stats.open} open in window`,
      icon: Clock3,
      tone: "bg-amber-50 text-amber-700",
    },
    {
      label: "Resolution rate",
      value: `${resolutionRate}%`,
      sub: `${stats.resolved} resolved`,
      icon: Target,
      tone: "bg-cyan-50 text-cyan-700",
    },
  ];

  return (
    <section
      className="rounded-[1.75rem] border border-blue-100 bg-white p-5 font-pmedium shadow-[0_12px_34px_rgba(30,61,115,0.06)] sm:p-6"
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
            <p className="mt-1 max-w-2xl text-xs font-pmedium text-slate-500">
              Compare every enabled service, then drill into its leads, commissions, follow-ups and coverage for the
              window you choose.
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

      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-5">
        {tiles.map(({ label, value, sub, icon, tone }) => (
          <StatTile key={label} label={label} value={value} sub={sub} icon={icon} tone={tone} />
        ))}
      </div>

      {hasComparison ? (
        <div className="mb-5">
          <ChartCard
            title="Service comparison"
            subtitle="All-time leads, commission records, follow-ups and saved coverage across every enabled service."
            badge={`${data.services.length} services`}
          >
            {comparisonTotal > 0 ? (
              <Chart options={comparisonOptions} series={comparisonSeries} type="bar" height={300} />
            ) : (
              <EmptyChart height={300}>
                Service records will appear here once leads, commissions or follow-ups are logged.
              </EmptyChart>
            )}
          </ChartCard>
        </div>
      ) : null}

      <div className="mb-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 className="text-[13px] font-pmedium text-slate-900">Service scorecards</h4>
            <p className="mt-0.5 text-[10px] font-pmedium text-slate-500">
              Every service enabled on your account, side by side. Select a card to focus the charts below.
            </p>
          </div>
          {scope !== "all" ? (
            <button
              type="button"
              onClick={() => setScope("all")}
              className="rounded-full border border-slate-200 bg-white px-3 py-1.5 text-[9px] font-pmedium uppercase tracking-widest text-slate-600 transition hover:border-blue-200 hover:text-blue-700"
            >
              Show all services
            </button>
          ) : null}
        </div>
        <div className="flex flex-wrap justify-center gap-3">
          {data.services.map((service) => {
            const accent = SERVICE_COLORS[service.service];
            const serviceCases = service.totalCases || 0;
            const serviceCommissions = service.paidCommissions + service.pendingCommissions;
            const serviceFollowUps = service.openFollowUps + service.resolvedFollowUps;
            const serviceResolution = percentage(service.resolvedFollowUps, serviceFollowUps);
            const isActive = scope === service.service;
            return (
              <button
                key={service.service}
                type="button"
                onClick={() => setScope(service.service)}
                style={{ "--service-color": accent } as CSSProperties}
                className={`group flex w-full flex-col rounded-2xl border bg-white p-4 text-left shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition duration-200 hover:-translate-y-0.5 hover:shadow-[0_8px_18px_rgba(15,23,42,0.08)] sm:w-[calc(50%-0.375rem)] xl:w-[calc(33.333%-0.5rem)] ${
                  isActive ? "border-[var(--service-color)] ring-1 ring-[var(--service-color)]/20" : "border-slate-200 hover:border-[var(--service-color)]"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: accent }} />
                    <div className="min-w-0">
                      <p className="truncate text-[12px] font-pmedium text-slate-900">{serviceShort(service.service)}</p>
                      <p className="mt-0.5 truncate text-[9px] font-pmedium text-slate-400">
                        {service.markets} markets · {service.offerings} offerings
                      </p>
                    </div>
                  </div>
                  <span
                    className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-slate-50 text-slate-400 transition group-hover:bg-[var(--service-color)] group-hover:text-white"
                    aria-hidden
                  >
                    <ArrowRight size={12} />
                  </span>
                </div>

                <div className="mt-3 flex items-end justify-between gap-2">
                  <div>
                    <p className="text-[22px] font-pmedium leading-none text-slate-900">{serviceCases}</p>
                    <p className="mt-1 text-[9px] font-pmedium uppercase tracking-[0.08em] text-slate-400">Total leads</p>
                  </div>
                  <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[8px] font-pmedium uppercase tracking-[0.06em] text-amber-700">
                    {service.awaitingCases || 0} awaiting
                  </span>
                </div>

                <div className="mt-3 grid grid-cols-4 gap-1.5">
                  <MetricPill label="Active" value={service.activeCases || 0} tone="text-violet-700" />
                  <MetricPill label="Done" value={service.completedCases || 0} tone="text-emerald-700" />
                  <MetricPill label="Comm." value={serviceCommissions} tone="text-blue-700" />
                  <MetricPill label="Follow" value={serviceFollowUps} tone="text-amber-700" />
                </div>

                <div className="mt-3">
                  <div className="mb-1 flex items-center justify-between text-[8px] font-pmedium uppercase tracking-[0.08em]">
                    <span className="text-slate-400">Follow-up resolution</span>
                    <span className="text-slate-600">{serviceResolution}%</span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-slate-100">
                    <div
                      className="h-full rounded-full transition-all duration-500"
                      style={{ width: `${serviceResolution}%`, backgroundColor: accent }}
                    />
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      <div className="mb-5">
        <ChartCard
          title="Activity trend"
          subtitle={`${scopeLabel} · how the selected metric moved across each ${period} bucket.`}
          badge={`${numberFormat.format(metricTotal)} in ${period}`}
        >
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 p-1" role="tablist" aria-label="Trend metric">
              {METRIC_TABS.map((tab) => {
                const isActive = metric === tab.key;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => setMetric(tab.key)}
                    className={`rounded-md px-3 py-1.5 text-[10px] font-pmedium transition ${
                      isActive ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-800"
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
            <span className="text-[9px] font-pmedium uppercase tracking-[0.08em] text-slate-400">
              {scope === "all" && activeMetricSeries.length > 1 ? "One line per service" : scopeLabel}
            </span>
          </div>
          {metricTotal > 0 ? (
            <Chart options={trendOptions} series={activeMetricSeries} type="area" height={320} />
          ) : (
            <EmptyChart height={320}>
              No {METRIC_TABS.find((tab) => tab.key === metric)?.label.toLowerCase()} records in this {period} window.
            </EmptyChart>
          )}
        </ChartCard>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <ChartCard title="Activity mix" subtitle="Each service's share of all leads, commissions and follow-ups.">
          {mixTotal > 0 ? (
            <Chart
              options={donutOptions(mixDonut.labels, mixDonut.colors, "Records", mixTotal)}
              series={mixDonut.series}
              type="donut"
              height={310}
            />
          ) : (
            <EmptyChart height={310}>No activity records are linked to your services yet.</EmptyChart>
          )}
        </ChartCard>

        <ChartCard
          title="Lead pipeline"
          subtitle={`${scopeLabel} · current stage of every assigned lead.`}
          badge={caseTotal ? `${completionRate}% done` : undefined}
        >
          {caseTotal > 0 ? (
            <Chart
              options={donutOptions(
                ["Awaiting review", "Active", "Completed", "Closed"],
                ["#F59E0B", "#7C3AED", "#10B981", "#94A3B8"],
                "Leads",
                caseTotal,
              )}
              series={[allTime.awaiting, allTime.active, allTime.completed, allTime.closed]}
              type="donut"
              height={310}
            />
          ) : (
            <EmptyChart height={310}>No leads have been assigned to this service yet.</EmptyChart>
          )}
        </ChartCard>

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
            <Chart
              options={coverageOptions}
              series={[{ name: "Saved", data: [allTime.offerings, allTime.markets] }]}
              type="bar"
              height={310}
            />
          ) : (
            <EmptyChart height={310}>Add markets served and services offered in Company Details to populate this chart.</EmptyChart>
          )}
        </ChartCard>

        <ChartCard
          title="Workload by service"
          subtitle="Awaiting reviews, active leads and open follow-ups across every enabled service."
          badge={caseOpenLoad || workloadTotal ? `${caseOpenLoad} open leads` : undefined}
          className="md:col-span-2"
        >
          {workloadTotal > 0 ? (
            <Chart options={workloadOptions} series={workloadSeries} type="bar" height={310} />
          ) : (
            <EmptyChart height={310}>Workload appears once leads or follow-ups are assigned to your services.</EmptyChart>
          )}
        </ChartCard>
      </div>

      <div className="mt-4 flex items-start gap-2 rounded-xl border border-blue-100 bg-blue-50/60 px-3.5 py-3">
        <BarChart3 size={15} className="mt-0.5 shrink-0 text-[#2563EB]" />
        <p className="text-[10px] font-pmedium leading-relaxed text-slate-600">
          <span className="text-[#1E3D73]">Reading the data:</span> leads are service requests assigned to you, commissions
          are your paid and pending ledger entries, and follow-ups are the records WONO staff track until resolved. Use the
          service cards or the dropdown to switch between a single service and the whole account.
        </p>
      </div>
    </section>
  );
};

export default PartnerAnalyticsCharts;
