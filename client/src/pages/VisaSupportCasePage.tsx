import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  Check,
  CheckCircle2,
  Circle,
  Clock3,
  ExternalLink,
  FileCheck2,
  FolderOpen,
  Plane,
  Send,
  ShieldCheck,
  UserRound,
  WalletCards,
} from "lucide-react";
import { toast } from "sonner";
import api from "../lib/axios";
import { getErrorMessage } from "../lib/getErrorMessage";
import PartnerQuoteComposer from "../components/visa/PartnerQuoteComposer";
import { PARTNER_SERVICES, type PartnerService } from "../lib/partnerServices";
import { serviceDashboardCopy } from "../lib/partnerDashboard";
import {
  VISA_CASE_STATUS_LABELS,
  visaCaseStatusTone,
  type VisaCase,
} from "../types/visaCase";

const isPartnerService = (value?: string): value is PartnerService =>
  PARTNER_SERVICES.includes(value as PartnerService);

// This page tracks the commercial lead only. For Visa Support, everything
// past payment (applications, documents, authority processing) is tracked
// in the separate Visa Applications workspace, not here — so the bar stops
// at Payment and only reaches Completed once that workspace closes the case.
const CASE_STEPS = [
  { label: "Lead Received", icon: UserRound },
  { label: "Review & Accept", icon: CheckCircle2 },
  { label: "Prepare Quote", icon: FileCheck2 },
  { label: "Client Review", icon: Clock3 },
  { label: "Payment", icon: WalletCards },
  { label: "Completed", icon: CheckCircle2 },
];

const statusStep = (status: string) => {
  if (status === "completed") return 5;
  if (["quote_accepted", "payment_pending", "payment_confirmed", "in_progress"].includes(status)) return 4;
  if (["quote_received", "negotiating", "quote_declined"].includes(status)) return 3;
  if (status === "accepted_awaiting_quote") return 2;
  if (["awaiting_partner", "partner_declined", "quote_response_expired"].includes(status)) return 1;
  return 0;
};

const isCommerciallyComplete = (status: string) => ["payment_confirmed", "in_progress", "completed"].includes(status);

const formatDate = (value?: string | null) => {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("en", { day: "2-digit", month: "short", year: "numeric" }).format(date);
};

const formatDateTime = (value?: string | null) => {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("en", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }).format(date);
};

const StatusChip = ({ status }: { status: string }) => (
  <span className={`inline-flex rounded-full border px-2.5 py-1 text-[9px] uppercase tracking-[0.06em] ${visaCaseStatusTone(status)}`}>
    {VISA_CASE_STATUS_LABELS[status] || status.replaceAll("_", " ")}
  </span>
);

const Panel = ({ title, subtitle, action, children }: { title: string; subtitle?: string; action?: React.ReactNode; children: React.ReactNode }) => (
  <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
    <div className="flex flex-col gap-3 border-b border-slate-100 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
      <div><h2 className="text-[11px] uppercase tracking-[0.08em] text-[#1E3D73]">{title}</h2>{subtitle ? <p className="mt-1 text-[10px] leading-4 text-slate-500">{subtitle}</p> : null}</div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
    {children}
  </section>
);

