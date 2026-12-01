import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Navigate, useParams } from "react-router-dom";
import type { ApexOptions } from "apexcharts";
import {
  BarChart3,
  CheckCircle2,
  CircleDollarSign,
  ClipboardList,
  Clock3,
  Globe2,
  Layers3,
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
import GroupedBarGraph from "../components/graphs/GroupedBarGraph";
import type { PartnerDashboardAnalytics } from "../components/dashboard/PartnerAnalyticsCharts";
import { PARTNER_SERVICES, SERVICE_LABELS, type PartnerService } from "../lib/partnerServices";
import { serviceDashboardCopy } from "../lib/partnerDashboard";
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

type ServiceOfferingRow = {
  id: string;
  service: string;
  company: string;
};

type ServiceDashboardConfig = {
  banner: string;
  bannerAlt: string;
  description: string;
  offeringLabel: string;
  offeringPlural: string;
  accent: string;
};

const SERVICE_CONFIG: Record<PartnerService, ServiceDashboardConfig> = {
  visaPartner: {
    banner: visaBannerImage,
    bannerAlt: "International visa support desk at an airport",
    description: "Monitor visa services, applications, follow-ups, commission records, and market coverage.",
    offeringLabel: "Visa Service",
    offeringPlural: "visa services",
    accent: "#2563EB",
  },
  companySetupPartner: {
    banner: companySetupBannerImage,
    bannerAlt: "Company incorporation documents in a modern corporate office",
    description: "Monitor company setup services, client requests, follow-ups, commissions, and market coverage.",
    offeringLabel: "Setup Service",
    offeringPlural: "company setup services",
    accent: "#0891B2",
  },
  activationSupportPartner: {
    banner: activationBannerImage,
    bannerAlt: "Business activation and onboarding kit in a modern workspace",
    description: "Monitor activation services, onboarding requests, follow-ups, commissions, and market coverage.",
    offeringLabel: "Activation Support",
    offeringPlural: "activation services",
    accent: "#EA580C",
  },
  consultationSupportPartner: {
    banner: consultationBannerImage,
    bannerAlt: "International business consultation in a modern meeting room",
    description: "Monitor consultation services, advisory requests, follow-ups, commissions, and market coverage.",
    offeringLabel: "Consultation Service",
    offeringPlural: "consultation services",
    accent: "#7C3AED",
  },
  workationPartner: {
    banner: workationBannerImage,
    bannerAlt: "Remote work desk overlooking a coastal workation destination",
    description: "Monitor workation offerings, booking requests, follow-ups, commissions, and destination coverage.",
    offeringLabel: "Workation Offering",
    offeringPlural: "workation offerings",
    accent: "#059669",
  },
};

const Panel = ({ title, subtitle, children }: { title: string; subtitle: string; children: ReactNode }) => (
  <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
    <div className="border-b border-slate-100 px-5 py-4">
      <h2 className="text-[11px] font-pmedium uppercase tracking-[0.08em] text-[#1E3D73]">{title}</h2>
      <p className="mt-1 text-[11px] font-pmedium text-slate-500">{subtitle}</p>
    </div>
    {children}
  </section>
);

const percentage = (value: number, total: number) => total > 0 ? Math.round((value / total) * 100) : 0;

const isPartnerService = (value?: string): value is PartnerService =>
  PARTNER_SERVICES.includes(value as PartnerService);

const ServiceDashboardPage = () => {
  const { service: serviceParam } = useParams();
  const { profile, services } = useAppShell();
  const [analytics, setAnalytics] = useState<PartnerDashboardAnalytics | null>(null);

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
  const serviceAnalytics = useMemo(
    () => analytics?.services.find((item) => item.service === service),
    [analytics, service],
  );

  if (!service || !services.includes(service)) return <Navigate to="/dashboard" replace />;

  const config = SERVICE_CONFIG[service];
  const copy = serviceDashboardCopy[service];
  const serviceLabel = SERVICE_LABELS[service];
  const serviceProfile = profile.services.find((item) => item.service === service);
  const location = [serviceProfile?.city, serviceProfile?.state, serviceProfile?.countryOfOrigin]
    .filter(Boolean)
    .join(", ");
  const companyName = serviceProfile?.companyName || serviceLabel;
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
  const monthlyPerformance = analytics?.performance?.monthly;
  const monthlyServicePerformance = monthlyPerformance?.services[service];
  const monthlyLabels = monthlyPerformance?.labels || [];
  const monthlyFollowUps = monthlyLabels.map((_, index) => monthlyServicePerformance?.followUps[index] || 0);
  const monthlyCommissions = monthlyLabels.map((_, index) => monthlyServicePerformance?.commissions[index] || 0);
  const monthlyRecordTotal = [...monthlyFollowUps, ...monthlyCommissions].reduce((total, value) => total + value, 0);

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
      label: "Services Offered",
      value: offerings,
      note: offerings ? `${offerings} ${config.offeringPlural} configured` : `No ${config.offeringPlural} configured`,
      badge: offerings ? "Configured" : "Setup",
      icon: Layers3,
      accent: "border-l-cyan-500 hover:border-cyan-200 hover:border-l-cyan-500",
      iconTone: "bg-cyan-50 text-cyan-700",
      labelTone: "text-cyan-600",
      badgeTone: "bg-cyan-50 text-cyan-700",
      progress: percentage(offerings, coverageTotal),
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

  const modules = [
    { key: "leads", title: copy.lead, description: `View and manage incoming ${copy.short.toLowerCase()} opportunities.`, icon: ClipboardList, color: "#2563EB", meta: "Lead workspace" },
    { key: "requests", title: copy.request, description: `Track active ${copy.short.toLowerCase()} requests and partner follow-ups.`, icon: TicketCheck, color: "#EA580C", meta: `${openFollowUps} open` },
    { key: "wallet", title: `${copy.short} Commission Wallet`, description: "Review paid and pending commission records.", icon: Wallet, color: "#059669", meta: `${totalCommissions} records` },
    { key: "analytics", title: copy.analytics, description: "Review service coverage and operational performance.", icon: BarChart3, color: "#7C3AED", meta: `${markets} markets` },
  ];

  const monthlyActivityOptions: ApexOptions = {
    chart: { toolbar: { show: false }, fontFamily: "Poppins-SemiBold" },
    plotOptions: { bar: { borderRadius: 4, columnWidth: "52%" } },
    dataLabels: { enabled: false },
    grid: { borderColor: "#E2E8F0", strokeDashArray: 4 },
    legend: { position: "top", horizontalAlign: "right", fontSize: "11px", fontFamily: "Poppins-SemiBold" },
    xaxis: {
      categories: monthlyLabels,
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

  const offeringRows: ServiceOfferingRow[] = offeringsList.map((offering, index) => ({
    id: `${index}-${offering}`,
    service: offering,
    company: companyName,
  }));
  const offeringColumns: SupportColumn<ServiceOfferingRow>[] = [
    { key: "service", header: config.offeringLabel, render: (row) => <span className="font-pmedium text-slate-900">{row.service}</span> },
    { key: "company", header: "Partner Company", render: (row) => row.company },
    { key: "status", header: "Status", render: () => <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[9px] uppercase tracking-wider text-emerald-700">Active</span> },
  ];

  return (
    <div className="flex flex-col gap-4 font-pmedium">
      <header className="relative mb-2 overflow-hidden rounded-xl border border-blue-100 bg-white shadow-[0_12px_30px_rgba(37,99,235,0.1)]">
        <div className="relative h-44 sm:h-[12rem]">
          <img src={config.banner} alt={config.bannerAlt} className="absolute inset-0 h-full w-full object-cover object-center" />
          <div aria-hidden="true" className="absolute inset-0 bg-gradient-to-r from-white via-white/95 to-white/5" />
          <div className="absolute inset-y-0 left-0 flex w-full flex-col justify-center gap-2.5 px-6 py-6 sm:w-[72%]">
            <h1 className="flex flex-wrap items-baseline gap-x-2 gap-y-1 text-[20px] font-pmedium uppercase leading-[1.05] tracking-tight sm:text-[27px]">
              <span className="text-primary">{serviceLabel}</span>
              <span className="text-accent">Dashboard</span>
            </h1>
            <p className="max-w-lg text-[11px] font-pmedium leading-5 text-slate-500">{config.description}</p>
            <p className="truncate text-[10px] font-pmedium text-slate-700">{companyName}{location ? ` · ${location}` : ""}</p>
            <div className="mt-1 flex flex-wrap gap-1.5">
              {["Active partner", `${markets} markets`, `${offerings} services`, `${openFollowUps} open follow-ups`].map((tag) => (
                <span key={tag} className="rounded-full border border-blue-100 bg-blue-50 px-2.5 py-1 text-[9px] font-pmedium uppercase tracking-[0.06em] text-blue-600">{tag}</span>
              ))}
            </div>
          </div>
        </div>
      </header>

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
            <DashboardModuleCard key={key} {...module} icon={<Icon size={19} />} route={`/services/${service}#${key}`} />
          ))}
        </div>
      </section>

      <Panel title={`Monthly ${copy.short} Activity`} subtitle="Follow-ups and commission records created during the last six months.">
        <div className="p-5">
          {monthlyRecordTotal ? (
            <GroupedBarGraph
              options={monthlyActivityOptions}
              series={[
                { name: "Follow-ups", data: monthlyFollowUps },
                { name: "Commission records", data: monthlyCommissions },
              ]}
            />
          ) : (
            <div className="flex h-[300px] flex-col items-center justify-center px-6 text-center">
              <BarChart3 size={28} className="text-slate-300" />
              <p className="mt-3 text-[11px] font-pmedium text-slate-500">Monthly {copy.short.toLowerCase()} activity will appear after follow-ups or commission records are created.</p>
            </div>
          )}
        </div>
      </Panel>

      <section className="mb-2 grid grid-cols-1 gap-4 lg:grid-cols-2">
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
      </section>

      <Panel title={`Configured ${copy.short} Services`} subtitle={`${config.offeringPlural} saved against this partner account.`}>
        <SupportDataTable columns={offeringColumns} rows={offeringRows} rowKey={(row) => row.id} emptyIcon={Globe2} emptyText={`No ${config.offeringPlural} have been configured yet.`} compact />
      </Panel>
    </div>
  );
};

export default ServiceDashboardPage;
