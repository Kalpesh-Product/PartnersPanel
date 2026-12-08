import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Check, ClipboardList, Clock3, Eye, Inbox, Plane, X } from "lucide-react";
import { toast } from "sonner";
import api from "../lib/axios";
import { getErrorMessage } from "../lib/getErrorMessage";
import SupportDataTable, { type SupportColumn } from "../components/support/SupportDataTable";
import ModuleHeader from "../components/support/ModuleHeader";
import MetricCardGrid, { type MetricCard } from "../components/support/MetricCardGrid";
import { type VisaCase } from "../types/visaCase";

const STATUS_LABELS: Record<string, string> = {
  awaiting_partner: "Awaiting review",
  accepted_awaiting_quote: "Accepted · quote due",
  partner_declined: "Declined",
  partner_response_expired: "Response expired",
  quote_received: "Quote submitted",
  negotiating: "Negotiation",
  quote_accepted: "Client approved",
  payment_pending: "Payment pending",
  payment_confirmed: "Payment confirmed",
  in_progress: "In progress",
  completed: "Completed",
  cancelled: "Cancelled",
};

const leadStatus = (status: string) => ["payment_confirmed", "in_progress", "completed"].includes(status) ? "completed" : status;

const statusTone = (status: string) => {
  if (["completed", "payment_confirmed", "quote_accepted"].includes(status)) return "border-emerald-200 bg-emerald-50 text-emerald-700";
  if (["partner_declined", "partner_response_expired", "cancelled"].includes(status)) return "border-rose-200 bg-rose-50 text-rose-700";
  if (["awaiting_partner", "payment_pending"].includes(status)) return "border-amber-200 bg-amber-50 text-amber-700";
  return "border-blue-200 bg-blue-50 text-blue-700";
};

const StatusChip = ({ status }: { status: string }) => (
  <span className={`inline-flex rounded-full border px-2.5 py-1 text-[9px] font-pmedium uppercase tracking-[0.06em] ${statusTone(status)}`}>
    {STATUS_LABELS[status] || status.replaceAll("_", " ")}
  </span>
);

const useTicking = () => {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);
  return now;
};

const ResponseCountdown = ({ dueAt }: { dueAt?: string | null }) => {
  const now = useTicking();
  if (!dueAt) return null;
  const remaining = now ? new Date(dueAt).getTime() - now : 0;
  const hours = Math.max(0, Math.floor(remaining / 3_600_000));
  const minutes = Math.max(0, Math.floor((remaining % 3_600_000) / 60_000));
  return <p className="mt-2 text-[10px] text-amber-700">{now === 0 ? "Calculating response time…" : remaining > 0 ? `${hours}h ${minutes}m left to respond` : "Response window ended"}</p>;
};

const ExpiresInChip = ({ dueAt }: { dueAt?: string | null }) => {
  const now = useTicking();
  if (!dueAt) return <span className="text-slate-400">-</span>;
  const remaining = new Date(dueAt).getTime() - now;
  if (remaining <= 0) return <span className="text-rose-600">Expired</span>;
  const hours = Math.floor(remaining / 3_600_000);
  const minutes = Math.floor((remaining % 3_600_000) / 60_000);
  return <span className="text-amber-600">{hours}h {minutes}m</span>;
};

