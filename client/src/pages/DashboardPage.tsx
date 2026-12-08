import { useCallback, useEffect, useState } from "react";
import { useSelector } from "react-redux";
import { useNavigate } from "react-router-dom";
import {
  Activity,
  ArrowRight,
  BarChart3,
  BriefcaseBusiness,
  CalendarDays,
  Check,
  CircleDollarSign,
  ClipboardList,
  Clock3,
  FileText,
  HelpCircle,
  LayoutDashboard,
  Sparkles,
  TicketCheck,
  Users,
  Wallet,
  Zap,
} from "lucide-react";
import { toast } from "sonner";
import api from "../lib/axios";
import type { RootState } from "../redux/store";
import { PARTNER_SERVICES, SERVICE_LABELS, type PartnerService } from "../lib/partnerServices";
import { serviceDashboardCopy } from "../lib/partnerDashboard";
import { VISA_CASE_STATUS_LABELS, visaCaseStatusTone } from "../types/visaCase";
import {
  PARTNER_LEAD_ALLOWANCE,
  PARTNER_PLAN_LABELS,
  type PartnerPlanKey,
} from "../lib/partnerPlans";
import { ActivityPanel, EmptyState, MetricTile, PlanUsageCard, QuickActionTile, UpgradeNotice } from "../components/dashboard/DashboardShared";
import UpgradePlanModal from "../components/dashboard/UpgradePlanModal";
import RequestAccessModal, { type ServiceAccessRequest } from "../components/RequestAccessModal";
import PartnerAnalyticsCharts, { type PartnerDashboardAnalytics } from "../components/dashboard/PartnerAnalyticsCharts";
import { useAppShell } from "../context/appShellContext";

// Same masthead / pulse / quick-actions / activity composition as HostPanel's
// plan dashboards (BasicDashboard, DashboardShared), using the partner's
// approved VAS list instead of plan-gated modules.
const greetingForNow = () => {
  const hour = new Date().getHours();
  if (hour < 12) return "Good Morning";
  if (hour < 17) return "Good Afternoon";
  return "Good Evening";
};

