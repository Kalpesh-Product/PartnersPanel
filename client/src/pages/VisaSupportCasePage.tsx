import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  Check,
  CheckCircle2,
  Circle,
  Clock3,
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
import {
  VISA_CASE_STATUS_LABELS,
  visaCaseStatusTone,
  type VisaCase,
} from "../types/visaCase";

const CASE_STEPS = [
  { label: "Lead Received", icon: UserRound },
  { label: "Review & Accept", icon: CheckCircle2 },
  { label: "Prepare Quote", icon: FileCheck2 },
  { label: "Client Review", icon: Clock3 },
  { label: "Payment", icon: WalletCards },
];

const statusStep = (status: string) => {
  if (["payment_confirmed", "in_progress", "completed"].includes(status)) return 4;
  if (["quote_accepted", "payment_pending"].includes(status)) return 4;
  if (["quote_received", "negotiating", "quote_declined"].includes(status)) return 3;
  if (status === "accepted_awaiting_quote") return 2;
  if (["awaiting_partner", "partner_declined", "quote_response_expired"].includes(status)) return 1;
  return 0;
};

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

const Panel = ({ title, subtitle, children }: { title: string; subtitle?: string; children: React.ReactNode }) => (
  <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
    <div className="border-b border-slate-100 px-5 py-4">
      <h2 className="text-[11px] uppercase tracking-[0.08em] text-[#1E3D73]">{title}</h2>
      {subtitle ? <p className="mt-1 text-[10px] leading-4 text-slate-500">{subtitle}</p> : null}
    </div>
    {children}
  </section>
);

