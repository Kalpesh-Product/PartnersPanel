import { useEffect, useMemo, useState } from "react";
import { CheckCircle2, Clock3, CreditCard, Eye, Receipt, Wallet, X } from "lucide-react";
import { toast } from "sonner";
import api from "../lib/axios";
import { getErrorMessage } from "../lib/getErrorMessage";
import ModuleHeader from "../components/support/ModuleHeader";
import MetricCardGrid, { type MetricCard } from "../components/support/MetricCardGrid";
import SupportDataTable, { type SupportColumn } from "../components/support/SupportDataTable";
import { PlanUsageCard } from "../components/dashboard/DashboardShared";
import UpgradePlanModal from "../components/dashboard/UpgradePlanModal";
import { PARTNER_PLAN_LABELS, type PartnerPlanKey } from "../lib/partnerPlans";

type PlanBilling = {
  plan: PartnerPlanKey;
  billingCycle?: "monthly" | "annual";
  planRequest?: { plan: string; billingCycle: string; status: string } | null;
  currency: string;
  leadAllowance: number;
  leadsUsed: number;
};

type PlanPayment = {
  _id: string;
  plan: "starter" | "growth";
  billingCycle: "monthly" | "annual";
  amount: number;
  currency: string;
  status: "pending" | "paid" | "failed" | "cancelled";
  hostedInvoiceUrl?: string;
  invoicePdfUrl?: string;
  periodStart?: string | null;
  periodEnd?: string | null;
  paidAt?: string | null;
  createdAt: string;
};

const statusTone: Record<PlanPayment["status"], string> = {
  paid: "border-emerald-200 bg-emerald-50 text-emerald-700",
  pending: "border-amber-200 bg-amber-50 text-amber-700",
  failed: "border-rose-200 bg-rose-50 text-rose-700",
  cancelled: "border-slate-200 bg-slate-50 text-slate-500",
};

const formatDate = (value?: string | null) => {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("en", { day: "2-digit", month: "short", year: "numeric" }).format(date);
};

const StatusChip = ({ status }: { status: PlanPayment["status"] }) => (
  <span className={`inline-flex rounded-full border px-2.5 py-1 text-[9px] uppercase tracking-[0.06em] ${statusTone[status]}`}>{status}</span>
);

