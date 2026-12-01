import { useEffect, useMemo, useState, type ReactNode } from "react";
import type { ApexOptions } from "apexcharts";
import {
  AlertCircle,
  CheckCircle2,
  Clock3,
  FileCheck2,
  Gauge,
  Headphones,
  UserCheck,
  type LucideIcon,
} from "lucide-react";
import api from "../lib/axios";
import { CustomerSupportDashboardSkeleton } from "../components/ui/Skeleton";
import SupportDataTable, { type SupportColumn } from "../components/support/SupportDataTable";
import DashboardModuleCard from "../components/DashboardModuleCard";
import DonutChart from "../components/graphs/DonutChart";
import GroupedBarGraph from "../components/graphs/GroupedBarGraph";
import supportBannerImage from "../assets/module-banners/customer-support-banner.webp";

type Ticket = { _id: string; ticketId: string; title: string; status: string; createdAt: string; resolvedAt?: string };
const formatDate = (value: string) => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "2-digit", year: "numeric" }).format(date);
};
type Stat = {
  label: string;
  value: number | string;
  note: string;
  icon: LucideIcon;
  accent: string;
  iconTone: string;
  labelTone: string;
  badge: string;
  badgeTone: string;
  progress: number;
  progressTone: string;
};

const STATUS_COLORS: Record<string, string> = {
  Open: "#F59E0B",
  Accepted: "#7C3AED",
  "In Progress": "#2563EB",
  Resolved: "#10B981",
  Closed: "#64748B",
  Rejected: "#EF4444",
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

const CustomerSupportDashboard = () => {
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    api.get("/partners/me/support-tickets")
      .then(({ data }) => {
        if (active) setTickets(Array.isArray(data?.data) ? data.data : []);
      })
      .catch(() => {
        // The dashboard still renders with an empty register if tickets fail.
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const counts = useMemo(() => ({
    total: tickets.length,
    raised: tickets.filter((ticket) => ticket.status === "Open").length,
    accepted: tickets.filter((ticket) => ticket.status === "Accepted").length,
    progress: tickets.filter((ticket) => ticket.status === "In Progress").length,
    rejected: tickets.filter((ticket) => ticket.status === "Rejected").length,
    resolved: tickets.filter((ticket) => ["Resolved", "Closed"].includes(ticket.status)).length,
  }), [tickets]);
  const recent = useMemo(() => [...tickets].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()).slice(0, 6), [tickets]);
  const activeCount = counts.raised + counts.accepted + counts.progress;
  const percentage = (value: number) => counts.total ? Math.round((value / counts.total) * 100) : 0;
  const resolutionRate = percentage(counts.resolved);
  const stats: Stat[] = [
    {
      label: "Total Tickets", value: counts.total, note: `${activeCount} active · ${counts.resolved} completed`, icon: Headphones,
      accent: "border-l-blue-600 hover:border-blue-200 hover:border-l-blue-600", iconTone: "bg-blue-50 text-blue-700", labelTone: "text-blue-600",
      badge: `${activeCount} active`, badgeTone: "bg-blue-50 text-blue-700", progress: percentage(activeCount), progressTone: "bg-blue-600",
    },
    {
      label: "Raised", value: counts.raised, note: counts.raised ? `${percentage(counts.raised)}% await first action` : "Queue is clear", icon: AlertCircle,
      accent: "border-l-amber-500 hover:border-amber-200 hover:border-l-amber-500", iconTone: "bg-amber-50 text-amber-700", labelTone: "text-amber-600",
      badge: counts.raised ? "Waiting" : "Clear", badgeTone: counts.raised ? "bg-amber-50 text-amber-700" : "bg-emerald-50 text-emerald-700", progress: percentage(counts.raised), progressTone: "bg-amber-500",
    },
    {
      label: "Accepted", value: counts.accepted, note: `${percentage(counts.accepted)}% acknowledged`, icon: UserCheck,
      accent: "border-l-violet-500 hover:border-violet-200 hover:border-l-violet-500", iconTone: "bg-violet-50 text-violet-700", labelTone: "text-violet-600",
      badge: counts.accepted ? "Acknowledged" : "None", badgeTone: "bg-violet-50 text-violet-700", progress: percentage(counts.accepted), progressTone: "bg-violet-500",
    },
    {
      label: "In Progress", value: counts.progress, note: `${percentage(counts.progress)}% being resolved`, icon: Clock3,
      accent: "border-l-cyan-500 hover:border-cyan-200 hover:border-l-cyan-500", iconTone: "bg-cyan-50 text-cyan-700", labelTone: "text-cyan-600",
      badge: counts.progress ? "Active work" : "None", badgeTone: "bg-cyan-50 text-cyan-700", progress: percentage(counts.progress), progressTone: "bg-cyan-500",
    },
    {
      label: "Resolved / Closed", value: counts.resolved, note: `${percentage(counts.resolved)}% of all tickets`, icon: CheckCircle2,
      accent: "border-l-emerald-500 hover:border-emerald-200 hover:border-l-emerald-500", iconTone: "bg-emerald-50 text-emerald-700", labelTone: "text-emerald-600",
      badge: counts.resolved ? "Completed" : "No history", badgeTone: "bg-emerald-50 text-emerald-700", progress: percentage(counts.resolved), progressTone: "bg-emerald-500",
    },
    {
      label: "Resolution Rate", value: `${resolutionRate}%`, note: `${Math.max(counts.total - counts.resolved, 0)} tickets remaining`, icon: Gauge,
      accent: "border-l-teal-500 hover:border-teal-200 hover:border-l-teal-500", iconTone: "bg-teal-50 text-teal-700", labelTone: "text-teal-600",
      badge: resolutionRate >= 70 ? "Healthy" : counts.total ? "Building" : "No history", badgeTone: "bg-teal-50 text-teal-700", progress: resolutionRate, progressTone: "bg-teal-500",
    },
  ];
  const statusBreakdown = useMemo(() => {
    const entries = Object.keys(STATUS_COLORS).map((status) => ({ status, value: tickets.filter((ticket) => ticket.status === status).length })).filter((item) => item.value > 0);
    const total = entries.reduce((sum, item) => sum + item.value, 0);
    return { entries, total };
  }, [tickets]);
  const monthlyActivity = useMemo(() => {
    const anchor = new Date();
    return Array.from({ length: 12 }, (_, index) => {
      const date = new Date(anchor.getFullYear(), anchor.getMonth() - (11 - index), 1);
      const inMonth = (value?: string) => {
        const parsed = new Date(String(value || ""));
        return !Number.isNaN(parsed.getTime()) && parsed.getMonth() === date.getMonth() && parsed.getFullYear() === date.getFullYear();
      };
      return {
        label: date.toLocaleDateString("en-US", { month: "short" }),
        raised: tickets.filter((ticket) => inMonth(ticket.createdAt)).length,
        resolved: tickets.filter((ticket) => ["Resolved", "Closed"].includes(ticket.status) && inMonth(ticket.resolvedAt || ticket.createdAt)).length,
      };
    });
  }, [tickets]);
  const trendOptions: ApexOptions = {
    chart: { toolbar: { show: false }, fontFamily: "Poppins-Regular" },
    plotOptions: { bar: { borderRadius: 4, columnWidth: "55%" } },
    dataLabels: { enabled: false },
    grid: { borderColor: "#EEF2F7" },
    xaxis: { categories: monthlyActivity.map((item) => item.label) },
    colors: ["#2563EB", "#10B981"],
    stroke: { show: true, width: 2, colors: ["transparent"] },
    tooltip: { theme: "light" },
  };
  const columns: SupportColumn<Ticket>[] = [
    { key: "ticket", header: "Ticket ID", render: (row) => row.ticketId },
    { key: "issue", header: "Issue", render: (row) => <span className="block max-w-[280px] truncate text-slate-900">{row.title}</span> },
    { key: "raised", header: "Raised On", render: (row) => formatDate(row.createdAt) },
    { key: "status", header: "Status", render: (row) => <span className="rounded-full border border-blue-200 bg-blue-50 px-2.5 py-1 text-[9px] uppercase tracking-wider text-blue-700">{row.status === "Open" ? "Raised" : row.status}</span> },
  ];
  if (loading) return <CustomerSupportDashboardSkeleton />;

  return <div className="flex flex-col gap-4">
          <div className="relative mb-6 overflow-hidden rounded-xl border border-blue-100 bg-white shadow-[0_12px_30px_rgba(37,99,235,0.1)]">
            <div className="relative h-44 w-full sm:h-[12rem]">
              <img src={supportBannerImage} alt="" aria-hidden="true" className="absolute inset-0 h-full w-full object-cover object-center" style={{ WebkitMaskImage: "linear-gradient(to right, transparent 0%, transparent 32%, black 62%, black 100%)", maskImage: "linear-gradient(to right, transparent 0%, transparent 32%, black 62%, black 100%)" }} />
              <div aria-hidden="true" className="absolute inset-0 overflow-hidden bg-gradient-to-br from-[#2563EB]/45 via-[#3b82f6]/25 to-[#60a5fa]/15"><div className="absolute -right-10 -top-10 h-44 w-44 rounded-full bg-white/15 blur-3xl" /></div>
              <div aria-hidden="true" className="absolute inset-y-0 left-0 w-full bg-white/90 sm:w-[66%]" style={{ WebkitMaskImage: "linear-gradient(to right, black 0%, black 76%, transparent 100%)", maskImage: "linear-gradient(to right, black 0%, black 76%, transparent 100%)" }} />
              <div className="absolute inset-y-0 left-0 flex w-full flex-col justify-center gap-2.5 px-6 py-6 sm:w-[70%]">
                <h1 className="flex flex-wrap items-baseline gap-x-2 gap-y-1 text-[22px] font-pbold uppercase leading-[0.95] tracking-tight sm:text-[28px]"><span className="text-primary">Customer Support</span><span className="text-accent">Dashboard</span></h1>
                <p className="max-w-sm text-[11px] font-pmedium leading-5 text-slate-500">Live visibility into raised issues, active resolution work, rejections, and completed partner support.</p>
                <div className="mt-1 flex flex-wrap gap-1.5">{["Raised", "Accepted", "In Progress", "Resolved"].map((tag) => <span key={tag} className="rounded-full border border-blue-100 bg-blue-50 px-2.5 py-1 text-[9px] font-pmedium uppercase tracking-[0.06em] text-blue-600">{tag}</span>)}</div>
              </div>
            </div>
          </div>

          <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-3">
            {stats.map(({ label, value, note, icon: Icon, accent, iconTone, labelTone, badge, badgeTone, progress, progressTone }) => (
              <div key={label} className={`group min-h-[112px] rounded-xl border border-slate-200 border-l-4 bg-white px-4 py-3 shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition duration-200 hover:-translate-y-0.5 hover:shadow-[0_8px_18px_rgba(15,23,42,0.08)] ${accent}`}>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0"><p className={`truncate text-[9px] font-pmedium uppercase tracking-[0.08em] ${labelTone}`}>{label}</p><p className="mt-1.5 text-[20px] font-pmedium leading-none text-slate-900">{value}</p></div>
                  <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg transition-transform duration-200 group-hover:scale-105 ${iconTone}`}><Icon size={17} /></div>
                </div>
                <div className="mt-2 flex items-center justify-between gap-1.5"><p className="min-w-0 truncate text-[9px] font-pmedium text-slate-500">{note}</p><span className={`shrink-0 rounded-full px-1.5 py-0.5 text-[7px] font-pmedium uppercase tracking-[0.05em] ${badgeTone}`}>{badge}</span></div>
                <div className="mt-2 h-1 overflow-hidden rounded-full bg-slate-100"><div className={`h-full rounded-full transition-all duration-500 ${progressTone}`} style={{ width: `${Math.max(0, Math.min(progress, 100))}%` }} /></div>
              </div>
            ))}
          </div>

          <section className="mb-6">
            <h2 className="text-sm font-pmedium text-slate-900">Manage customer support</h2>
            <p className="mt-1 text-[10px] font-pmedium text-slate-500">Open the live issue register or review completed support history.</p>
            <div className="mt-3 grid grid-cols-2 gap-4">
              <DashboardModuleCard icon={<Headphones size={19} />} title="Issues Raised" route="/customer-support/raised" description="Raise, edit, and track active support issues" color="#2563EB" meta={`${counts.raised + counts.accepted + counts.progress} active tickets`} />
              <DashboardModuleCard icon={<FileCheck2 size={19} />} title="Resolved Issues" route="/customer-support/resolved" description="Review resolved and closed ticket history" color="#7C3AED" meta={`${counts.resolved} completed tickets`} />
            </div>
          </section>

          <div className="mb-4 grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
            <Panel title="Monthly Ticket Activity" subtitle="Raised versus resolved tickets over the last 12 calendar months.">
              <div className="p-5"><GroupedBarGraph options={trendOptions} series={[{ name: "Raised", data: monthlyActivity.map((item) => item.raised) }, { name: "Resolved", data: monthlyActivity.map((item) => item.resolved) }]} /></div>
            </Panel>

            <Panel title="Ticket Status Breakdown" subtitle="Every partner support ticket grouped by its current status.">
              <div className="p-5">{statusBreakdown.entries.length ? <DonutChart centerLabel="Tickets" labels={statusBreakdown.entries.map((item) => item.status === "Open" ? "Raised" : item.status)} series={statusBreakdown.entries.map((item) => item.value)} colors={statusBreakdown.entries.map((item) => STATUS_COLORS[item.status])} tooltipValue={statusBreakdown.entries.map((item) => `${item.value} tickets`)} /> : <p className="flex h-[320px] items-center justify-center text-center text-[11px] font-pmedium text-slate-500">No ticket-status data is available yet.</p>}</div>
            </Panel>
          </div>

          <Panel title="Recent Support Tickets" subtitle="The latest issues raised from this partner account.">
            <SupportDataTable columns={columns} rows={recent} rowKey={(row) => row._id} emptyIcon={Headphones} emptyText="No support tickets yet." compact />
          </Panel>
  </div>;
};

export default CustomerSupportDashboard;