const VisaSupportCasePage = () => {
  const { caseRef = "" } = useParams();
  const navigate = useNavigate();
  const [record, setRecord] = useState<VisaCase | null>(null);
  const [loading, setLoading] = useState(true);
  const [cancelling, setCancelling] = useState(false);
  const [cancelReason, setCancelReason] = useState("");
  const [submittingCancel, setSubmittingCancel] = useState(false);

  useEffect(() => {
    let active = true;
    api.get(`/partners/me/cases/${caseRef}`)
      .then(({ data }) => {
        if (active) setRecord(data?.data || null);
      })
      .catch((error) => {
        if (active) toast.error(getErrorMessage(error, "Could not load this Visa Support case."));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [caseRef]);

  useEffect(() => {
    if (record && ["payment_confirmed", "in_progress", "completed"].includes(record.status)) {
      navigate(`/services/visaPartner/applications/${record.caseRef}`, { replace: true });
    }
  }, [navigate, record]);

  const currentStep = record ? statusStep(record.status) : 0;
  const latestQuote = record?.quoteVersions?.at(-1);
  const timeline = useMemo(
    () => [...(record?.timeline || [])].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()),
    [record?.timeline],
  );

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

  if (loading) {
    return <div className="flex min-h-[420px] items-center justify-center text-[11px] text-slate-500">Loading Visa Support case...</div>;
  }
  if (!record) {
    return <div className="rounded-xl border border-slate-200 bg-white p-8 text-center"><p className="text-sm text-slate-700">Visa Support case not found.</p><button type="button" onClick={() => navigate("/services/visaPartner/leads")} className="mt-4 rounded-lg bg-blue-600 px-4 py-2 text-[11px] text-white">Return to leads</button></div>;
  }

  const nextAction = record.status === "awaiting_partner"
    ? `Accept or decline this lead${record.partnerResponseDueAt ? ` before ${formatDateTime(record.partnerResponseDueAt)}` : ""}.`
    : record.status === "accepted_awaiting_quote"
    ? `Prepare and send the commercial quote${record.quoteDueAt ? ` before ${formatDateTime(record.quoteDueAt)}` : ""}.`
    : record.status === "quote_received"
      ? "The quote is with the client. Wait for their approval, revision request, or decline response."
      : record.status === "negotiating"
        ? `Review the client response and submit a revised quote${record.quoteDueAt ? ` before ${formatDateTime(record.quoteDueAt)}` : ""}.`
        : record.status === "quote_response_expired"
          ? "The quote submission window expired. The client may now choose another partner."
          : record.status === "payment_pending"
            ? "The quote is approved. Wait for the client payment confirmation."
            : ["payment_confirmed", "in_progress"].includes(record.status)
              ? "Payment is complete. Continue fulfilment from the separate Visa Applications workspace."
              : "Review the current case stage and complete the outstanding action.";

  return (
    <div className="flex flex-col gap-4 font-pmedium">
      <header className="rounded-xl border border-slate-200 bg-white px-5 py-4 shadow-sm">
        <div className="flex flex-col gap-5 xl:flex-row xl:items-center xl:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2"><h1 className="text-[20px] uppercase tracking-tight text-[#1E3D73]">{record.caseRef}</h1><StatusChip status={record.status} /></div>
            <p className="mt-1 text-[10px] text-slate-500">{record.clientSnapshot.fullName} · {record.requestDetails.visaType || "Visa Support"} · {[record.requestDetails.destinationCountry, record.requestDetails.destinationState].filter(Boolean).join(", ") || "Destination pending"}</p>
          </div>

          <div className="min-w-0 xl:w-[68%]">
            <p className="mb-2 text-right text-[8px] uppercase tracking-[0.12em] text-slate-400">Case progress</p>
            <div className="overflow-x-auto pb-1">
              <div className="flex min-w-[690px] items-start">
                {CASE_STEPS.map(({ label, icon: Icon }, index) => {
                  const complete = index < currentStep;
                  const active = index === currentStep;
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

      <section className="flex items-start gap-3 rounded-xl border border-blue-100 bg-blue-50 px-4 py-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-blue-600 text-white"><Send size={16} /></span>
        <div><p className="text-[10px] uppercase tracking-[0.08em] text-blue-600">Next action</p><p className="mt-1 text-[11px] leading-5 text-slate-700">{nextAction}</p></div>
      </section>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_330px]">
        <div className="space-y-4">
          {record.status === "accepted_awaiting_quote" || record.status === "negotiating" ? (
            <PartnerQuoteComposer<VisaCase> caseRef={record.caseRef} onSubmitted={setRecord} />
          ) : null}

          {["payment_confirmed", "in_progress"].includes(record.status) ? (
            <Panel title="Payment Completed" subtitle="The commercial lead is complete. Visa processing now continues in the dedicated Applications workspace.">
              <div className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
                <div><p className="text-[11px] text-slate-800">This case is available under Visa Applications.</p><p className="mt-1 text-[9px] leading-4 text-slate-500">Start applicant forms, track embassy references, appointments and processing stages from there.</p></div>
                <button type="button" onClick={() => navigate(`/services/visaPartner/applications/${record.caseRef}`)} className="inline-flex shrink-0 items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-[10px] text-white hover:bg-blue-700"><Plane size={14} /> Open Visa Applications</button>
              </div>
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

          <Panel title="Visa Support Request" subtitle="Client information shared for this case. Direct email and phone details remain private.">
            <div className="grid grid-cols-1 gap-x-6 gap-y-4 p-5 text-[10px] sm:grid-cols-2 lg:grid-cols-3">
              <p><span className="text-slate-400">Client</span><br />{record.clientSnapshot.fullName}</p>
              <p><span className="text-slate-400">Nationality</span><br />{record.clientSnapshot.nationality || "—"}</p>
              <p><span className="text-slate-400">Visa type</span><br />{record.requestDetails.visaType || "—"}</p>
              <p><span className="text-slate-400">Origin</span><br />{record.requestDetails.originCountry || record.clientSnapshot.nationality || "—"}</p>
              <p><span className="text-slate-400">Destination</span><br />{[record.requestDetails.destinationCountry, record.requestDetails.destinationState].filter(Boolean).join(", ") || "—"}</p>
              <p><span className="text-slate-400">Travel date</span><br />{formatDate(record.requestDetails.travelDate)}</p>
              <p><span className="text-slate-400">People travelling</span><br />{record.requestDetails.travellers || "—"}</p>
              <p className="sm:col-span-2 lg:col-span-3"><span className="text-slate-400">Client note</span><br />{record.requestDetails.comments || "No additional note."}</p>
            </div>
          </Panel>
        </div>

        <aside className="space-y-4">
          <Panel title="Case Snapshot">
            <div className="space-y-3 p-4 text-[10px]">
              <div className="flex items-center justify-between gap-3"><span className="text-slate-400">Status</span><StatusChip status={record.status} /></div>
              <div className="flex items-center justify-between gap-3"><span className="text-slate-400">Waiting on</span><span className="capitalize text-slate-700">{record.waitingOn}</span></div>
              <div className="flex items-center justify-between gap-3"><span className="text-slate-400">Quote versions</span><span className="text-slate-700">{record.quoteVersions?.length || 0}</span></div>
              <div className="flex items-center justify-between gap-3"><span className="text-slate-400">Created</span><span className="text-slate-700">{formatDate(record.createdAt)}</span></div>
              {record.quoteDueAt && ["accepted_awaiting_quote", "negotiating"].includes(record.status) ? (
                <div className="flex items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 p-2"><span className="text-amber-700">Quote due by</span><span className="text-amber-800">{formatDateTime(record.quoteDueAt)}</span></div>
              ) : null}
              <div className="rounded-lg border border-emerald-100 bg-emerald-50 p-3 text-[9px] leading-4 text-emerald-700"><ShieldCheck size={14} className="mb-1" />Client contact details are protected. All communication and uploads should remain inside WONO.</div>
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
            <div className="max-h-[560px] overflow-y-auto p-4">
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