const PlanBillingPage = () => {
  const [billing, setBilling] = useState<PlanBilling | null>(null);
  const [payments, setPayments] = useState<PlanPayment[]>([]);
  const [loading, setLoading] = useState(true);
  const [upgradeOpen, setUpgradeOpen] = useState(false);
  const [submittingPlan, setSubmittingPlan] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("all");
  const [selected, setSelected] = useState<PlanPayment | null>(null);
  const [daysLeft, setDaysLeft] = useState<number | null>(null);

  useEffect(() => {
    let active = true;
    Promise.all([api.get("/partners/me/plan-billing"), api.get("/partners/me/plan-payments")])
      .then(([billingRes, paymentsRes]) => {
        if (!active) return;
        setBilling(billingRes.data?.data || null);
        const paymentsList: PlanPayment[] = Array.isArray(paymentsRes.data?.data) ? paymentsRes.data.data : [];
        setPayments(paymentsList);
        const latestPaidPeriodEnd = paymentsList.find((payment) => payment.status === "paid")?.periodEnd;
        // Date.now() is impure, so it's read here (inside the effect) rather
        // than in the render body — see react-hooks/purity.
        setDaysLeft(latestPaidPeriodEnd ? Math.ceil((new Date(latestPaidPeriodEnd).getTime() - Date.now()) / 86_400_000) : null);
      })
      .catch((error) => {
        if (active) toast.error(getErrorMessage(error, "Could not load your plan and billing details."));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, []);

  const filteredPayments = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return payments.filter((payment) => {
      if (status !== "all" && payment.status !== status) return false;
      if (!needle) return true;
      return [payment.plan, payment.billingCycle, payment.status, String(payment.amount)]
        .some((value) => String(value).toLowerCase().includes(needle));
    });
  }, [payments, search, status]);

  const paidPayments = payments.filter((payment) => payment.status === "paid");
  const totalSpent = paidPayments.reduce((sum, payment) => sum + payment.amount, 0);
  const latestPaid = paidPayments[0];
  const periodLabel = latestPaid?.periodStart && latestPaid?.periodEnd
    ? `${formatDate(latestPaid.periodStart)} – ${formatDate(latestPaid.periodEnd)}`
    : null;

  const handlePlanRequest = async (plan: string, billingCycle: "monthly" | "annual") => {
    setSubmittingPlan(plan);
    try {
      const { data } = await api.post("/partners/me/plan-checkout", { plan, billingCycle });
      if (data?.checkoutUrl) {
        window.location.assign(data.checkoutUrl);
        return;
      }
      setBilling((current) => (current ? { ...current, planRequest: data?.data ?? { plan, billingCycle, status: "pending" } } : current));
      setUpgradeOpen(false);
      toast.success(data?.message || `Upgrade request for the ${plan} plan sent to the WONO team.`);
    } catch (error) {
      toast.error(getErrorMessage(error, "Could not send the upgrade request. Please try again."));
    } finally {
      setSubmittingPlan(null);
    }
  };

  if (loading) {
    return <div className="flex min-h-[420px] items-center justify-center text-[11px] text-slate-500">Loading your plan and billing details...</div>;
  }
  if (!billing) {
    return <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-700">Could not load your plan and billing details.</div>;
  }

  const planLabel = PARTNER_PLAN_LABELS[billing.plan];
  const pendingPlan = billing.planRequest?.status === "pending" ? PARTNER_PLAN_LABELS[billing.planRequest.plan as PartnerPlanKey] : null;

  const cards: MetricCard[] = [
    { label: "Total Payments", value: payments.length, note: "All plan invoices", icon: Receipt, tone: "bg-blue-50 text-blue-700" },
    { label: "Paid", value: paidPayments.length, note: "Successfully settled", icon: CheckCircle2, tone: "bg-emerald-50 text-emerald-600", accent: "border-l-4 border-l-emerald-500", labelTone: "text-emerald-600" },
    { label: "Pending", value: payments.filter((payment) => payment.status === "pending").length, note: "Awaiting checkout", icon: Clock3, tone: "bg-amber-50 text-amber-600", accent: "border-l-4 border-l-amber-500", labelTone: "text-amber-600" },
    { label: "Total Spent", value: `${billing.currency} ${totalSpent.toLocaleString()}`, note: "Lifetime plan spend", icon: Wallet, tone: "bg-violet-50 text-violet-600", accent: "border-l-4 border-l-violet-500", labelTone: "text-violet-600" },
  ];

  const columns: SupportColumn<PlanPayment>[] = [
    { key: "plan", header: "Plan", render: (row) => <span className="font-pmedium text-[#1E3D73]">{PARTNER_PLAN_LABELS[row.plan]}</span> },
    { key: "cycle", header: "Billing Cycle", render: (row) => <span className="capitalize">{row.billingCycle}</span> },
    { key: "amount", header: "Amount", render: (row) => `${row.currency} ${row.amount.toLocaleString()}` },
    { key: "status", header: "Status", render: (row) => <StatusChip status={row.status} /> },
    { key: "date", header: "Date", render: (row) => formatDate(row.paidAt || row.createdAt) },
  ];

  return (
    <div className="flex flex-col gap-4 font-pmedium">
      <ModuleHeader
        icon={CreditCard}
        title="Plan & Billing"
        subtitle="Review your current partner plan, monthly lead usage and past upgrade payments."
      />

      {/* Same monthly lead-usage meter as the dashboard masthead; both read
          leadsUsed/leadAllowance from GET /partners/me/plan-billing. */}
      {/* <section className="rounded-xl border border-slate-200 bg-white p-5">
        <PlanUsageCard
          planLabel={planLabel}
          leadsUsed={billing.leadsUsed}
          leadAllowance={billing.leadAllowance}
          pendingPlan={pendingPlan}
          onUpgrade={() => setUpgradeOpen(true)}
          periodLabel={periodLabel}
          daysLeft={daysLeft}
        />
      </section> */}

      <MetricCardGrid cards={cards} />

      <SupportDataTable
        columns={columns}
        rows={filteredPayments}
        rowKey={(row) => row._id}
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search plan, cycle, status or amount..."
        filters={(
          <select value={status} onChange={(event) => setStatus(event.target.value)} className="h-10 rounded-lg border border-slate-200 bg-white px-3 text-[11px] text-slate-600 outline-none focus:border-blue-500">
            <option value="all">All statuses</option><option value="paid">Paid</option><option value="pending">Pending</option><option value="failed">Failed</option><option value="cancelled">Cancelled</option>
          </select>
        )}
        toolbarActions={(
          <button type="button" onClick={() => setUpgradeOpen(true)} className="inline-flex h-10 items-center gap-2 rounded-lg bg-blue-600 px-4 text-[11px] text-white hover:bg-blue-700">Upgrade Plan</button>
        )}
        emptyIcon={Receipt}
        emptyText="No plan payments yet."
        actions={(row) => (
          <>
            <button type="button" onClick={() => setSelected(row)} className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-50 text-blue-600 hover:bg-blue-100" aria-label={`View payment ${row._id}`}><Eye size={15} /></button>
            {row.hostedInvoiceUrl ? (
              <a href={row.hostedInvoiceUrl} target="_blank" rel="noreferrer" className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600 hover:bg-emerald-100" aria-label={`Invoice for payment ${row._id}`}><Receipt size={15} /></a>
            ) : (
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-50 text-slate-300"><Receipt size={15} /></span>
            )}
          </>
        )}
      />

      {upgradeOpen ? (
        <UpgradePlanModal
          currentPlan={billing.plan}
          requestedPlan={billing.planRequest?.status === "pending" ? billing.planRequest.plan : null}
          submittingPlan={submittingPlan}
          onClose={() => setUpgradeOpen(false)}
          onRequest={(plan, billingCycle) => void handlePlanRequest(plan, billingCycle)}
        />
      ) : null}

      {selected ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-4" role="dialog" aria-modal="true" aria-label="Payment details">
          <div className="w-full max-w-md overflow-hidden rounded-2xl bg-white shadow-2xl">
            <div className="flex items-start justify-between border-b border-slate-100 px-6 py-5">
              <div>
                <p className="text-[10px] uppercase tracking-widest text-blue-600">Payment Details</p>
                <h2 className="mt-1 text-lg text-slate-900">{PARTNER_PLAN_LABELS[selected.plan]} Plan</h2>
                <div className="mt-2"><StatusChip status={selected.status} /></div>
              </div>
              <button type="button" onClick={() => setSelected(null)} className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-100 text-slate-500"><X size={17} /></button>
            </div>
            <div className="grid grid-cols-2 gap-4 p-6 text-[11px]">
              <p><span className="text-slate-400">Billing cycle</span><br /><span className="capitalize">{selected.billingCycle}</span></p>
              <p><span className="text-slate-400">Amount</span><br />{selected.currency} {selected.amount.toLocaleString()}</p>
              <p><span className="text-slate-400">Period start</span><br />{formatDate(selected.periodStart)}</p>
              <p><span className="text-slate-400">Period end</span><br />{formatDate(selected.periodEnd)}</p>
              <p><span className="text-slate-400">Paid on</span><br />{formatDate(selected.paidAt)}</p>
              <p><span className="text-slate-400">Requested on</span><br />{formatDate(selected.createdAt)}</p>
              {selected.hostedInvoiceUrl ? (
                <a href={selected.hostedInvoiceUrl} target="_blank" rel="noreferrer" className="col-span-2 mt-2 inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-white"><Receipt size={14} /> View Invoice</a>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
};

export default PlanBillingPage;
