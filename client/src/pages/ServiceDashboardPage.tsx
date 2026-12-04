import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Navigate, useNavigate, useParams } from "react-router-dom";
import Chart from "react-apexcharts";
import type { ApexOptions } from "apexcharts";
import {
  BarChart3,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CircleDollarSign,
  ClipboardList,
  Clock3,
  Eye,
  Inbox,
  MapPinned,
  TicketCheck,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import api from "../lib/axios";
import { useAppShell } from "../context/appShellContext";
import DashboardModuleCard from "../components/DashboardModuleCard";
import SupportDataTable, { type SupportColumn } from "../components/support/SupportDataTable";
import DonutChart from "../components/graphs/DonutChart";
import HeroBanner from "../components/dashboard/HeroBanner";
import type { PartnerDashboardAnalytics } from "../components/dashboard/PartnerAnalyticsCharts";
import { PARTNER_SERVICES, SERVICE_LABELS, type PartnerService } from "../lib/partnerServices";
import { serviceDashboardCopy } from "../lib/partnerDashboard";
import { VISA_CASE_STATUS_LABELS, visaCaseStatusTone } from "../types/visaCase";
import visaBannerImage from "../assets/module-banners/visa-support-partner-banner.png";
import companySetupBannerImage from "../assets/module-banners/company-setup-partner-banner.png";
import activationBannerImage from "../assets/module-banners/activation-support-partner-banner.png";
import consultationBannerImage from "../assets/module-banners/consultation-support-partner-banner.png";
import workationBannerImage from "../assets/module-banners/workation-support-partner-banner.png";

type Stat = {
  label: string;
  value: number;
  note: string;
  badge: string;
  icon: LucideIcon;
  accent: string;
  iconTone: string;
  labelTone: string;
  badgeTone: string;
  progress: number;
  progressTone: string;
};

type ServiceCaseSummary = {
  _id: string;
  caseRef: string;
  status: string;
  createdAt: string;
  clientSnapshot: { fullName: string };
  requestDetails: { destinationCountry?: string; destinationState?: string };
};

type ServiceDashboardConfig = {
  banner: string;
  description: string;
  accent: string;
};

const IN_PROGRESS_STATUSES = ["accepted_awaiting_quote", "quote_received", "negotiating", "quote_accepted", "payment_pending", "payment_confirmed", "in_progress"];
const CLOSED_STATUSES = ["partner_declined", "partner_response_expired", "quote_declined", "cancelled"];

type ActivityPeriod = "Yearly" | "Monthly" | "Weekly";
const ACTIVITY_PERIODS: ActivityPeriod[] = ["Yearly", "Monthly", "Weekly"];

type OpsPeriod = "weekly" | "monthly" | "yearly";
const OPS_PERIODS: Array<{ key: OpsPeriod; label: string }> = [
  { key: "weekly", label: "Weekly" },
  { key: "monthly", label: "Monthly" },
  { key: "yearly", label: "Yearly" },
];

const SERVICE_CONFIG: Record<PartnerService, ServiceDashboardConfig> = {
  visaPartner: {
    banner: visaBannerImage,
    description: "Monitor visa services, applications, follow-ups, commission records, and market coverage.",
    accent: "#2563EB",
  },
  companySetupPartner: {
    banner: companySetupBannerImage,
    description: "Monitor company setup services, client requests, follow-ups, commissions, and market coverage.",
    accent: "#0891B2",
  },
  activationSupportPartner: {
    banner: activationBannerImage,
    description: "Monitor activation services, onboarding requests, follow-ups, commissions, and market coverage.",
    accent: "#EA580C",
  },
  consultationSupportPartner: {
    banner: consultationBannerImage,
    description: "Monitor consultation services, advisory requests, follow-ups, commissions, and market coverage.",
    accent: "#7C3AED",
  },
  workationPartner: {
    banner: workationBannerImage,
    description: "Monitor workation offerings, booking requests, follow-ups, commissions, and destination coverage.",
    accent: "#059669",
  },
};

const Panel = ({ title, subtitle, actions, children }: { title: string; subtitle: string; actions?: ReactNode; children: ReactNode }) => (
  <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
      <div>
        <h2 className="text-[11px] font-pmedium uppercase tracking-[0.08em] text-[#1E3D73]">{title}</h2>
        <p className="mt-1 text-[11px] font-pmedium text-slate-500">{subtitle}</p>
      </div>
      {actions}
    </div>
    {children}
  </section>
);

const StatusChip = ({ status }: { status: string }) => (
  <span className={`inline-flex rounded-full border px-2.5 py-1 text-[9px] font-pmedium uppercase tracking-[0.06em] ${visaCaseStatusTone(status)}`}>
    {VISA_CASE_STATUS_LABELS[status] || status.replaceAll("_", " ")}
  </span>
);

const percentage = (value: number, total: number) => total > 0 ? Math.round((value / total) * 100) : 0;

const isPartnerService = (value?: string): value is PartnerService =>
  PARTNER_SERVICES.includes(value as PartnerService);

const ServiceDashboardPage = () => {
  const { service: serviceParam } = useParams();
  const navigate = useNavigate();
  const { profile, services } = useAppShell();
  const [analytics, setAnalytics] = useState<PartnerDashboardAnalytics | null>(null);
  const [caseRows, setCaseRows] = useState<ServiceCaseSummary[]>([]);
  const [activityPeriod, setActivityPeriod] = useState<ActivityPeriod>("Monthly");
  const [activityAnchor, setActivityAnchor] = useState(() => new Date());
  const [opsPeriod, setOpsPeriod] = useState<OpsPeriod>("monthly");

  useEffect(() => {
    let active = true;
    api.get("/partners/me/dashboard-analytics")
      .then(({ data }) => {
        if (active) setAnalytics(data?.data || null);
      })
      .catch(() => {
        if (active) setAnalytics(null);
      });
    return () => { active = false; };
  }, []);

  const service = isPartnerService(serviceParam) ? serviceParam : null;

  useEffect(() => {
    if (!service) return;
    let active = true;
    api.get("/partners/me/cases", { params: { service } })
      .then(({ data }) => {
        if (active) setCaseRows(Array.isArray(data?.data) ? data.data : []);
      })
      .catch(() => {
        if (active) setCaseRows([]);
      });
    return () => { active = false; };
  }, [service]);

  const serviceAnalytics = useMemo(
    () => analytics?.services.find((item) => item.service === service),
    [analytics, service],
  );

  const activityData = useMemo(() => {
    let start: Date;
    let end: Date;
    let categories: string[];

    if (activityPeriod === "Yearly") {
      start = new Date(activityAnchor.getFullYear(), 0, 1, 0, 0, 0, 0);
      end = new Date(activityAnchor.getFullYear(), 11, 31, 23, 59, 59, 999);
      categories = Array.from({ length: 12 }, (_, index) => new Date(activityAnchor.getFullYear(), index, 1).toLocaleDateString("en", { month: "short" }));
    } else if (activityPeriod === "Monthly") {
      start = new Date(activityAnchor.getFullYear(), activityAnchor.getMonth(), 1, 0, 0, 0, 0);
      end = new Date(activityAnchor.getFullYear(), activityAnchor.getMonth() + 1, 0, 23, 59, 59, 999);
      categories = Array.from({ length: end.getDate() }, (_, index) => String(index + 1).padStart(2, "0"));
    } else {
      const day = activityAnchor.getDay();
      const mondayOffset = day === 0 ? -6 : 1 - day;
      start = new Date(activityAnchor);
      start.setDate(activityAnchor.getDate() + mondayOffset);
      start.setHours(0, 0, 0, 0);
      end = new Date(start);
      end.setDate(start.getDate() + 6);
      end.setHours(23, 59, 59, 999);
      categories = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
    }

    const series = {
      total: new Array(categories.length).fill(0),
      accepted: new Array(categories.length).fill(0),
      rejected: new Array(categories.length).fill(0),
      expired: new Array(categories.length).fill(0),
    };

    caseRows.forEach((row) => {
      const createdAt = new Date(row.createdAt);
      if (Number.isNaN(createdAt.getTime()) || createdAt < start || createdAt > end) return;
      const index = activityPeriod === "Yearly"
        ? createdAt.getMonth()
        : activityPeriod === "Monthly"
          ? createdAt.getDate() - 1
          : Math.floor((createdAt.getTime() - start.getTime()) / 86400000);
      if (index < 0 || index >= categories.length) return;

      series.total[index] += 1;
      if (row.status === "partner_declined") series.rejected[index] += 1;
      else if (row.status === "partner_response_expired") series.expired[index] += 1;
      else if (row.status !== "awaiting_partner" && row.status !== "cancelled") series.accepted[index] += 1;
    });

    const total = series.total.reduce((sum, value) => sum + value, 0);
    const periodLabel = activityPeriod === "Yearly"
      ? String(activityAnchor.getFullYear())
      : activityPeriod === "Monthly"
        ? activityAnchor.toLocaleDateString("en", { month: "long", year: "numeric" })
        : `${start.toLocaleDateString("en", { day: "2-digit", month: "short" })} – ${end.toLocaleDateString("en", { day: "2-digit", month: "short", year: "numeric" })}`;

    return { categories, series, total, periodLabel };
  }, [activityAnchor, activityPeriod, caseRows]);

  const moveActivityPeriod = (direction: -1 | 1) => {
    setActivityAnchor((current) => {
      const next = new Date(current);
      if (activityPeriod === "Yearly") next.setFullYear(current.getFullYear() + direction);
      else if (activityPeriod === "Monthly") next.setMonth(current.getMonth() + direction);
      else next.setDate(current.getDate() + direction * 7);
      return next;
    });
  };

  if (!service || !services.includes(service)) return <Navigate to="/dashboard" replace />;

  const config = SERVICE_CONFIG[service];
  const copy = serviceDashboardCopy[service];
  const serviceLabel = SERVICE_LABELS[service];
  const serviceProfile = profile.services.find((item) => item.service === service);
  const location = [serviceProfile?.city, serviceProfile?.state, serviceProfile?.countryOfOrigin]
    .filter(Boolean)
    .join(", ");
  const offeringsList = Array.from(new Set((serviceProfile?.servicesOffered || []).filter(Boolean)));
  const markets = serviceAnalytics?.markets || 0;
  const offerings = serviceAnalytics?.offerings || offeringsList.length;
  const openFollowUps = serviceAnalytics?.openFollowUps || 0;
  const resolvedFollowUps = serviceAnalytics?.resolvedFollowUps || 0;
  const paidCommissions = serviceAnalytics?.paidCommissions || 0;
  const pendingCommissions = serviceAnalytics?.pendingCommissions || 0;
  const totalFollowUps = openFollowUps + resolvedFollowUps;
  const totalCommissions = paidCommissions + pendingCommissions;
  const coverageTotal = Math.max(markets + offerings, 1);
  const resolutionRate = percentage(resolvedFollowUps, totalFollowUps);

  const opsPeriodData = analytics?.performance?.[opsPeriod];
  const opsServiceStats = opsPeriodData?.services[service];
  const opsLabels = opsPeriodData?.labels || [];
  const opsFollowUps = opsLabels.map((_, index) => opsServiceStats?.followUps[index] || 0);
  const opsCommissions = opsLabels.map((_, index) => opsServiceStats?.commissions[index] || 0);
  const opsTotal = [...opsFollowUps, ...opsCommissions].reduce((total, value) => total + value, 0);

  const totalLeads = caseRows.length;
  const awaitingLeads = caseRows.filter((row) => row.status === "awaiting_partner").length;
  const inProgressLeads = caseRows.filter((row) => IN_PROGRESS_STATUSES.includes(row.status)).length;
  const completedLeads = caseRows.filter((row) => row.status === "completed").length;
  const closedLeads = caseRows.filter((row) => CLOSED_STATUSES.includes(row.status)).length;
  const recentLeads = caseRows.slice(0, 6);

  const stats: Stat[] = [
    {
      label: "Markets Served",
      value: markets,
      note: location || "Coverage location not added",
      badge: markets ? "Coverage" : "Add markets",
      icon: MapPinned,
      accent: "border-l-blue-600 hover:border-blue-200 hover:border-l-blue-600",
      iconTone: "bg-blue-50 text-blue-700",
      labelTone: "text-blue-600",
      badgeTone: "bg-blue-50 text-blue-700",
      progress: percentage(markets, coverageTotal),
      progressTone: "bg-blue-600",
    },
    {
      label: "Total Leads",
      value: totalLeads,
      note: totalLeads ? `${copy.short} opportunities received` : "No leads received yet",
      badge: awaitingLeads ? `${awaitingLeads} awaiting review` : "Inbox clear",
      icon: Inbox,
      accent: "border-l-cyan-500 hover:border-cyan-200 hover:border-l-cyan-500",
      iconTone: "bg-cyan-50 text-cyan-700",
      labelTone: "text-cyan-600",
      badgeTone: "bg-cyan-50 text-cyan-700",
      progress: percentage(totalLeads - closedLeads, Math.max(totalLeads, 1)),
      progressTone: "bg-cyan-500",
    },
    {
      label: "Open Follow-ups",
      value: openFollowUps,
      note: openFollowUps ? `${copy.short} records requiring attention` : "No pending follow-ups",
      badge: openFollowUps ? "Action needed" : "Clear",
      icon: Clock3,
      accent: "border-l-amber-500 hover:border-amber-200 hover:border-l-amber-500",
      iconTone: "bg-amber-50 text-amber-700",
      labelTone: "text-amber-600",
      badgeTone: openFollowUps ? "bg-amber-50 text-amber-700" : "bg-emerald-50 text-emerald-700",
      progress: percentage(openFollowUps, totalFollowUps),
      progressTone: "bg-amber-500",
    },
    {
      label: "Resolved Follow-ups",
      value: resolvedFollowUps,
      note: `${percentage(resolvedFollowUps, totalFollowUps)}% of recorded follow-ups`,
      badge: resolvedFollowUps ? "Completed" : "No history",
      icon: CheckCircle2,
      accent: "border-l-emerald-500 hover:border-emerald-200 hover:border-l-emerald-500",
      iconTone: "bg-emerald-50 text-emerald-700",
      labelTone: "text-emerald-600",
      badgeTone: "bg-emerald-50 text-emerald-700",
      progress: percentage(resolvedFollowUps, totalFollowUps),
      progressTone: "bg-emerald-500",
    },
    {
      label: "Paid Commissions",
      value: paidCommissions,
      note: `${percentage(paidCommissions, totalCommissions)}% of commission records`,
      badge: paidCommissions ? "Paid" : "No history",
      icon: CircleDollarSign,
      accent: "border-l-violet-500 hover:border-violet-200 hover:border-l-violet-500",
      iconTone: "bg-violet-50 text-violet-700",
      labelTone: "text-violet-600",
      badgeTone: "bg-violet-50 text-violet-700",
      progress: percentage(paidCommissions, totalCommissions),
      progressTone: "bg-violet-500",
    },
    {
      label: "Pending Commissions",
      value: pendingCommissions,
      note: pendingCommissions ? "Commission records awaiting payment" : "No pending commission",
      badge: pendingCommissions ? "Pending" : "Clear",
      icon: Wallet,
      accent: "border-l-rose-500 hover:border-rose-200 hover:border-l-rose-500",
      iconTone: "bg-rose-50 text-rose-700",
      labelTone: "text-rose-600",
      badgeTone: pendingCommissions ? "bg-rose-50 text-rose-700" : "bg-emerald-50 text-emerald-700",
      progress: percentage(pendingCommissions, totalCommissions),
      progressTone: "bg-rose-500",
    },
  ];

  const leadsRoute = `/services/${service}/leads`;

  const modules = [
    { key: "leads", title: copy.lead, description: `View and manage incoming ${copy.short.toLowerCase()} opportunities.`, icon: ClipboardList, color: "#2563EB", meta: `${totalLeads} total`, route: leadsRoute },
    { key: "requests", title: copy.request, description: `Track active ${copy.short.toLowerCase()} requests and partner follow-ups.`, icon: TicketCheck, color: "#EA580C", meta: `${openFollowUps} open`, route: service === "visaPartner" ? "/services/visaPartner/applications" : `/services/${service}#requests` },
    { key: "wallet", title: `${copy.short} Commission Wallet`, description: "Review paid and pending commission records.", icon: Wallet, color: "#059669", meta: `${totalCommissions} records`, route: service === "visaPartner" ? "/services/visaPartner/commission-wallet" : `/services/${service}#wallet` },
    { key: "analytics", title: copy.analytics, description: "Review service coverage and operational performance.", icon: BarChart3, color: "#7C3AED", meta: `${markets} markets`, route: service === "visaPartner" ? "/services/visaPartner/analytics" : `/services/${service}#analytics` },
  ];

  const activityChartOptions: ApexOptions = {
    chart: { toolbar: { show: false }, zoom: { enabled: false }, fontFamily: "Poppins-SemiBold" },
    dataLabels: { enabled: false },
    stroke: { curve: "smooth", width: 3 },
    fill: { type: "gradient", gradient: { opacityFrom: 0.26, opacityTo: 0.04, stops: [0, 95, 100] } },
    grid: { borderColor: "#E2E8F0", strokeDashArray: 4 },
    legend: { position: "top", horizontalAlign: "right", fontSize: "11px", fontFamily: "Poppins-SemiBold" },
    xaxis: {
      categories: activityData.categories,
      labels: { style: { colors: "#64748B", fontFamily: "Poppins-SemiBold", fontSize: "10px" } },
      axisBorder: { show: false },
      axisTicks: { show: false },
    },
    yaxis: {
      min: 0,
      forceNiceScale: true,
      labels: {
        style: { colors: "#64748B", fontFamily: "Poppins-SemiBold", fontSize: "10px" },
        formatter: (value) => String(Math.round(Number(value))),
      },
    },
    colors: [config.accent, "#10B981", "#EF4444", "#94A3B8"],
    tooltip: { shared: true, intersect: false },
  };

  const opsChartOptions: ApexOptions = {
    chart: { toolbar: { show: false }, fontFamily: "Poppins-SemiBold" },
    plotOptions: { bar: { borderRadius: 4, columnWidth: "52%" } },
    dataLabels: { enabled: false },
    grid: { borderColor: "#E2E8F0", strokeDashArray: 4 },
    legend: { position: "top", horizontalAlign: "right", fontSize: "11px", fontFamily: "Poppins-SemiBold" },
    xaxis: {
      categories: opsLabels,
      labels: { style: { colors: "#64748B", fontFamily: "Poppins-SemiBold", fontSize: "10px" } },
      axisBorder: { show: false },
      axisTicks: { show: false },
    },
    yaxis: {
      min: 0,
      forceNiceScale: true,
      labels: {
        style: { colors: "#64748B", fontFamily: "Poppins-SemiBold", fontSize: "10px" },
        formatter: (value) => String(Math.round(Number(value))),
      },
    },
    colors: [config.accent, "#7C3AED"],
    stroke: { show: true, width: 2, colors: ["transparent"] },
    tooltip: { theme: "light", shared: true, intersect: false },
  };

  const gaugeOptions: ApexOptions = {
    chart: { type: "radialBar", fontFamily: "Poppins-SemiBold", toolbar: { show: false } },
    colors: [config.accent],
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

  const recentLeadColumns: SupportColumn<ServiceCaseSummary>[] = [
    { key: "case", header: "Case", render: (row) => <span className="font-pmedium text-[#1E3D73]">{row.caseRef}</span> },
    { key: "client", header: "Client", render: (row) => row.clientSnapshot.fullName },
    { key: "destination", header: "Destination", render: (row) => [row.requestDetails.destinationCountry, row.requestDetails.destinationState].filter(Boolean).join(" · ") || "—" },
    { key: "status", header: "Status", render: (row) => <StatusChip status={row.status} /> },
    { key: "received", header: "Received", render: (row) => new Intl.DateTimeFormat("en", { day: "2-digit", month: "short", year: "numeric" }).format(new Date(row.createdAt)) },
  ];

  return (
    <div className="flex flex-col gap-4 font-pmedium">
      <HeroBanner
        image={config.banner}
        titlePrimary={serviceLabel}
        titleAccent="Dashboard"
        description={config.description}
        tags={["Active partner", `${markets} markets`, `${offerings} services`, `${openFollowUps} open follow-ups`]}
      />

      <section className="mb-2 grid grid-cols-2 gap-3 md:grid-cols-3">
        {stats.map(({ label, value, note, badge, icon: Icon, accent, iconTone, labelTone, badgeTone, progress, progressTone }) => (
          <article key={label} className={`group min-h-[112px] rounded-xl border border-slate-200 border-l-4 bg-white px-4 py-3 shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition duration-200 hover:-translate-y-0.5 hover:shadow-[0_8px_18px_rgba(15,23,42,0.08)] ${accent}`}>
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className={`truncate text-[9px] font-pmedium uppercase tracking-[0.08em] ${labelTone}`}>{label}</p>
                <p className="mt-1.5 text-[20px] font-pmedium leading-none text-slate-900">{value}</p>
              </div>
              <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg transition-transform duration-200 group-hover:scale-105 ${iconTone}`}><Icon size={17} /></span>
            </div>
            <div className="mt-2 flex items-center justify-between gap-1.5">
              <p className="min-w-0 truncate text-[9px] font-pmedium text-slate-500">{note}</p>
              <span className={`shrink-0 rounded-full px-1.5 py-0.5 text-[7px] font-pmedium uppercase tracking-[0.05em] ${badgeTone}`}>{badge}</span>
            </div>
            <div className="mt-2 h-1 overflow-hidden rounded-full bg-slate-100"><div className={`h-full rounded-full transition-all duration-500 ${progressTone}`} style={{ width: `${Math.max(0, Math.min(progress, 100))}%` }} /></div>
          </article>
        ))}
      </section>

      <section className="mb-2">
        <h2 className="text-sm font-pmedium text-slate-900">Manage {copy.short.toLowerCase()} operations</h2>
        <p className="mt-1 text-[10px] font-pmedium text-slate-500">Open the same {serviceLabel} modules available in the sidebar.</p>
        <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {modules.map(({ key, icon: Icon, ...module }) => (
            <DashboardModuleCard key={key} {...module} icon={<Icon size={19} />} />
          ))}
        </div>
      </section>

      <Panel title={`${copy.lead} Activity`} subtitle="Switch between year, month, and week views to see when leads were received and how they were resolved.">
        <div className="p-5">
          {totalLeads ? (
            <div>
              <div className="mb-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="inline-flex w-fit rounded-lg border border-slate-200 bg-slate-50 p-1">
                  {ACTIVITY_PERIODS.map((periodOption) => (
                    <button
                      key={periodOption}
                      type="button"
                      onClick={() => setActivityPeriod(periodOption)}
                      className={`rounded-md px-3.5 py-2 text-[10px] font-pmedium transition ${activityPeriod === periodOption ? "bg-[#2563EB] text-white shadow-sm" : "text-slate-600 hover:bg-white hover:text-slate-900"}`}
                    >
                      {periodOption}
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-2 text-[10px] text-slate-500">
                  <span className="rounded-full bg-blue-50 px-2.5 py-1 font-pmedium text-blue-700">{activityData.total} leads</span>
                  <span>in selected period</span>
                </div>
              </div>
              <Chart
                type="area"
                height={340}
                options={activityChartOptions}
                series={[
                  { name: "Total Leads", data: activityData.series.total },
                  { name: "Accepted", data: activityData.series.accepted },
                  { name: "Rejected", data: activityData.series.rejected },
                  { name: "Expired", data: activityData.series.expired },
                ]}
              />
              <div className="mt-2 flex items-center justify-center gap-4">
                <button type="button" onClick={() => moveActivityPeriod(-1)} aria-label="Previous period" className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition hover:border-blue-200 hover:bg-blue-50 hover:text-blue-700">
                  <ChevronLeft size={16} />
                </button>
                <span className="min-w-[140px] text-center text-[10px] font-pmedium text-[#1E3D73]">{activityData.periodLabel}</span>
                <button type="button" onClick={() => moveActivityPeriod(1)} aria-label="Next period" className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition hover:border-blue-200 hover:bg-blue-50 hover:text-blue-700">
                  <ChevronRight size={16} />
                </button>
              </div>
            </div>
          ) : (
            <div className="flex h-[300px] flex-col items-center justify-center px-6 text-center">
              <BarChart3 size={28} className="text-slate-300" />
              <p className="mt-3 text-[11px] font-pmedium text-slate-500">{copy.lead} activity will appear here once clients send requests.</p>
            </div>
          )}
        </div>
      </Panel>

      <Panel
        title={`${copy.short} Operations Trend`}
        subtitle="Follow-ups and commission records created in each bucket of the selected window."
        actions={
          <div className="flex items-center gap-1 rounded-xl border border-slate-200 bg-white p-1" role="tablist" aria-label="Operations trend period">
            {OPS_PERIODS.map((periodOption) => (
              <button
                key={periodOption.key}
                type="button"
                role="tab"
                aria-selected={opsPeriod === periodOption.key}
                onClick={() => setOpsPeriod(periodOption.key)}
                className={`rounded-md px-3.5 py-1.5 text-[10px] font-pmedium transition ${opsPeriod === periodOption.key ? "bg-[#2563EB] text-white shadow-sm" : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"}`}
              >
                {periodOption.label}
              </button>
            ))}
          </div>
        }
      >
        <div className="p-5">
          {opsTotal ? (
            <Chart
              type="bar"
              height={310}
              options={opsChartOptions}
              series={[
                { name: "Follow-ups", data: opsFollowUps },
                { name: "Commission records", data: opsCommissions },
              ]}
            />
          ) : (
            <div className="flex h-[300px] flex-col items-center justify-center px-6 text-center">
              <BarChart3 size={28} className="text-slate-300" />
              <p className="mt-3 text-[11px] font-pmedium text-slate-500">{copy.short} operations activity will appear here once follow-ups or commission records are created in this window.</p>
            </div>
          )}
        </div>
      </Panel>

      <section className="mb-2 grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Panel title={`${copy.lead} Pipeline`} subtitle={`${totalLeads} ${copy.short.toLowerCase()} lead${totalLeads === 1 ? "" : "s"} by current stage.`}>
          <div className="p-5">
            {totalLeads ? (
              <DonutChart
                centerLabel="Leads"
                labels={["Awaiting Review", "In Progress", "Completed", "Closed"]}
                colors={["#F59E0B", "#7C3AED", "#10B981", "#94A3B8"]}
                series={[awaitingLeads, inProgressLeads, completedLeads, closedLeads]}
                tooltipValue={[`${awaitingLeads} awaiting review`, `${inProgressLeads} in progress`, `${completedLeads} completed`, `${closedLeads} closed`]}
              />
            ) : (
              <div className="flex h-[320px] flex-col items-center justify-center px-6 text-center"><ClipboardList size={28} className="text-slate-300" /><p className="mt-3 text-[11px] font-pmedium text-slate-500">{copy.lead} will appear here once clients send requests.</p></div>
            )}
          </div>
        </Panel>
        <Panel title="Follow-up Outcome" subtitle={`${percentage(resolvedFollowUps, totalFollowUps)}% resolution rate across all ${copy.short} follow-ups.`}>
          <div className="p-5">
            {totalFollowUps ? (
              <DonutChart centerLabel="Follow-ups" labels={["Resolved", "Open"]} colors={["#10B981", "#F59E0B"]} series={[resolvedFollowUps, openFollowUps]} tooltipValue={[`${resolvedFollowUps} resolved`, `${openFollowUps} open`]} />
            ) : (
              <div className="flex h-[320px] flex-col items-center justify-center px-6 text-center"><CheckCircle2 size={28} className="text-slate-300" /><p className="mt-3 text-[11px] font-pmedium text-slate-500">Follow-up outcomes will appear after the first {copy.short.toLowerCase()} follow-up is recorded.</p></div>
            )}
          </div>
        </Panel>
        <Panel title="Commission Record Status" subtitle={`${percentage(paidCommissions, totalCommissions)}% of ${copy.short} commission records are marked paid.`}>
          <div className="p-5">
            {totalCommissions ? (
              <DonutChart centerLabel="Commissions" labels={["Paid", "Pending"]} colors={[config.accent, "#F59E0B"]} series={[paidCommissions, pendingCommissions]} tooltipValue={[`${paidCommissions} paid`, `${pendingCommissions} pending`]} />
            ) : (
              <div className="flex h-[320px] flex-col items-center justify-center px-6 text-center"><CircleDollarSign size={28} className="text-slate-300" /><p className="mt-3 text-[11px] font-pmedium text-slate-500">Commission status will appear after the first {copy.short.toLowerCase()} commission record is created.</p></div>
            )}
          </div>
        </Panel>
        <Panel title="Follow-up Resolution Rate" subtitle="Resolved share of all follow-ups recorded for this service.">
          <div className="flex items-center justify-center p-5">
            {totalFollowUps ? (
              <Chart options={gaugeOptions} series={[resolutionRate]} type="radialBar" height={320} />
            ) : (
              <div className="flex h-[320px] flex-col items-center justify-center px-6 text-center"><CheckCircle2 size={28} className="text-slate-300" /><p className="mt-3 text-[11px] font-pmedium text-slate-500">Resolution rate appears once follow-ups are logged.</p></div>
            )}
          </div>
        </Panel>
      </section>

      <Panel
        title="Recent Leads"
        subtitle={`The latest ${recentLeads.length} of ${totalLeads} ${copy.short.toLowerCase()} lead${totalLeads === 1 ? "" : "s"}.`}
        actions={
          <button
            type="button"
            onClick={() => navigate(leadsRoute)}
            className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-[10px] font-pmedium uppercase tracking-wider text-[#2563EB] transition hover:bg-blue-50"
          >
            View all
          </button>
        }
      >
        <SupportDataTable
          columns={recentLeadColumns}
          rows={recentLeads}
          rowKey={(row) => row._id}
          emptyIcon={Inbox}
          emptyText={`No ${copy.short.toLowerCase()} leads yet.`}
          compact
          actions={service === "visaPartner" ? (row) => (
            <button
              type="button"
              onClick={() => navigate(
                ["payment_confirmed", "in_progress", "completed"].includes(row.status)
                  ? `/services/visaPartner/applications/${row.caseRef}`
                  : `/services/visaPartner/leads/${row.caseRef}`,
              )}
              className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-50 text-blue-600 hover:bg-blue-100"
              aria-label={`Open ${row.caseRef}`}
            >
              <Eye size={15} />
            </button>
          ) : undefined}
        />
      </Panel>
    </div>
  );
};

export default ServiceDashboardPage;