const VisaSupportLeadsPage = () => {
  const navigate = useNavigate();
  const [rows, setRows] = useState<VisaCase[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("all");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);
  const [total, setTotal] = useState(0);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [selected, setSelected] = useState<VisaCase | null>(null);
  const [declineReason, setDeclineReason] = useState("");
  const [submitting, setSubmitting] = useState(false);

  // Debounce the search box before it hits the server, so every keystroke
  // doesn't fire a request; also jump back to page 1 for the new filter.
  useEffect(() => {
    const timer = window.setTimeout(() => { setSearch(searchInput.trim()); setPage(1); }, 350);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const load = useCallback((showSpinner: boolean) => {
    if (showSpinner) setLoading(true);
    // "Completed" in this page's filter is a display bucket that also covers
    // payment_confirmed/in_progress (see leadStatus below), so ask the server
    // for all three rather than the literal "completed" status alone.
    const statusQuery = status === "completed" ? "payment_confirmed,in_progress,completed" : status !== "all" ? status : undefined;
    api.get("/partners/me/cases", {
      params: { service: "visaPartner", page, limit: pageSize, status: statusQuery, search: search || undefined },
    })
      .then(({ data }) => {
        setRows(Array.isArray(data?.data) ? data.data : []);
        setTotal(Number(data?.total) || 0);
        setCounts(data?.counts && typeof data.counts === "object" ? data.counts : {});
      })
      .catch((error) => {
        if (showSpinner) toast.error(getErrorMessage(error, "Could not load Visa Support leads."));
      })
      .finally(() => setLoading(false));
  }, [page, pageSize, status, search]);

  useEffect(() => {
    load(true);
    // Poll for status/negotiation changes instead of requiring a manual
    // page refresh; skip ticks while the tab is hidden to avoid wasted calls.
    const timer = window.setInterval(() => { if (document.visibilityState === "visible") load(false); }, 20_000);
    const onVisible = () => { if (document.visibilityState === "visible") load(false); };
    document.addEventListener("visibilitychange", onVisible);
    return () => { window.clearInterval(timer); document.removeEventListener("visibilitychange", onVisible); };
  }, [load]);

  // Status-bucket totals come from the server's full-set counts, not just the
  // current page, so they stay accurate while only one page is loaded.
  const countFor = (statuses: string[]) => statuses.reduce((sum, key) => sum + (counts[key] || 0), 0);
  const totalLeads = Object.values(counts).reduce((sum, value) => sum + value, 0);
  const pending = countFor(["awaiting_partner"]);
  const accepted = totalLeads - countFor(["awaiting_partner", "partner_declined", "partner_response_expired", "cancelled"]);
  const active = countFor(["quote_received", "negotiating", "quote_accepted", "payment_pending"]);

  const decide = async (decision: "accepted" | "declined") => {
    if (!selected) return;
    if (decision === "declined" && !declineReason.trim()) {
      toast.error("Add a reason before declining this lead.");
      return;
    }
    setSubmitting(true);
    try {
      const { data } = await api.post(`/partners/me/cases/${selected.caseRef}/decision`, {
        decision,
        reason: decision === "declined" ? declineReason.trim() : "",
      });
      setDeclineReason("");
      if (decision === "accepted") {
        toast.success("Lead accepted. Opening the case workspace.");
        setSelected(null);
        navigate(`/services/visaPartner/leads/${data.data.caseRef}`);
      } else {
        setSelected(data.data);
        load(false);
        toast.success("Lead declined.");
      }
    } catch (error) {
      toast.error(getErrorMessage(error, "Could not update this lead."));
    } finally {
      setSubmitting(false);
    }
  };

  const columns: SupportColumn<VisaCase>[] = [
    { key: "case", header: "Case", render: (row) => <span className="font-pmedium text-[#1E3D73]">{row.caseRef}</span> },
    { key: "client", header: "Client", render: (row) => <div><p className="text-slate-900">{row.clientSnapshot.fullName}</p><p className="mt-0.5 text-[10px] text-slate-400">{row.clientSnapshot.nationality || "Nationality not added"}</p></div> },
    { key: "destination", header: "Destination", render: (row) => [row.requestDetails.destinationCountry, row.requestDetails.destinationState].filter(Boolean).join(" · ") || "—" },
    { key: "visa", header: "Visa Type", render: (row) => row.requestDetails.visaType || "—" },
    { key: "date", header: "Received", render: (row) => new Intl.DateTimeFormat("en", { day: "2-digit", month: "short", year: "numeric" }).format(new Date(row.createdAt)) },
    { key: "status", header: "Status", render: (row) => <StatusChip status={leadStatus(row.status)} /> },
    {
      key: "expires",
      header: "Expires In",
      render: (row) => {
        if (row.status === "awaiting_partner") return <ExpiresInChip dueAt={row.partnerResponseDueAt} />;
        if (["accepted_awaiting_quote", "negotiating"].includes(row.status)) return <ExpiresInChip dueAt={row.quoteDueAt} />;
        return <span className="text-slate-400">-</span>;
      },
    },
  ];

  const cards: MetricCard[] = [
    { label: "Lead History", value: totalLeads, note: "Every assigned Visa Support lead", icon: Inbox, tone: "bg-blue-50 text-blue-700" },
    { label: "Awaiting Review", value: pending, note: pending ? "Needs your decision" : "Inbox is clear", icon: Clock3, tone: "bg-amber-50 text-amber-600", accent: "border-l-4 border-l-amber-500", labelTone: "text-amber-600" },
    { label: "Accepted Leads", value: accepted, note: "Accepted before payment", icon: Check, tone: "bg-emerald-50 text-emerald-600", accent: "border-l-4 border-l-emerald-500", labelTone: "text-emerald-600" },
    { label: "Quote to Payment", value: active, note: "Active commercial stages", icon: Plane, tone: "bg-violet-50 text-violet-600", accent: "border-l-4 border-l-violet-500", labelTone: "text-violet-600" },
  ];

  return (
    <div className="flex flex-col gap-4 font-pmedium">
      <ModuleHeader
        icon={ClipboardList}
        title="Visa Support Leads"
        subtitle="Review client requests shared from WONO Nomads, accept suitable cases, and progress them to quotation."
      />

      <MetricCardGrid cards={cards} />

      <SupportDataTable
        columns={columns}
        rows={rows}
        rowKey={(row) => row._id}
        loading={loading}
        searchValue={searchInput}
        onSearchChange={setSearchInput}
        searchPlaceholder="Search case, client, destination or visa type..."
        serverPagination={{ page, pageSize, total, onPageChange: setPage, onPageSizeChange: (size) => { setPageSize(size); setPage(1); } }}
        filters={(
          <select value={status} onChange={(event) => { setStatus(event.target.value); setPage(1); }} className="h-10 rounded-lg border border-slate-200 bg-white px-3 text-[11px] text-slate-600 outline-none focus:border-blue-500">
            <option value="all">All lead statuses</option><option value="awaiting_partner">Awaiting review</option><option value="accepted_awaiting_quote">Accepted · quote due</option><option value="quote_received">Quote submitted</option><option value="negotiating">Negotiation</option><option value="quote_accepted">Client approved</option><option value="payment_pending">Payment pending</option><option value="completed">Completed</option><option value="partner_declined">Declined</option><option value="partner_response_expired">Response expired</option>
          </select>
        )}
        emptyIcon={Inbox}
        emptyText="No Visa Support leads match the current filters."
        actions={(row) => <button type="button" onClick={() => { if (["awaiting_partner", "partner_declined", "partner_response_expired"].includes(row.status)) { setSelected(row); setDeclineReason(""); } else { navigate(`/services/visaPartner/leads/${row.caseRef}`); } }} className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-50 text-blue-600 hover:bg-blue-100" aria-label={`${row.status === "awaiting_partner" ? "Review" : "Open"} ${row.caseRef}`}><Eye size={15} /></button>}
      />

      {selected ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-4" role="dialog" aria-modal="true" aria-label={`Visa Support case ${selected.caseRef}`}>
          <div className="max-h-[88vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white shadow-2xl">
            <div className="flex items-start justify-between border-b border-slate-100 px-6 py-5"><div><p className="text-[10px] uppercase tracking-widest text-blue-600">Visa Support Lead</p><h2 className="mt-1 text-lg text-slate-900">{selected.caseRef}</h2><div className="mt-2"><StatusChip status={leadStatus(selected.status)} /></div></div><button type="button" onClick={() => setSelected(null)} className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-100 text-slate-500"><X size={17} /></button></div>
            <div className="space-y-5 px-6 py-5">
              <section><h3 className="text-[10px] uppercase tracking-widest text-[#1E3D73]">Destination and request</h3><div className="mt-3 rounded-xl border border-blue-100 bg-blue-50/60 p-4"><p className="text-[9px] uppercase tracking-wider text-blue-600">Destination</p><p className="mt-1 text-[15px] text-[#1E3D73]">{[selected.requestDetails.destinationCountry, selected.requestDetails.destinationState].filter(Boolean).join(" · ") || "Destination not added"}</p><div className="mt-4 grid grid-cols-1 gap-3 text-[11px] sm:grid-cols-3"><p><span className="text-blue-700/60">Visa type</span><br />{selected.requestDetails.visaType || "—"}</p><p><span className="text-blue-700/60">Travelling from</span><br />{selected.requestDetails.originCountry || selected.clientSnapshot.nationality || "—"}</p><p><span className="text-blue-700/60">Travel date</span><br />{selected.requestDetails.travelDate ? new Intl.DateTimeFormat("en", { day: "2-digit", month: "short", year: "numeric" }).format(new Date(selected.requestDetails.travelDate)) : "—"}</p></div><p className="mt-4 border-t border-blue-100 pt-3 text-[11px]"><span className="text-blue-700/60">Client note</span><br />{selected.requestDetails.comments || "No additional note."}</p></div></section>
              <section><h3 className="text-[10px] uppercase tracking-widest text-[#1E3D73]">Traveller summary</h3><div className="mt-3 grid grid-cols-1 gap-3 rounded-xl bg-slate-50 p-4 text-[11px] sm:grid-cols-3"><p><span className="text-slate-400">Primary traveller</span><br />{selected.clientSnapshot.fullName}</p><p><span className="text-slate-400">Nationality</span><br />{selected.clientSnapshot.nationality || "—"}</p><p><span className="text-slate-400">People travelling</span><br />{selected.requestDetails.travellers || "—"}</p></div></section>
              {selected.status === "awaiting_partner" ? <section className="rounded-xl border border-amber-100 bg-amber-50/50 p-4"><p className="text-[11px] text-slate-700">Accept to begin preparing a quote, or enter a clear reason if this request is outside your coverage.</p><ResponseCountdown dueAt={selected.partnerResponseDueAt} /><textarea value={declineReason} onChange={(event) => setDeclineReason(event.target.value)} placeholder="Reason for declining (required only when declining)" className="mt-3 min-h-20 w-full rounded-lg border border-slate-200 bg-white p-3 text-[11px] outline-none focus:border-blue-500" /><div className="mt-3 flex justify-end gap-2"><button type="button" disabled={submitting} onClick={() => void decide("declined")} className="rounded-lg border border-rose-200 bg-white px-4 py-2 text-[11px] text-rose-600 disabled:opacity-50">Decline</button><button type="button" disabled={submitting} onClick={() => void decide("accepted")} className="rounded-lg bg-blue-600 px-4 py-2 text-[11px] text-white disabled:opacity-50">Accept Lead</button></div></section> : null}
              {selected.status === "partner_response_expired" ? <section className="rounded-xl border border-rose-100 bg-rose-50 p-4 text-[11px] leading-5 text-rose-700">The response window for this assignment ended. The client can now select another available partner, so this lead can no longer be accepted or declined.</section> : null}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
};

export default VisaSupportLeadsPage;