const todayLabel = () =>
  new Intl.DateTimeFormat("en-US", { weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(new Date());

const shortDate = (value?: string | null) => {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("en-US", { day: "numeric", month: "short" }).format(date);
};

const serviceShortName = (service: PartnerService) =>
  serviceDashboardCopy[service]?.short || SERVICE_LABELS[service] || String(service);

const DashboardPage = () => {
  const user = useSelector((state: RootState) => state.auth.user);
  const { profile, services, setProfile } = useAppShell();
  const navigate = useNavigate();
  const [upgradeOpen, setUpgradeOpen] = useState(false);
  const [requestAccessOpen, setRequestAccessOpen] = useState(false);
  const [serviceRequests, setServiceRequests] = useState<ServiceAccessRequest[]>([]);
  const [analytics, setAnalytics] = useState<PartnerDashboardAnalytics | null>(null);
  const [planAllowances, setPlanAllowances] = useState<Partial<Record<PartnerPlanKey, number>>>({});
  const [submittingPlan, setSubmittingPlan] = useState<string | null>(null);
  const [planPeriod, setPlanPeriod] = useState<{ periodLabel: string | null; daysLeft: number | null }>({ periodLabel: null, daysLeft: null });
  // Monthly lead usage comes from the server, which derives it from cases whose
  // payment was confirmed this month. The partner document's `leadsClosed` is a
  // separate legacy field, so reading it here left this meter stuck at 0.
  const [leadUsage, setLeadUsage] = useState<{ leadsUsed: number; leadAllowance: number } | null>(null);

  const refreshServiceRequests = useCallback(async () => {
    try {
      const { data } = await api.get("/partners/me/service-access-requests");
      setServiceRequests(Array.isArray(data?.data) ? data.data : []);
    } catch {
      // The dashboard still works if request history can't be loaded.
    }
  }, []);

  useEffect(() => {
    let active = true;
    api.get("/partners/me/service-access-requests")
      .then(({ data }) => {
        if (active) setServiceRequests(Array.isArray(data?.data) ? data.data : []);
      })
      .catch(() => {
        // The dashboard still works if request history can't be loaded.
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    api.get("/partners/plans").then(({ data }) => {
      if (!active || !data?.data?.plans) return;
      setPlanAllowances({
        free: data.data.plans.free?.leadAllowance,
        starter: data.data.plans.starter?.leadAllowance,
        growth: data.data.plans.growth?.leadAllowance,
      });
    }).catch(() => undefined);
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    // Same latest-paid-period -> days-left calc as PlanBillingPage.tsx, so the
    // "Upgrade Plan" card here shows the same current-cycle date range/countdown.
    Promise.all([
      api.get("/partners/me/plan-payments"),
      api.get("/partners/me/plan-billing"),
    ]).then(([paymentsRes, billingRes]) => {
      if (!active) return;
      const billing = billingRes.data?.data as { leadsUsed?: number; leadAllowance?: number } | undefined;
      if (billing) {
        setLeadUsage({
          leadsUsed: Number(billing.leadsUsed) || 0,
          leadAllowance: Number(billing.leadAllowance) || 0,
        });
      }
      const payments: Array<{ status: string; periodStart?: string | null; periodEnd?: string | null }> = Array.isArray(paymentsRes.data?.data) ? paymentsRes.data.data : [];
      const latestPaid = payments.find((payment) => payment.status === "paid");
      if (!latestPaid?.periodStart || !latestPaid?.periodEnd) return;
      setPlanPeriod({
        periodLabel: `${shortDate(latestPaid.periodStart)} – ${shortDate(latestPaid.periodEnd)}`,
        daysLeft: Math.ceil((new Date(latestPaid.periodEnd).getTime() - Date.now()) / 86_400_000),
      });
    }).catch(() => undefined);
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    api.get("/partners/me/dashboard-analytics")
      .then(({ data }) => {
        if (active && data?.data) setAnalytics(data.data as PartnerDashboardAnalytics);
      })
      .catch(() => {
        // Analytics is supplementary; keep the operational dashboard available.
      });
    return () => { active = false; };
  }, []);

  const isMultiService = services.length > 1;

  const handlePlanRequest = async (plan: string, billingCycle: "monthly" | "annual") => {
    setSubmittingPlan(plan);
    try {
      const { data } = await api.post("/partners/me/plan-checkout", { plan, billingCycle });
      if (data?.checkoutUrl) {
        window.location.assign(data.checkoutUrl);
        return;
      }
      setProfile((current) => (current ? { ...current, planRequest: data?.data ?? { plan, billingCycle, status: "pending" } } : current));
      setUpgradeOpen(false);
      toast.success(data?.message || `Upgrade request for the ${plan} plan sent to the WONO team.`);
    } catch (error: unknown) {
      const message = (error as { response?: { data?: { message?: string } } })?.response?.data?.message;
      toast.error(message || "Could not send the upgrade request. Please try again.");
    } finally {
      setSubmittingPlan(null);
    }
  };

  const ownerName = profile.fullName || user?.fullName || "Partner";
  const firstName = ownerName.split(" ")[0];
  const plan = profile.plan || "free";
  const planLabel = PARTNER_PLAN_LABELS[plan];
  const leadAllowance =
    (leadUsage && leadUsage.leadAllowance > 0 ? leadUsage.leadAllowance : null) ??
    planAllowances[plan] ??
    PARTNER_LEAD_ALLOWANCE[plan];
  const leadsUsed = leadUsage?.leadsUsed ?? 0;
  const pendingPlan = profile.planRequest?.status === "pending" ? PARTNER_PLAN_LABELS[profile.planRequest.plan as PartnerPlanKey] : null;
  const hasUpgrades = plan !== "growth";

  const primaryService = profile.services[0];
  const serviceLocation = primaryService
    ? [primaryService.city, primaryService.state, primaryService.countryOfOrigin].filter(Boolean).join(", ")
    : "";

  const availableServices = PARTNER_SERVICES.filter((service) => !services.includes(service));
  const pendingServices = new Set(
    serviceRequests.filter((request) => request.status === "pending").map((request) => request.service),
  );
  const allAvailableRequested = availableServices.length > 0 && availableServices.every((service) => pendingServices.has(service));

  // Live roll-up of every enabled service, so the pulse row reflects the same
  // persisted cases, commissions and follow-ups the charts below use.
  const analyticsTotals = (analytics?.services || []).reduce(
    (totals, entry) => ({
      cases: totals.cases + (entry.totalCases || 0),
      awaiting: totals.awaiting + (entry.awaitingCases || 0),
      active: totals.active + (entry.activeCases || 0),
      completed: totals.completed + (entry.completedCases || 0),
      paid: totals.paid + entry.paidCommissions,
      pending: totals.pending + entry.pendingCommissions,
      openFollowUps: totals.openFollowUps + entry.openFollowUps,
    }),
    { cases: 0, awaiting: 0, active: 0, completed: 0, paid: 0, pending: 0, openFollowUps: 0 },
  );

  const summaryCards = [
    {
      label: isMultiService ? "Active VAS Partnerships" : `New ${serviceDashboardCopy[services[0]].short} Leads`,
      value: isMultiService ? services.length : analyticsTotals.awaiting,
      sub: isMultiService ? `${analyticsTotals.cases} leads across services` : `${analyticsTotals.cases} total leads`,
      icon: BriefcaseBusiness,
      color: "#2563EB",
    },
    { label: "Total Leads", value: analyticsTotals.cases, sub: `${analyticsTotals.awaiting} awaiting review`, icon: CalendarDays, color: "#059669" },
    { label: "Open Requests", value: analyticsTotals.awaiting + analyticsTotals.openFollowUps, sub: analyticsTotals.awaiting || analyticsTotals.openFollowUps ? `${analyticsTotals.awaiting} awaiting · ${analyticsTotals.openFollowUps} follow-ups` : "Nothing pending", icon: TicketCheck, color: "#EA580C" },
    { label: "In Progress", value: analyticsTotals.active, sub: `${analyticsTotals.completed} completed`, icon: Clock3, color: "#7C3AED" },
    { label: "Paid Commissions", value: analyticsTotals.paid, sub: "Settled ledger entries", icon: Wallet, color: "#0891B2" },
    { label: "Pending Commissions", value: analyticsTotals.pending, sub: "Awaiting settlement", icon: CircleDollarSign, color: "#DB2777" },
  ];

  // Real records behind the two bottom panels; both come from the same
  // dashboard analytics call so there is no extra request per panel.
  const recentLeads = analytics?.recentLeads ?? [];
  const openRequests = analytics?.openRequests ?? [];
  const leadsRoute = services[0] ? `/services/${services[0]}/leads` : "/dashboard";

  const quickLinks = [
    { key: "support", label: "Customer Support", description: "Handle open support tickets", icon: HelpCircle, route: "/customer-support" },
    ...services.flatMap((service) => {
      const copy = serviceDashboardCopy[service];
      return [
        { key: `${service}-leads`, label: copy.lead, description: "View and manage leads", icon: ClipboardList, route: `/services/${service}/leads` },
        { key: `${service}-requests`, label: copy.request, description: "Manage service requests", icon: TicketCheck, route: service === "visaPartner" ? "/services/visaPartner/applications" : `/services/${service}#requests` },
        { key: `${service}-wallet`, label: `${copy.short} Commission Wallet`, description: "Track commission balance", icon: Wallet, route: service === "visaPartner" ? "/services/visaPartner/commission-wallet" : `/services/${service}#wallet` },
        { key: `${service}-analytics`, label: copy.analytics, description: "View service analytics", icon: BarChart3, route: service === "visaPartner" ? "/services/visaPartner/analytics" : `/services/${service}#analytics` },
      ];
    }),
  ];

  const hasServicesOffered = profile.services.every((entry) => (entry.servicesOffered?.length || 0) > 0);
  // Mirrors the server's own profileComplete check (authController's login
  // response) instead of the stale, login-time-only value Redux holds.
  const hasCompanyDetails = profile.services.length > 0 && profile.services.every(
    (entry) => entry.companyName && entry.countryOfOrigin && entry.state && entry.city && entry.address,
  );
  const hasRespondedToLead = analyticsTotals.cases > analyticsTotals.awaiting;
  const hasCommissionActivity = analyticsTotals.paid + analyticsTotals.pending > 0;
  const steps = [
    { icon: FileText, label: "Complete your partner profile", description: "Business details for every approved service.", complete: hasCompanyDetails },
    { icon: ClipboardList, label: "Declare the services you offer", description: "Tell WONO what you can deliver in each market.", complete: hasServicesOffered },
    { icon: Users, label: "Respond to your first lead", description: "New opportunities land here in real time.", complete: hasRespondedToLead },
    { icon: Wallet, label: "Review your commission wallet", description: "See what you have earned so far.", complete: hasCommissionActivity },
  ];
  const completedCount = steps.filter((step) => step.complete).length;
  const progress = Math.round((completedCount / steps.length) * 100);
  return (
    <div className="flex flex-col gap-3">
            <div className="flex flex-col gap-3">
                  {/* Same greeting masthead HostPanel uses on its plan dashboards. */}
                  <section data-tour="dashboard-greeting" className="relative overflow-hidden rounded-[1.75rem] border border-blue-100 bg-gradient-to-br from-blue-50/80 via-white to-white p-5 shadow-[0_12px_34px_rgba(37,99,235,0.08)] sm:p-6">
                    <div className="pointer-events-none absolute -right-20 -top-24 h-64 w-64 rounded-full bg-blue-100/70" />
                    <div className="pointer-events-none absolute -bottom-24 right-40 h-56 w-56 rounded-full bg-blue-50/70" />
                    <div className="relative flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                      <div className="flex min-w-0 items-start gap-4">
                        <div className="hidden h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-blue-50 text-[#2563EB] ring-1 ring-blue-100 sm:flex">
                          <LayoutDashboard size={21} />
                        </div>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="text-[9px] font-pmedium uppercase tracking-[0.22em] text-[#2563EB]">Partner dashboard</p>
                            <span className="rounded-full border border-blue-100 bg-white px-2.5 py-1 text-[9px] font-pmedium uppercase tracking-widest text-[#2563EB] shadow-sm">
                              {planLabel} Plan
                            </span>
                          </div>
                          <h2 data-page-title className="mt-2 text-xl font-pmedium text-[#1E3D73] sm:text-2xl">
                            {greetingForNow()}, {firstName} 👋
                          </h2>
                          <p className="mt-1 text-xs font-pmedium text-slate-500 sm:text-sm">
                            {todayLabel()}
                            {serviceLocation ? ` — ${serviceLocation}` : ""}
                          </p>
                        </div>
                      </div>
                      <div data-tour="dashboard-plan">
                        <PlanUsageCard
                          planLabel={planLabel}
                          leadsUsed={leadsUsed}
                          leadAllowance={leadAllowance}
                          pendingPlan={pendingPlan}
                          onUpgrade={() => setUpgradeOpen(true)}
                          periodLabel={planPeriod.periodLabel}
                          daysLeft={planPeriod.daysLeft}
                        />
                      </div>
                    </div>
                  </section>

                  <div data-tour="dashboard-service-access" className="flex flex-col gap-2">
                    {availableServices.length > 0 ? (
                      <UpgradeNotice
                        icon={Zap}
                        message={allAvailableRequested ? "Your service access requests are pending review." : "Want to become a partner of another Value Added Service?"}
                        actionLabel={allAvailableRequested ? "View requests" : "Request Access"}
                        onAction={() => setRequestAccessOpen(true)}
                      />
                    ) : null}
                    {hasUpgrades ? (
                      <UpgradeNotice
                        icon={Sparkles}
                        message="Need more leads? Upgrade your partner plan to receive more leads each month."
                        actionLabel="Upgrade Plan"
                        onAction={() => setUpgradeOpen(true)}
                      />
                    ) : null}
                  </div>

                  <section data-tour="dashboard-getting-started" className="overflow-hidden rounded-[1.75rem] border border-blue-100 bg-gradient-to-br from-white via-white to-blue-50/80 p-5 shadow-[0_12px_34px_rgba(30,61,115,0.08)] sm:p-6">
                    <div className="mb-5 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
                      <div>
                        <p className="inline-flex items-center gap-1.5 text-[10px] font-pmedium uppercase tracking-[0.2em] text-[#2563EB]">
                          <Sparkles size={12} /> Partners progress
                        </p>
                        <h3 className="mt-1 text-lg font-pmedium text-[#1E3D73]">Finish the essentials</h3>
                        <p className="mt-1 text-xs font-pmedium text-slate-500">Complete the first actions that make this dashboard useful.</p>
                      </div>
                      <div className="min-w-[170px]">
                        <div className="mb-1.5 flex items-center justify-between text-[10px] font-pmedium uppercase tracking-widest">
                          <span className="text-slate-400">Setup</span>
                          <span className="text-[#2563EB]">{progress}%</span>
                        </div>
                        <div className="h-2 overflow-hidden rounded-full bg-blue-100">
                          <div className="h-full rounded-full bg-gradient-to-r from-[#1E3D73] to-[#2563EB] transition-all duration-500" style={{ width: `${progress}%` }} />
                        </div>
                      </div>
                    </div>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
                      {steps.map((step) => {
                        const StepIcon = step.icon;
                        return (
                          <div
                            key={step.label}
                            className={`flex items-start gap-3 rounded-2xl border p-4 text-left transition duration-200 hover:-translate-y-0.5 hover:shadow-lg ${step.complete ? "border-emerald-100 bg-emerald-50/60" : "border-slate-100 bg-white shadow-sm hover:border-blue-200"}`}
                          >
                            <div className={`flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-xl ${step.complete ? "bg-emerald-500 text-white" : "bg-blue-50 text-[#2563EB]"}`}>
                              {step.complete ? <Check size={16} /> : <StepIcon size={16} />}
                            </div>
                            <div className="min-w-0 flex-1">
                              <p className="text-[13px] font-pmedium text-slate-900">{step.label}</p>
                              <p className="mt-1 text-[11px] font-pmedium leading-relaxed text-slate-500">{step.description}</p>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </section>

                  <section data-tour="dashboard-overview" className="rounded-[1.75rem] border border-blue-100 bg-[#F8FAFD] p-5 shadow-[0_12px_34px_rgba(30,61,115,0.06)] sm:p-6">
                    <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#1E3D73] text-white shadow-sm">
                          <Activity size={18} />
                        </div>
                        <div>
                          <p className="text-[9px] font-pmedium uppercase tracking-[0.2em] text-[#2563EB]">Live partner</p>
                          <h3 className="mt-0.5 text-lg font-pmedium text-[#1E3D73]">Partner Pulse</h3>
                        </div>
                      </div>
                    </div>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
                      {summaryCards.map((card) => <MetricTile key={card.label} {...card} />)}
                    </div>
                  </section>

                  <section data-tour="dashboard-quick-links" className="relative overflow-hidden rounded-[1.75rem] border border-blue-100 bg-gradient-to-br from-blue-50/80 via-white to-white p-5 shadow-[0_12px_34px_rgba(37,99,235,0.08)] sm:p-6">
                    <div className="pointer-events-none absolute -right-20 -top-24 h-64 w-64 rounded-full bg-blue-100/70" />
                    <div className="relative mb-5">
                      <p className="text-[9px] font-pmedium uppercase tracking-[0.2em] text-[#2563EB]">Jump back in</p>
                      <h3 className="mt-1 text-lg font-pmedium text-[#1E3D73]">Quick Actions</h3>
                      <p className="mt-1 text-xs font-pmedium text-slate-500">Open the tools included in your partner account.</p>
                    </div>
                    <div className="relative grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
                      {quickLinks.map(({ key, route, ...link }) => <QuickActionTile key={key} {...link} onClick={() => navigate(route)} />)}
                    </div>
                  </section>

                  {/* Service performance sits after Quick Actions and scopes its
                      charts to whichever service the partner selects. */}
                  {analytics ? <div data-tour="dashboard-analytics"><PartnerAnalyticsCharts data={analytics} /></div> : null}

                  <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
                    <div data-tour="dashboard-recent-leads">
                      <ActivityPanel
                        eyebrow="Lead activity"
                        title="Recent Leads"
                        action={
                          recentLeads.length ? (
                            <button
                              type="button"
                              onClick={() => navigate(leadsRoute)}
                              className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-[9px] font-pmedium uppercase tracking-widest text-[#2563EB] transition hover:border-blue-200 hover:bg-blue-50"
                            >
                              View all <ArrowRight size={11} />
                            </button>
                          ) : undefined
                        }
                      >
                        {recentLeads.length ? (
                          <div className="flex flex-col gap-2">
                            {recentLeads.map((lead) => (
                              <button
                                key={lead.id}
                                type="button"
                                onClick={() => navigate(`/services/${lead.service}/leads`)}
                                className="group flex w-full items-center gap-3 rounded-xl border border-slate-100 bg-white px-3 py-2.5 text-left transition hover:border-blue-200 hover:bg-blue-50/40"
                              >
                                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-[#2563EB] transition group-hover:bg-[#2563EB] group-hover:text-white">
                                  <ClipboardList size={16} />
                                </span>
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center justify-between gap-2">
                                    <p className="truncate text-[12px] font-pmedium text-slate-900">{lead.clientName}</p>
                                    <span className="shrink-0 text-[9px] font-pmedium text-slate-400">{shortDate(lead.createdAt)}</span>
                                  </div>
                                  <p className="mt-0.5 truncate text-[10px] font-pmedium text-slate-500">
                                    {serviceShortName(lead.service)} · {lead.caseRef}
                                    {lead.detail ? ` · ${lead.detail}` : ""}
                                  </p>
                                </div>
                                <span
                                  className={`hidden shrink-0 rounded-full border px-2 py-0.5 text-[8px] font-pmedium uppercase tracking-[0.06em] sm:inline-flex ${visaCaseStatusTone(lead.status)}`}
                                >
                                  {VISA_CASE_STATUS_LABELS[lead.status] || lead.status.replaceAll("_", " ")}
                                </span>
                              </button>
                            ))}
                          </div>
                        ) : (
                          <EmptyState
                            icon={ClipboardList}
                            title="No leads yet"
                            description="New WONO opportunities for your approved services will appear here automatically."
                            actionLabel="View all leads"
                            onAction={() => navigate(leadsRoute)}
                          />
                        )}
                      </ActivityPanel>
                    </div>
                    <div data-tour="dashboard-requests">
                      <ActivityPanel
                        eyebrow="Service desk"
                        title="Open Requests"
                        action={
                          openRequests.length ? (
                            <button
                              type="button"
                              onClick={() => navigate(`/services/${openRequests[0].service}/leads`)}
                              className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-[9px] font-pmedium uppercase tracking-widest text-[#2563EB] transition hover:border-blue-200 hover:bg-blue-50"
                            >
                              View all <ArrowRight size={11} />
                            </button>
                          ) : undefined
                        }
                      >
                        {openRequests.length ? (
                          <div className="flex flex-col gap-2">
                            {openRequests.map((request) => {
                              const isFollowUp = request.kind === "followUp";
                              const waitingOnYou = isFollowUp && request.status === "partner";
                              const tone = isFollowUp
                                ? waitingOnYou
                                  ? "border-amber-200 bg-amber-50 text-amber-700"
                                  : "border-blue-200 bg-blue-50 text-blue-700"
                                : visaCaseStatusTone(request.status);
                              const label = isFollowUp
                                ? waitingOnYou
                                  ? "Waiting on you"
                                  : "Waiting on client"
                                : VISA_CASE_STATUS_LABELS[request.status] || request.status.replaceAll("_", " ");
                              return (
                                <button
                                  key={request.id}
                                  type="button"
                                  onClick={() => navigate(`/services/${request.service}/leads`)}
                                  className="group flex w-full items-center gap-3 rounded-xl border border-slate-100 bg-white px-3 py-2.5 text-left transition hover:border-blue-200 hover:bg-blue-50/40"
                                >
                                  <span
                                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition ${
                                      isFollowUp
                                        ? "bg-violet-50 text-violet-600 group-hover:bg-violet-600 group-hover:text-white"
                                        : "bg-amber-50 text-amber-600 group-hover:bg-amber-500 group-hover:text-white"
                                    }`}
                                  >
                                    {isFollowUp ? <Clock3 size={16} /> : <TicketCheck size={16} />}
                                  </span>
                                  <div className="min-w-0 flex-1">
                                    <div className="flex items-center justify-between gap-2">
                                      <p className="truncate text-[12px] font-pmedium text-slate-900">{request.clientName}</p>
                                      <span className="shrink-0 text-[9px] font-pmedium text-slate-400">
                                        {request.dueAt ? `Due ${shortDate(request.dueAt)}` : shortDate(request.createdAt)}
                                      </span>
                                    </div>
                                    <p className="mt-0.5 truncate text-[10px] font-pmedium text-slate-500">
                                      {isFollowUp ? "Follow-up" : "Lead"} · {serviceShortName(request.service)}
                                      {request.reference ? ` · ${request.reference}` : ""} · {request.detail}
                                    </p>
                                  </div>
                                  <span
                                    className={`hidden shrink-0 rounded-full border px-2 py-0.5 text-[8px] font-pmedium uppercase tracking-[0.06em] sm:inline-flex ${tone}`}
                                  >
                                    {label}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        ) : (
                          <EmptyState
                            icon={TicketCheck}
                            title="Nothing in the queue"
                            description="Client requests for your services land here and can be tracked until completion."
                            actionLabel="View all requests"
                            onAction={() => navigate(leadsRoute)}
                          />
                        )}
                      </ActivityPanel>
                    </div>
                  </div>
                </div>
      {upgradeOpen ? (
        <UpgradePlanModal
          currentPlan={plan}
          requestedPlan={profile.planRequest?.status === "pending" ? profile.planRequest.plan : null}
          submittingPlan={submittingPlan}
          onClose={() => setUpgradeOpen(false)}
          onRequest={handlePlanRequest}
        />
      ) : null}

      {requestAccessOpen ? (
        <RequestAccessModal
          availableServices={availableServices}
          requests={serviceRequests}
          fullName={ownerName}
          currentCountry={profile.currentCountry || ""}
          onClose={() => setRequestAccessOpen(false)}
          onSubmitted={() => {
            void refreshServiceRequests();
          }}
        />
      ) : null}
    </div>
  );
};

export default DashboardPage;
