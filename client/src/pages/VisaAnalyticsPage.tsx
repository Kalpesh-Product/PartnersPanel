import { useEffect, useMemo, useState } from "react";
import Chart from "react-apexcharts";
import type { ApexOptions } from "apexcharts";
import { BarChart3, CheckCircle2, CircleDollarSign, CreditCard, Plane, TrendingUp } from "lucide-react";
import { toast } from "sonner";
import MetricCardGrid, { type MetricCard } from "../components/support/MetricCardGrid";
import ModuleHeader from "../components/support/ModuleHeader";
import api from "../lib/axios";
import { getErrorMessage } from "../lib/getErrorMessage";
import type { TimelineEvent, VisaCase } from "../types/visaCase";

type CommissionRecord = {
  _id: string;
  leadRefCode: string;
  amount: number;
  currency: string;
  status: "pending" | "paid";
  createdAt: string;
  paidAt?: string | null;
};

type Period = 6 | 12;

const Panel = ({ title, subtitle, children }: { title: string; subtitle: string; children: React.ReactNode }) => (
  <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
    <div className="border-b border-slate-100 px-5 py-4"><h2 className="text-[12px] text-[#1E3D73]">{title}</h2><p className="mt-1 text-[9px] leading-4 text-slate-500">{subtitle}</p></div>
    {children}
  </section>
);

const paymentEvent = (timeline?: TimelineEvent[]) => timeline?.find((event) => event.event === "payment_confirmed");
const percentage = (value: number, total: number) => total ? Math.round((value / total) * 100) : 0;