const VisaSupportCasePage = () => {
  const { caseRef = "", service: serviceParam } = useParams();
  const service = isPartnerService(serviceParam) ? serviceParam : "visaPartner";
  const isVisa = service === "visaPartner";
  const copy = serviceDashboardCopy[service];
  const navigate = useNavigate();
  const [record, setRecord] = useState<VisaCase | null>(null);
  const [loading, setLoading] = useState(true);
  const [cancelling, setCancelling] = useState(false);
  const [cancelReason, setCancelReason] = useState("");
  const [submittingCancel, setSubmittingCancel] = useState(false);
  const [negotiationDecision, setNegotiationDecision] = useState("");
  const [showRevisedOffer, setShowRevisedOffer] = useState(false);
  const [revisedAmount, setRevisedAmount] = useState("");
  const [negotiationMessage, setNegotiationMessage] = useState("");
  const [progressMessage, setProgressMessage] = useState("");
  const [postingProgress, setPostingProgress] = useState(false);
  const [completing, setCompleting] = useState(false);

  useEffect(() => {
    let active = true;
    const load = (showSpinner: boolean) => {
      if (showSpinner) setLoading(true);
      api.get(`/partners/me/cases/${caseRef}`)
        .then(({ data }) => {
          if (active) setRecord(data?.data || null);
        })
        .catch((error) => {
          if (active && showSpinner) toast.error(getErrorMessage(error, "Could not load this case."));
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    };
    load(true);
    // Poll so a client's counter-offer or payment shows up here without the
    // partner having to hit refresh; skip ticks while the tab is hidden.
    const timer = window.setInterval(() => { if (document.visibilityState === "visible") load(false); }, 15_000);
    const onVisible = () => { if (document.visibilityState === "visible") load(false); };
    document.addEventListener("visibilitychange", onVisible);
    return () => { active = false; window.clearInterval(timer); document.removeEventListener("visibilitychange", onVisible); };
  }, [caseRef]);

  const currentStep = record ? statusStep(record.status) : 0;
  const leadStatus = record && isCommerciallyComplete(record.status) ? "completed" : record?.status || "awaiting_partner";
  const latestQuote = record?.quoteVersions?.at(-1);
  const activeClientOffer = useMemo(
    () => [...(record?.negotiationOffers || [])]
      .reverse()
      .find((offer) => offer.proposedBy === "client" && offer.status === "pending"),
    [record?.negotiationOffers],
  );
  const activePartnerOffer = useMemo(
    () => [...(record?.negotiationOffers || [])]
      .reverse()
      .find((offer) => offer.proposedBy === "partner" && offer.status === "pending"),
    [record?.negotiationOffers],
  );
  const timeline = useMemo(
    () => [...(record?.timeline || [])].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()),
    [record?.timeline],
  );
  const paymentEvent = useMemo(
    () => [...(record?.timeline || [])].reverse().find((event) => event.event === "payment_confirmed"),
    [record?.timeline],
  );
  const invoiceUrl = String(paymentEvent?.metadata?.invoiceUrl || paymentEvent?.metadata?.invoicePdfUrl || "");

  const applyCaseResult = (next: VisaCase) => {
    setRecord((current) => ({
      ...next,
      visaApplications: next.visaApplications ?? current?.visaApplications,
    }));
  };

  const cancelCase = async () => {
    if (!record) return;
    if (!cancelReason.trim()) {
      toast.error("Add a reason before cancelling this case.");
      return;
    }
    setSubmittingCancel(true);
    try {
      const { data } = await api.post(`/partners/me/cases/${record.caseRef}/cancel`, { reason: cancelReason.trim() });
      applyCaseResult(data.data);
      setCancelling(false);
      setCancelReason("");
      toast.success("Case cancelled.");
    } catch (error) {
      toast.error(getErrorMessage(error, "Could not cancel this case."));
    } finally {
      setSubmittingCancel(false);
    }
  };

  const decideNegotiation = async (decision: "accepted" | "countered" | "declined") => {
    if (!record || !activeClientOffer) return;
    const amount = Number(revisedAmount);
    const lowerBound = Number(activeClientOffer.amount);
    const upperBound = Number(activeClientOffer.respondingToAmount);
    if (decision === "countered" && (!Number.isFinite(amount) || amount <= lowerBound || amount >= upperBound)) {
      toast.error(`Enter an amount above ${activeClientOffer.currency} ${lowerBound.toLocaleString()} and below ${activeClientOffer.currency} ${upperBound.toLocaleString()}.`);
      return;
    }

    setNegotiationDecision(decision);
    try {
      const { data } = await api.post(`/partners/me/cases/${record.caseRef}/negotiation-decision`, {
        decision,
        amount: decision === "countered" ? amount : undefined,
        message: negotiationMessage.trim(),
      });
      applyCaseResult(data.data);
      setShowRevisedOffer(false);
      setRevisedAmount("");
      setNegotiationMessage("");
      toast.success(
        decision === "accepted"
          ? "Counter-offer accepted. The client can now pay."
          : decision === "countered"
            ? "Revised offer sent to the client."
            : "Counter-offer declined. Your previous amount remains available to the client.",
      );
    } catch (error) {
      toast.error(getErrorMessage(error, "Could not update this negotiation."));
    } finally {
      setNegotiationDecision("");
    }
  };

  const postProgress = async () => {
    if (!record || !progressMessage.trim()) {
      toast.error("Add an update before posting.");
      return;
    }
    setPostingProgress(true);
    try {
      const { data } = await api.post(`/partners/me/cases/${record.caseRef}/progress`, { message: progressMessage.trim() });
      applyCaseResult(data.data);
      setProgressMessage("");
      toast.success("Update posted.");
    } catch (error) {
      toast.error(getErrorMessage(error, "Could not post this update."));
    } finally {
      setPostingProgress(false);
    }
  };

  const completeCase = async () => {
    if (!record) return;
    setCompleting(true);
    try {
      const { data } = await api.post(`/partners/me/cases/${record.caseRef}/complete`, { message: progressMessage.trim() });
      applyCaseResult(data.data);
      setProgressMessage("");
      toast.success("Case marked completed.");
    } catch (error) {
      toast.error(getErrorMessage(error, "Could not complete this case."));
    } finally {
      setCompleting(false);
    }
  };

  if (loading) {
    return <div className="flex min-h-[420px] items-center justify-center text-[11px] text-slate-500">Loading {copy.short} case...</div>;
  }
  if (!record) {
    return <div className="rounded-xl border border-slate-200 bg-white p-8 text-center"><p className="text-sm text-slate-700">{copy.short} case not found.</p><button type="button" onClick={() => navigate(`/services/${service}/leads`)} className="mt-4 rounded-lg bg-blue-600 px-4 py-2 text-[11px] text-white">Return to leads</button></div>;
  }

  const nextAction = record.status === "awaiting_partner"
    ? `Accept or decline this lead${record.partnerResponseDueAt ? ` before ${formatDateTime(record.partnerResponseDueAt)}` : ""}.`
    : record.status === "accepted_awaiting_quote"
    ? `Prepare and send the commercial quote${record.quoteDueAt ? ` before ${formatDateTime(record.quoteDueAt)}` : ""}.`
    : record.status === "quote_received"
      ? "The quote is with the client. Wait for their approval, revision request, or decline response."
      : record.status === "negotiating" && record.waitingOn === "partner"
        ? `Review the client's counter-offer and accept, revise, or decline it${record.quoteDueAt ? ` before ${formatDateTime(record.quoteDueAt)}` : ""}.`
        : record.status === "negotiating"
          ? "Your revised offer is with the client. They can accept and pay, counter again, or decline."
        : record.status === "quote_response_expired"
          ? "The quote submission window expired. The client may now choose another partner."
          : record.status === "payment_pending"
            ? "The quote is approved. Wait for the client payment confirmation."
            : ["payment_confirmed", "in_progress"].includes(record.status)
              ? (isVisa
                ? "Payment is complete. Continue fulfilment from the separate Visa Applications workspace."
                : "Payment is complete. Post progress updates below, then mark the case completed once fulfilment is done.")
              : "Review the current case stage and complete the outstanding action.";

  return (
    <div className="flex flex-col gap-4 font-pmedium">
      <header data-tour="case-header" className="rounded-xl border border-slate-200 bg-white px-5 py-4 shadow-sm">
        <div className="flex flex-col gap-5 xl:flex-row xl:items-center xl:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2"><h1 data-page-title className="text-[20px] uppercase tracking-tight text-[#1E3D73]">{record.caseRef}</h1><StatusChip status={leadStatus} /></div>
            <p className="mt-1 text-[10px] text-slate-500">{record.clientSnapshot.fullName} · {record.requestDetails.visaType || copy.short} · {[record.requestDetails.destinationCountry, record.requestDetails.destinationState].filter(Boolean).join(", ") || "Destination pending"}</p>
          </div>

          <div className="min-w-0 xl:w-[68%]">
            <p className="mb-2 text-right text-[8px] uppercase tracking-[0.12em] text-slate-400">Case progress</p>
            <div className="overflow-x-auto pb-1">
              {/* Sized for CASE_STEPS' 6 entries (~93px each) so it fits without a
                  scrollbar on normal widths; overflow-x-auto stays as a fallback
                  for narrow viewports. */}
              <div className="flex min-w-[560px] items-start">
                {CASE_STEPS.map(({ label, icon: Icon }, index) => {
                  const complete = index < currentStep || (record.status === "completed" && index === currentStep);
                  const active = index === currentStep && record.status !== "completed";
                  return (
                    <div key={label} className="relative flex flex-1 flex-col items-center px-1 text-center">
                      {index > 0 ? <span className={`absolute right-1/2 top-4 h-0.5 w-full ${index <= currentStep ? "bg-blue-600" : "bg-slate-200"}`} /> : null}
                      <span className={`relative z-10 flex h-8 w-8 items-center justify-center rounded-full border-2 ${complete ? "border-blue-600 bg-blue-600 text-white" : active ? "border-blue-600 bg-white text-blue-600" : "border-slate-200 bg-white text-slate-400"}`}>
                        {complete ? <Check size={14} /> : <Icon size={13} />}
                      </span>
                      <span className={`mt-2 max-w-[92px] text-[8px] leading-3 ${active || complete ? "text-[#1E3D73]" : "text-slate-400"}`}>{label}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </header>

      <section data-tour="case-next-action" className="flex items-start gap-3 rounded-xl border border-blue-100 bg-blue-50 px-4 py-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-blue-600 text-white"><Send size={16} /></span>
        <div><p className="text-[10px] uppercase tracking-[0.08em] text-blue-600">Next action</p><p className="mt-1 text-[11px] leading-5 text-slate-700">{nextAction}</p></div>
      </section>

      <div data-tour="case-workspace" className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_330px]">
        <div className="space-y-4">
          {record.status === "negotiating" && record.waitingOn === "partner" && activeClientOffer ? (
            <Panel title="Client Counter-offer" subtitle="Choose one response. Accepting creates the payable quote; revising must stay between the client's offer and your previous amount.">
              <div className="p-5">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="rounded-lg border border-blue-200 bg-blue-50 p-4">
                    <p className="text-[9px] uppercase tracking-[0.08em] text-blue-600">Client offer</p>
                    <p className="mt-1 text-xl text-[#1E3D73]">{activeClientOffer.currency} {activeClientOffer.amount.toLocaleString()}</p>
                    {activeClientOffer.message ? <p className="mt-2 text-[10px] leading-4 text-slate-600">{activeClientOffer.message}</p> : null}
                  </div>
                  <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
                    <p className="text-[9px] uppercase tracking-[0.08em] text-slate-500">Your previous service fee</p>
                    <p className="mt-1 text-xl text-slate-800">{activeClientOffer.currency} {activeClientOffer.respondingToAmount.toLocaleString()}</p>
                    <p className="mt-2 text-[9px] leading-4 text-slate-500">Government fees, taxes and platform charges are calculated separately.</p>
                  </div>
                </div>

                {showRevisedOffer ? (
                  <div className="mt-4 rounded-lg border border-slate-200 p-4">
                    <div className="grid gap-3 sm:grid-cols-[210px_minmax(0,1fr)]">
                      <label className="text-[10px] text-slate-600">
                        Revised professional fee
                        <div className="mt-2 flex h-10 overflow-hidden rounded-lg border border-slate-200 focus-within:border-blue-500 focus-within:ring-2 focus-within:ring-blue-100">
                          <span className="flex items-center border-r border-slate-200 px-3 text-[10px] text-slate-500">{activeClientOffer.currency}</span>
                          <input
                            type="number"
                            min={activeClientOffer.amount + 0.01}
                            max={activeClientOffer.respondingToAmount - 0.01}
                            step="0.01"
                            value={revisedAmount}
                            onChange={(event) => setRevisedAmount(event.target.value)}
                            className="min-w-0 flex-1 px-3 text-[11px] text-slate-800 outline-none"
                            placeholder="Enter revised amount"
                          />
                        </div>
                      </label>
                      <label className="text-[10px] text-slate-600">
                        Message to client <span className="text-slate-400">(optional)</span>
                        <input
                          value={negotiationMessage}
                          onChange={(event) => setNegotiationMessage(event.target.value)}
                          className="mt-2 h-10 w-full rounded-lg border border-slate-200 px-3 text-[11px] text-slate-800 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                          placeholder="Explain the revised amount"
                        />
                      </label>
                    </div>
                    <p className="mt-2 text-[9px] text-slate-500">Allowed range: more than {activeClientOffer.currency} {activeClientOffer.amount.toLocaleString()} and less than {activeClientOffer.currency} {activeClientOffer.respondingToAmount.toLocaleString()}.</p>
                    <div className="mt-4 flex justify-end gap-2">
                      <button type="button" disabled={Boolean(negotiationDecision)} onClick={() => setShowRevisedOffer(false)} className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-[10px] text-slate-600 disabled:opacity-50">Back</button>
                      <button type="button" disabled={Boolean(negotiationDecision)} onClick={() => void decideNegotiation("countered")} className="rounded-lg bg-blue-600 px-4 py-2 text-[10px] text-white hover:bg-blue-700 disabled:opacity-50">{negotiationDecision === "countered" ? "Sending..." : "Send Revised Offer"}</button>
                    </div>
                  </div>
                ) : (
                  <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:justify-end">
                    <button type="button" disabled={Boolean(negotiationDecision)} onClick={() => void decideNegotiation("declined")} className="rounded-lg border border-rose-200 bg-white px-4 py-2.5 text-[10px] text-rose-600 hover:bg-rose-50 disabled:opacity-50">{negotiationDecision === "declined" ? "Declining..." : "Decline Counter"}</button>
                    <button type="button" disabled={Boolean(negotiationDecision)} onClick={() => setShowRevisedOffer(true)} className="rounded-lg border border-blue-200 bg-white px-4 py-2.5 text-[10px] text-blue-600 hover:bg-blue-50 disabled:opacity-50">Send Revised Offer</button>
                    <button type="button" disabled={Boolean(negotiationDecision)} onClick={() => void decideNegotiation("accepted")} className="rounded-lg bg-blue-600 px-4 py-2.5 text-[10px] text-white hover:bg-blue-700 disabled:opacity-50">{negotiationDecision === "accepted" ? "Accepting..." : "Accept Counter"}</button>
                  </div>
                )}
              </div>
            </Panel>
          ) : null}

          {record.status === "negotiating" && record.waitingOn === "client" && activePartnerOffer ? (
            <Panel title="Revised Offer Sent" subtitle="The client now decides whether to accept and pay, counter again, or decline.">
              <div className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="text-[9px] uppercase tracking-[0.08em] text-slate-400">Professional service fee</p>
                  <p className="mt-1 text-xl text-[#1E3D73]">{activePartnerOffer.currency} {activePartnerOffer.amount.toLocaleString()}</p>
                  {activePartnerOffer.message ? <p className="mt-2 text-[10px] leading-4 text-slate-600">{activePartnerOffer.message}</p> : null}
                </div>
                <span className="inline-flex self-start rounded-full border border-amber-200 bg-amber-50 px-3 py-1.5 text-[9px] text-amber-700">Waiting for client</span>
              </div>
            </Panel>
          ) : null}

          {record.status === "accepted_awaiting_quote" || (record.status === "negotiating" && record.waitingOn === "partner" && !activeClientOffer) ? (
            <PartnerQuoteComposer<VisaCase> caseRef={record.caseRef} onSubmitted={setRecord} />
          ) : null}

          {isVisa && ["payment_confirmed", "in_progress", "completed"].includes(record.status) ? (
            <Panel title="Payment Completed" subtitle="The commercial lead is complete. Visa processing now continues in the dedicated Applications workspace." action={invoiceUrl ? <a href={invoiceUrl} target="_blank" rel="noreferrer" className="inline-flex min-h-9 items-center justify-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 text-[10px] text-emerald-700 hover:bg-emerald-100"><ExternalLink size={12} /> View payment invoice</a> : null}>
              <div className="p-5">
                <div><p className="text-[11px] text-slate-800">This lead remains here as the complete commercial history.</p><p className="mt-1 text-[9px] leading-4 text-slate-500">Use Visa Applications to review client-submitted intake, request eligibility documents, and track offline authority processing.</p></div>
                <div className="mt-4 flex w-full flex-col gap-2 sm:flex-row sm:flex-wrap sm:justify-end">
                  <button type="button" onClick={() => navigate(`/services/visaPartner/applications/${record.caseRef}`)} className="inline-flex min-h-10 shrink-0 items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 text-[10px] text-white hover:bg-blue-700"><Plane size={14} /> Open Visa Applications</button>
                </div>
              </div>
            </Panel>
          ) : null}

          {!isVisa && ["payment_confirmed", "in_progress"].includes(record.status) ? (
            <Panel title="Fulfilment" subtitle="Post progress updates for the client, then mark the case completed once the service is delivered." action={invoiceUrl ? <a href={invoiceUrl} target="_blank" rel="noreferrer" className="inline-flex min-h-9 items-center justify-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 text-[10px] text-emerald-700 hover:bg-emerald-100"><ExternalLink size={12} /> View payment invoice</a> : null}>
              <div className="space-y-3 p-5">
                <textarea value={progressMessage} onChange={(event) => setProgressMessage(event.target.value)} placeholder="Share an update with the client (required to post an update; optional when marking completed)" className="min-h-20 w-full rounded-lg border border-slate-200 bg-white p-3 text-[11px] outline-none focus:border-blue-500" />
                <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
                  <button type="button" disabled={postingProgress} onClick={() => void postProgress()} className="rounded-lg border border-blue-200 bg-white px-4 py-2 text-[10px] text-blue-600 hover:bg-blue-50 disabled:opacity-50">{postingProgress ? "Posting..." : "Post Update"}</button>
                  <button type="button" disabled={completing} onClick={() => void completeCase()} className="rounded-lg bg-blue-600 px-4 py-2 text-[10px] text-white hover:bg-blue-700 disabled:opacity-50">{completing ? "Completing..." : "Mark Case Completed"}</button>
                </div>
              </div>
            </Panel>
          ) : null}

          {!isVisa && record.status === "completed" ? (
            <Panel title="Case Completed" subtitle="This lead remains here as the complete commercial history." action={invoiceUrl ? <a href={invoiceUrl} target="_blank" rel="noreferrer" className="inline-flex min-h-9 items-center justify-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 text-[10px] text-emerald-700 hover:bg-emerald-100"><ExternalLink size={12} /> View payment invoice</a> : null}>
              <div className="p-5"><p className="text-[11px] text-slate-800">The {copy.short.toLowerCase()} service for this case has been delivered.</p></div>
            </Panel>
          ) : null}

          {latestQuote ? (
            <Panel title="Latest Quote" subtitle={`Version ${latestQuote.version} · ${latestQuote.status.replaceAll("_", " ")}`}>
              <div className="grid grid-cols-1 gap-4 p-5 text-[10px] sm:grid-cols-3">
                <p><span className="text-slate-400">You'll receive</span><br /><span className="text-lg text-emerald-700">{latestQuote.currency} {(latestQuote.partnerPayoutAmount ?? latestQuote.totalAmount ?? latestQuote.amount).toLocaleString()}</span></p>
                <p><span className="text-slate-400">Expected timeline</span><br />{latestQuote.expectedTimeline}</p>
                <p><span className="text-slate-400">Valid until</span><br />{formatDate(latestQuote.validUntil)}</p>
                {latestQuote.serviceFee !== undefined ? <div className="grid gap-2 rounded-lg bg-slate-50 p-3 sm:col-span-3 sm:grid-cols-5"><p><span className="text-slate-400">Service fee</span><br />{latestQuote.currency} {latestQuote.serviceFee.toLocaleString()}</p><p><span className="text-slate-400">Government fee</span><br />{latestQuote.currency} {(latestQuote.governmentFee || 0).toLocaleString()}</p><p><span className="text-slate-400">Other charges</span><br />{latestQuote.currency} {(latestQuote.otherCharges || 0).toLocaleString()}</p><p><span className="text-slate-400">Discount</span><br />{latestQuote.currency} {(latestQuote.discount || 0).toLocaleString()}</p><p><span className="text-slate-400">Tax</span><br />{latestQuote.currency} {(latestQuote.taxAmount || 0).toLocaleString()} ({latestQuote.taxRate || 0}%)</p></div> : null}
                {latestQuote.platformFeePercent ? <div className="sm:col-span-3 rounded-lg border border-emerald-100 bg-emerald-50 p-3"><p><span className="text-slate-500">+ WONO platform fee ({latestQuote.platformFeePercent}%, added for the client)</span><br />{latestQuote.currency} {(latestQuote.platformFeeAmount ?? 0).toFixed(2)}</p><p className="mt-1 text-blue-800"><span className="text-slate-500">Client pays</span><br /><span className="text-[13px]">{latestQuote.currency} {(latestQuote.clientTotalAmount ?? latestQuote.totalAmount ?? latestQuote.amount).toLocaleString()}</span></p></div> : null}
                <div className="sm:col-span-3"><span className="text-slate-400">Included services</span><div className="mt-2 flex flex-wrap gap-2">{latestQuote.inclusions.map((item) => <span key={item} className="rounded-full bg-blue-50 px-2.5 py-1 text-[9px] text-blue-700">{item}</span>)}</div></div>
                {latestQuote.exclusions?.length ? <div className="sm:col-span-3"><span className="text-slate-400">Exclusions</span><div className="mt-2 flex flex-wrap gap-2">{latestQuote.exclusions.map((item) => <span key={item} className="rounded-full bg-slate-100 px-2.5 py-1 text-[9px] text-slate-600">{item}</span>)}</div></div> : null}
                {latestQuote.paymentTerms ? <p className="sm:col-span-3"><span className="text-slate-400">Payment terms</span><br />{latestQuote.paymentTerms}</p> : null}
              </div>
            </Panel>
          ) : null}

          {record.negotiationOffers?.length ? (
            <Panel title="Negotiation History" subtitle="Every round in order, oldest first. The highlighted round is the agreed amount.">
              <div className="divide-y divide-slate-100">
                {record.quoteVersions?.[0] ? (
                  <div className="flex items-start justify-between gap-3 p-4 text-[10px]">
                    <div>
                      <p className="text-slate-700">Original quote · <span className="capitalize">partner</span> proposed {record.quoteVersions[0].currency} {(record.quoteVersions[0].serviceFee ?? record.quoteVersions[0].amount).toLocaleString()}</p>
                      <p className="mt-1 text-[9px] text-slate-400">{formatDateTime(record.quoteVersions[0].createdAt)}</p>
                    </div>
                  </div>
                ) : null}
                {record.negotiationOffers.map((offer) => {
                  const tone = offer.status === "accepted"
                    ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                    : offer.status === "declined"
                      ? "border-rose-200 bg-rose-50 text-rose-700"
                      : offer.status === "superseded"
                        ? "border-slate-200 bg-slate-100 text-slate-500"
                        : "border-amber-200 bg-amber-50 text-amber-700";
                  const statusLabel = offer.status === "accepted"
                    ? "Agreed · Final"
                    : offer.status === "declined"
                      ? "Declined"
                      : offer.status === "superseded"
                        ? "Superseded"
                        : "Awaiting response";
                  return (
                    <div key={offer._id || `${offer.round}-${offer.proposedBy}-${offer.createdAt}`} className={`flex items-start justify-between gap-3 p-4 text-[10px] ${offer.status === "accepted" ? "bg-emerald-50/50" : ""}`}>
                      <div>
                        <p className="text-slate-700">Round {offer.round} · <span className="capitalize">{offer.proposedBy}</span> proposed {offer.currency} {offer.amount.toLocaleString()}</p>
                        {offer.message ? <p className="mt-1 text-slate-500">{offer.message}</p> : null}
                        <p className="mt-1 text-[9px] text-slate-400">{formatDateTime(offer.createdAt)}</p>
                      </div>
                      <span className={`inline-flex shrink-0 rounded-full border px-2.5 py-1 text-[9px] uppercase tracking-[0.06em] ${tone}`}>{statusLabel}</span>
                    </div>
                  );
                })}
              </div>
            </Panel>
          ) : null}

          <Panel title={`${copy.short} Request`} subtitle={["payment_confirmed", "in_progress", "completed"].includes(record.status) ? "Payment is confirmed, so the connected client's direct contact details are available." : "Direct contact details unlock only after confirmed payment."}>
            <div className="grid grid-cols-1 gap-x-6 gap-y-4 p-5 text-[10px] sm:grid-cols-2 lg:grid-cols-3">
              <p><span className="text-slate-400">Client</span><br />{record.clientSnapshot.fullName}</p>
              {record.clientSnapshot.email ? <p><span className="text-slate-400">Email</span><br /><a className="break-all text-blue-600 hover:underline" href={`mailto:${record.clientSnapshot.email}`}>{record.clientSnapshot.email}</a></p> : null}
              {record.clientSnapshot.contactNumber ? <p><span className="text-slate-400">Phone</span><br /><a className="text-blue-600 hover:underline" href={`tel:${record.clientSnapshot.contactCode || ""}${record.clientSnapshot.contactNumber}`}>{[record.clientSnapshot.contactCode, record.clientSnapshot.contactNumber].filter(Boolean).join(" ")}</a></p> : null}
              <p><span className="text-slate-400">Nationality</span><br />{record.clientSnapshot.nationality || "—"}</p>
              <p><span className="text-slate-400">{isVisa ? "Visa type" : "Support type"}</span><br />{record.requestDetails.visaType || "—"}</p>
              <p><span className="text-slate-400">Origin</span><br />{record.requestDetails.originCountry || record.clientSnapshot.nationality || "—"}</p>
              <p><span className="text-slate-400">Destination</span><br />{[record.requestDetails.destinationCountry, record.requestDetails.destinationState].filter(Boolean).join(", ") || "—"}</p>
              <p><span className="text-slate-400">Travel date</span><br />{formatDate(record.requestDetails.travelDate)}</p>
              <p><span className="text-slate-400">People travelling</span><br />{record.requestDetails.travellers || "—"}</p>
              <p className="sm:col-span-2 lg:col-span-3"><span className="text-slate-400">Client note</span><br />{record.requestDetails.comments || "No additional note."}</p>
            </div>
          </Panel>
        </div>

        <aside data-tour="case-sidebar" className="space-y-4 xl:sticky xl:top-20 xl:z-10 xl:self-start">
          <Panel title="Case Snapshot">
            <div className="space-y-3 p-4 text-[10px]">
              <div className="flex items-center justify-between gap-3"><span className="text-slate-400">Status</span><StatusChip status={leadStatus} /></div>
              <div className="flex items-center justify-between gap-3"><span className="text-slate-400">Waiting on</span><span className="capitalize text-slate-700">{record.waitingOn}</span></div>
              <div className="flex items-center justify-between gap-3"><span className="text-slate-400">Quote versions</span><span className="text-slate-700">{record.quoteVersions?.length || 0}</span></div>
              <div className="flex items-center justify-between gap-3"><span className="text-slate-400">Negotiation rounds</span><span className="text-slate-700">{record.negotiationOffers?.length || 0}</span></div>
              <div className="flex items-center justify-between gap-3"><span className="text-slate-400">Created</span><span className="text-slate-700">{formatDate(record.createdAt)}</span></div>
              {record.quoteDueAt && ["accepted_awaiting_quote", "negotiating"].includes(record.status) ? (
                <div className="flex items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 p-2"><span className="text-amber-700">Quote due by</span><span className="text-amber-800">{formatDateTime(record.quoteDueAt)}</span></div>
              ) : null}
              <div className="rounded-lg border border-emerald-100 bg-emerald-50 p-3 text-[9px] leading-4 text-emerald-700"><ShieldCheck size={14} className="mb-1" />{["payment_confirmed", "in_progress", "completed"].includes(record.status) ? "Payment is confirmed. Direct contact is available, while documents and case updates should remain inside WONO for a complete record." : "Client contact details are protected until payment is confirmed."}</div>
              {["accepted_awaiting_quote", "quote_received", "negotiating", "quote_declined"].includes(record.status) ? (
                cancelling ? (
                  <div className="space-y-2 rounded-lg border border-rose-200 bg-rose-50 p-3">
                    <textarea value={cancelReason} onChange={(event) => setCancelReason(event.target.value)} placeholder="Why are you cancelling this case?" className="min-h-16 w-full rounded-md border border-rose-200 bg-white p-2 text-[10px] normal-case tracking-normal text-slate-800 outline-none focus:border-rose-400" />
                    <div className="flex justify-end gap-2">
                      <button type="button" onClick={() => { setCancelling(false); setCancelReason(""); }} className="rounded-md border border-slate-200 bg-white px-3 py-1.5 text-[9px] text-slate-600">Back</button>
                      <button type="button" disabled={submittingCancel} onClick={() => void cancelCase()} className="rounded-md bg-rose-600 px-3 py-1.5 text-[9px] text-white disabled:opacity-50">{submittingCancel ? "Cancelling..." : "Confirm Cancel"}</button>
                    </div>
                  </div>
                ) : (
                  <button type="button" onClick={() => setCancelling(true)} className="w-full rounded-lg border border-rose-200 bg-white px-3 py-2 text-[10px] text-rose-600 hover:bg-rose-50">Cancel This Case</button>
                )
              ) : null}
            </div>
          </Panel>

          <Panel title="Case Activity" subtitle="A chronological record of every important action.">
            <div className="max-h-[560px] overflow-y-auto overscroll-contain p-4 xl:max-h-[calc(100vh-500px)] xl:min-h-[220px] xl:[scrollbar-gutter:stable]">
              {timeline.length ? (
                <div className="space-y-0">
                  {timeline.map((event, index) => (
                    <div key={event._id || `${event.event}-${event.createdAt}`} className="relative flex gap-3 pb-5 last:pb-0">
                      {index < timeline.length - 1 ? <span className="absolute left-[7px] top-4 h-full w-px bg-slate-200" /> : null}
                      <span className="relative z-10 mt-1 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border border-blue-200 bg-blue-50 text-blue-600"><Circle size={6} fill="currentColor" /></span>
                      <div><p className="text-[9px] leading-4 text-slate-700">{event.message}</p><p className="mt-0.5 text-[8px] capitalize text-slate-400">{event.actor} · {formatDate(event.createdAt)}</p></div>
                    </div>
                  ))}
                </div>
              ) : <div className="py-8 text-center"><FolderOpen size={22} className="mx-auto text-slate-300" /><p className="mt-2 text-[9px] text-slate-400">No activity recorded yet.</p></div>}
            </div>
          </Panel>
        </aside>
      </div>
    </div>
  );
};

export default VisaSupportCasePage;