const VisaAnalyticsPage = () => {
  const [cases, setCases] = useState<VisaCase[]>([]);
  const [commissions, setCommissions] = useState<CommissionRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [period, setPeriod] = useState<Period>(6);

  useEffect(() => {
    let active = true;
    Promise.all([
      api.get("/partners/me/cases", { params: { service: "visaPartner" } }),
      api.get("/partners/me/commissions", { params: { service: "visaPartner" } }),
    ])
      .then(([caseResponse, commissionResponse]) => {
        if (!active) return;
        setCases(Array.isArray(caseResponse.data?.data) ? caseResponse.data.data : []);
        setCommissions(Array.isArray(commissionResponse.data?.data) ? commissionResponse.data.data : []);
      })
      .catch((error) => {
        if (active) toast.error(getErrorMessage(error, "Could not load Visa analytics."));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, []);

  const buckets = useMemo(() => Array.from({ length: period }, (_, index) => {
    const date = new Date();
    date.setDate(1);
    date.setHours(0, 0, 0, 0);
    date.setMonth(date.getMonth() - (period - 1 - index));
    return {
      key: `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`,
      label: date.toLocaleDateString("en", { month: "short", year: period === 12 ? "2-digit" : undefined }),
    };
  }), [period]);

  const bucketPosition = useMemo(() => new Map(buckets.map((bucket, index) => [bucket.key, index])), [buckets]);
  const keyOf = (value: string | Date) => {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? "" : `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
  };

  const trend = useMemo(() => {
    const leads = buckets.map(() => 0);
    const payments = buckets.map(() => 0);
    const completed = buckets.map(() => 0);
    cases.forEach((record) => {
      const leadPosition = bucketPosition.get(keyOf(record.createdAt));
      if (leadPosition !== undefined) leads[leadPosition] += 1;
      const paid = paymentEvent(record.timeline);
      const paymentPosition = paid ? bucketPosition.get(keyOf(paid.createdAt)) : undefined;
      if (paymentPosition !== undefined) payments[paymentPosition] += 1;
      if (record.status === "completed") {
        const completedPosition = bucketPosition.get(keyOf(record.updatedAt || record.createdAt));
        if (completedPosition !== undefined) completed[completedPosition] += 1;
      }
    });
    return { leads, payments, completed };
  }, [bucketPosition, buckets, cases]);

  const currencies = useMemo(() => Array.from(new Set(commissions.map((record) => record.currency))).sort(), [commissions]);
  const earningsSeries = useMemo(() => currencies.map((currency) => ({
    name: `${currency} earnings`,
    data: buckets.map((bucket) => commissions
      .filter((record) => record.currency === currency && keyOf(record.createdAt) === bucket.key)
      .reduce((total, record) => total + record.amount, 0)),
  })), [buckets, commissions, currencies]);

  const totalLeads = cases.length;
  const paidCases = cases.filter((record) => ["payment_confirmed", "in_progress", "completed"].includes(record.status)).length;
  const activeApplications = cases.filter((record) => ["payment_confirmed", "in_progress"].includes(record.status)).length;
  const completedCases = cases.filter((record) => record.status === "completed").length;
  const closedCases = cases.filter((record) => ["partner_declined", "partner_response_expired", "quote_declined", "cancelled"].includes(record.status)).length;
  const quoteCases = cases.filter((record) => ["accepted_awaiting_quote", "quote_received", "negotiating", "quote_accepted", "payment_pending"].includes(record.status)).length;
  const awaitingCases = cases.filter((record) => record.status === "awaiting_partner").length;
  const conversionRate = percentage(paidCases, totalLeads);
  const completionRate = percentage(completedCases, paidCases);

  const earningsValue = (() => {
    const totals = new Map<string, number>();
    commissions.forEach((record) => totals.set(record.currency, (totals.get(record.currency) || 0) + record.amount));
    if (!totals.size) return "—";
    if (totals.size > 1) return `${totals.size} currencies`;
    const [currency, amount] = Array.from(totals.entries())[0];
    return new Intl.NumberFormat("en", { style: "currency", currency, maximumFractionDigits: 0 }).format(amount);
  })();

  const cards: MetricCard[] = [
    { label: "Total Leads", value: totalLeads, note: `${awaitingCases} awaiting review`, icon: TrendingUp, tone: "bg-blue-50 text-blue-600", accent: "border-l-4 border-l-blue-500", labelTone: "text-blue-600" },
    { label: "Paid Conversion", value: `${conversionRate}%`, note: `${paidCases} payments from ${totalLeads} leads`, icon: CreditCard, tone: "bg-violet-50 text-violet-600", accent: "border-l-4 border-l-violet-500", labelTone: "text-violet-600" },
    { label: "Active Applications", value: activeApplications, note: "Paid cases currently in service", icon: Plane, tone: "bg-amber-50 text-amber-600", accent: "border-l-4 border-l-amber-500", labelTone: "text-amber-600" },
    { label: "Partner Earnings", value: earningsValue, note: `${completionRate}% paid-case completion`, icon: CircleDollarSign, tone: "bg-emerald-50 text-emerald-600", accent: "border-l-4 border-l-emerald-500", labelTone: "text-emerald-600" },
  ];

  const commonChart: ApexOptions = {
    chart: { toolbar: { show: false }, fontFamily: "Poppins-SemiBold" },
    dataLabels: { enabled: false },
    grid: { borderColor: "#E2E8F0", strokeDashArray: 4 },
    xaxis: { categories: buckets.map((bucket) => bucket.label), labels: { style: { colors: "#64748B", fontSize: "10px", fontFamily: "Poppins-SemiBold" } }, axisBorder: { show: false }, axisTicks: { show: false } },
    yaxis: { min: 0, forceNiceScale: true, labels: { style: { colors: "#64748B", fontSize: "10px", fontFamily: "Poppins-SemiBold" }, formatter: (value) => String(Math.round(Number(value))) } },
    legend: { position: "top", horizontalAlign: "right", fontSize: "10px", fontFamily: "Poppins-SemiBold" },
    tooltip: { shared: true, intersect: false },
  };

  const trendOptions: ApexOptions = { ...commonChart, colors: ["#2563EB", "#7C3AED", "#10B981"], stroke: { curve: "smooth", width: 3 }, fill: { type: "gradient", gradient: { opacityFrom: 0.25, opacityTo: 0.04 } } };
  const earningsOptions: ApexOptions = { ...commonChart, colors: ["#10B981", "#2563EB", "#7C3AED", "#F59E0B"], plotOptions: { bar: { borderRadius: 4, columnWidth: "48%" } } };
  const pipelineOptions: ApexOptions = {
    chart: { type: "donut", fontFamily: "Poppins-SemiBold" },
    labels: ["Awaiting Review", "Quote & Approval", "Applications", "Completed", "Closed"],
    colors: ["#F59E0B", "#2563EB", "#7C3AED", "#10B981", "#94A3B8"],
    legend: { position: "bottom", fontSize: "10px", fontFamily: "Poppins-SemiBold" },
    dataLabels: { enabled: false },
    stroke: { colors: ["#FFFFFF"], width: 3 },
    plotOptions: { pie: { donut: { size: "68%", labels: { show: true, total: { show: true, label: "Leads", formatter: () => String(totalLeads) } } } } },
  };

  const destinations = useMemo(() => {
    const counts = new Map<string, number>();
    cases.forEach((record) => {
      const destination = record.requestDetails.destinationCountry || "Not specified";
      counts.set(destination, (counts.get(destination) || 0) + 1);
    });
    return Array.from(counts.entries()).sort((left, right) => right[1] - left[1]).slice(0, 6);
  }, [cases]);
  const destinationOptions: ApexOptions = {
    chart: { type: "bar", toolbar: { show: false }, fontFamily: "Poppins-SemiBold" },
    plotOptions: { bar: { horizontal: true, borderRadius: 4, barHeight: "52%" } },
    dataLabels: { enabled: false }, colors: ["#2563EB"],
    grid: { borderColor: "#E2E8F0", strokeDashArray: 4 },
    xaxis: { categories: destinations.map(([destination]) => destination), labels: { style: { colors: "#64748B", fontSize: "10px" } } },
    yaxis: { labels: { style: { colors: "#475569", fontSize: "10px" } } },
  };

  return (
    <div className="flex flex-col gap-4 font-pmedium">
      <ModuleHeader icon={BarChart3} title="Visa Analytics" subtitle="Live conversion, application and earnings performance from the same Visa Support cases." actions={<div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-1">{([6, 12] as Period[]).map((value) => <button key={value} type="button" onClick={() => setPeriod(value)} className={`rounded-md px-3 py-1.5 text-[9px] transition ${period === value ? "bg-blue-600 text-white" : "text-slate-600 hover:bg-white"}`}>{value} months</button>)}</div>} />
      <MetricCardGrid cards={cards} />
      {loading ? <div className="flex min-h-[420px] items-center justify-center rounded-xl border border-slate-200 bg-white text-[11px] text-slate-500">Loading Visa analytics...</div> : (
        <>
          <Panel title="Visa Support Performance" subtitle="Leads received, payments confirmed and cases completed in the selected period."><div className="p-5">{totalLeads ? <Chart type="area" height={330} options={trendOptions} series={[{ name: "Leads", data: trend.leads }, { name: "Payments", data: trend.payments }, { name: "Completed", data: trend.completed }]} /> : <div className="flex h-[300px] flex-col items-center justify-center text-center"><BarChart3 size={28} className="text-slate-300" /><p className="mt-3 text-[10px] text-slate-500">Performance appears after the first Visa Support lead.</p></div>}</div></Panel>
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            <Panel title="Lead Pipeline" subtitle="Current position of every Visa Support lead."><div className="p-5">{totalLeads ? <Chart type="donut" height={330} options={pipelineOptions} series={[awaitingCases, quoteCases, activeApplications, completedCases, closedCases]} /> : <div className="flex h-[300px] items-center justify-center text-[10px] text-slate-500">No pipeline data yet.</div>}</div></Panel>
            <Panel title="Partner Earnings Trend" subtitle="Accrued earnings created from confirmed Visa Support payments, separated by currency."><div className="p-5">{earningsSeries.length ? <Chart type="bar" height={330} options={earningsOptions} series={earningsSeries} /> : <div className="flex h-[300px] flex-col items-center justify-center text-center"><CircleDollarSign size={28} className="text-slate-300" /><p className="mt-3 text-[10px] text-slate-500">Earnings appear after a client payment is confirmed.</p></div>}</div></Panel>
            <Panel title="Top Destinations" subtitle="Most requested destination countries across assigned Visa Support leads."><div className="p-5">{destinations.length ? <Chart type="bar" height={320} options={destinationOptions} series={[{ name: "Leads", data: destinations.map(([, count]) => count) }]} /> : <div className="flex h-[290px] items-center justify-center text-[10px] text-slate-500">Destination insights will appear with lead data.</div>}</div></Panel>
            <Panel title="Conversion Summary" subtitle="Operational outcomes calculated from the canonical Visa Support workflow."><div className="grid grid-cols-2 gap-px bg-slate-100"><div className="bg-white p-5"><CheckCircle2 size={18} className="text-emerald-600" /><p className="mt-3 text-2xl text-slate-900">{conversionRate}%</p><p className="mt-1 text-[9px] text-slate-500">Lead-to-payment conversion</p></div><div className="bg-white p-5"><Plane size={18} className="text-violet-600" /><p className="mt-3 text-2xl text-slate-900">{completionRate}%</p><p className="mt-1 text-[9px] text-slate-500">Paid-case completion</p></div><div className="bg-white p-5"><CreditCard size={18} className="text-blue-600" /><p className="mt-3 text-2xl text-slate-900">{paidCases}</p><p className="mt-1 text-[9px] text-slate-500">Confirmed payments</p></div><div className="bg-white p-5"><CircleDollarSign size={18} className="text-amber-600" /><p className="mt-3 text-2xl text-slate-900">{commissions.filter((record) => record.status === "pending").length}</p><p className="mt-1 text-[9px] text-slate-500">Pending settlements</p></div></div></Panel>
          </div>
        </>
      )}
    </div>
  );
};

export default VisaAnalyticsPage;
