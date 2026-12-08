import { useEffect, useMemo, useState } from "react";
import { CheckCircle2, Clock3, ExternalLink, FileCheck2, Plane, Send, UserRound } from "lucide-react";
import { useNavigate, useParams } from "react-router-dom";
import { toast } from "sonner";
import MetricCardGrid, { type MetricCard } from "../components/support/MetricCardGrid";
import CaseDocumentRequestsPanel from "../components/visa/CaseDocumentRequestsPanel";
import VisaApplicantWorkspaceForm, { type VisaApplicationTabId } from "../components/visa/VisaApplicantWorkspaceForm";
import api from "../lib/axios";
import { getErrorMessage } from "../lib/getErrorMessage";
import {
  type VisaApplication,
  type VisaApplicationStatus,
  type VisaCase,
} from "../types/visaCase";

const APPLICATION_TRANSITIONS: Record<VisaApplicationStatus, VisaApplicationStatus[]> = {
  intake_pending: ["documents_pending", "documents_under_review", "ready_to_submit", "withdrawn"],
  documents_pending: ["documents_under_review", "additional_documents_required", "withdrawn"],
  documents_under_review: ["documents_pending", "ready_to_submit", "additional_documents_required", "withdrawn"],
  ready_to_submit: ["appointment_scheduled", "submitted", "withdrawn"],
  appointment_scheduled: ["submitted", "ready_to_submit", "withdrawn"],
  submitted: ["under_review", "additional_documents_required", "approved", "rejected", "withdrawn"],
  under_review: ["additional_documents_required", "approved", "rejected", "withdrawn"],
  additional_documents_required: ["documents_pending", "documents_under_review", "submitted", "under_review", "withdrawn"],
  approved: ["completed"],
  rejected: ["completed"],
  withdrawn: [],
  completed: [],
};

const formatDate = (value?: string | null) => {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("en", { day: "2-digit", month: "short", year: "numeric" }).format(date);
};

const Panel = ({ title, subtitle, children }: { title: string; subtitle?: string; children: React.ReactNode }) => (
  <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
    <div className="border-b border-slate-100 px-5 py-4">
      <h2 className="text-[11px] uppercase tracking-[0.08em] text-[#1E3D73]">{title}</h2>
      {subtitle ? <p className="mt-1 text-[10px] leading-4 text-slate-500">{subtitle}</p> : null}
    </div>
    {children}
  </section>
);

const VisaApplicationWorkspacePage = () => {
  const { caseRef = "" } = useParams();
  const navigate = useNavigate();
  const [record, setRecord] = useState<VisaCase | null>(null);
  const [loading, setLoading] = useState(true);
  const [savingRef, setSavingRef] = useState("");
  const [progressMessage, setProgressMessage] = useState("");
  const [postingProgress, setPostingProgress] = useState(false);
  const [completing, setCompleting] = useState(false);
  const [activeApplicationTabs, setActiveApplicationTabs] = useState<Record<string, VisaApplicationTabId>>({});

  useEffect(() => {
    let active = true;
    api.get(`/partners/me/cases/${caseRef}`)
      .then(({ data }) => {
        if (active) setRecord(data?.data || null);
      })
      .catch((error) => {
        if (active) toast.error(getErrorMessage(error, "Could not load this Visa application case."));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [caseRef]);

  const applications = record?.visaApplications || [];
  const completedApplications = applications.filter((application) => application.status === "completed").length;
  const submittedApplications = applications.filter((application) => ["submitted", "under_review", "approved", "rejected", "completed"].includes(application.status)).length;
  const pendingDocuments = record?.documentRequests?.filter((document) => ["requested", "reupload_requested"].includes(document.status)).length || 0;
  const submittedIntakes = applications.filter((application) => application.clientIntake?.status === "submitted").length;
  const totalApplicants = Math.max(1, Number(record?.requestDetails.travellers) || 1);
  const activeApplications = applications.filter((application) => !["completed", "withdrawn"].includes(application.status)).length;
  const formsAwaitingClient = Math.max(0, totalApplicants - submittedIntakes);
  const applicationMetrics: MetricCard[] = [
    {
      label: "Travellers",
      value: totalApplicants,
      note: `${submittedIntakes} of ${totalApplicants} forms received`,
      icon: UserRound,
      tone: "bg-blue-50 text-blue-600",
      accent: "border-l-4 border-l-blue-500",
      labelTone: "text-blue-600",
    },
    {
      label: "Applications Started",
      value: applications.length,
      note: formsAwaitingClient ? `${formsAwaitingClient} waiting on client details` : "All traveller forms received",
      icon: Plane,
      tone: "bg-violet-50 text-violet-600",
      accent: "border-l-4 border-l-violet-500",
      labelTone: "text-violet-600",
    },
    {
      label: "Submitted to Authority",
      value: submittedApplications,
      note: submittedApplications ? "Official processing has started" : "No authority submissions yet",
      icon: Send,
      tone: "bg-amber-50 text-amber-600",
      accent: "border-l-4 border-l-amber-500",
      labelTone: "text-amber-600",
    },
    {
      label: "Completed",
      value: completedApplications,
      note: activeApplications ? `${activeApplications} application${activeApplications === 1 ? "" : "s"} still active` : "No active applications remaining",
      icon: CheckCircle2,
      tone: "bg-emerald-50 text-emerald-600",
      accent: "border-l-4 border-l-emerald-500",
      labelTone: "text-emerald-600",
    },
  ];
  const paymentEvent = useMemo(
    () => [...(record?.timeline || [])].reverse().find((event) => event.event === "payment_confirmed"),
    [record?.timeline],
  );
  const invoiceUrl = String(paymentEvent?.metadata?.invoiceUrl || paymentEvent?.metadata?.invoicePdfUrl || "");

  const activity = useMemo(
    () => [...(record?.timeline || [])]
      .filter((event) => event.event.includes("application") || event.event === "progress_update" || event.event === "case_completed")
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()),
    [record?.timeline],
  );

  const applyCaseResult = (next: VisaCase) => {
    setRecord((current) => ({ ...next, visaApplications: next.visaApplications ?? current?.visaApplications }));
  };

  const saveApplication = async (application: VisaApplication, payload: Record<string, unknown>) => {
    setSavingRef(application.applicationRef);
    try {
      const { data } = await api.patch(`/partners/me/visa-applications/${application.applicationRef}`, payload);
      applyCaseResult(data.data);
      toast.success(`${application.applicationRef} updated.`);
    } catch (error) {
      toast.error(getErrorMessage(error, "Could not update this Visa application."));
    } finally {
      setSavingRef("");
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
      toast.success("Application update posted.");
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
      toast.success("Visa Support case completed.");
    } catch (error) {
      toast.error(getErrorMessage(error, "Complete or withdraw every applicant before closing the case."));
    } finally {
      setCompleting(false);
    }
  };

  if (loading) return <div className="flex min-h-[420px] items-center justify-center text-[11px] text-slate-500">Loading Visa applications...</div>;
  if (!record) return <div className="rounded-xl border border-slate-200 bg-white p-8 text-center"><p className="text-sm text-slate-700">Visa application case not found.</p><button type="button" onClick={() => navigate("/services/visaPartner/applications")} className="mt-4 rounded-lg bg-blue-600 px-4 py-2 text-[11px] text-white">Return to Visa Applications</button></div>;

  return (
    <div className="flex flex-col gap-4 font-pmedium">
      <header data-tour="case-header" className="rounded-xl border border-slate-200 bg-white px-5 py-4 shadow-sm">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div><div className="flex flex-wrap items-center gap-2"><h1 data-page-title className="text-[20px] uppercase tracking-tight text-[#1E3D73]">{record.caseRef}</h1><span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[9px] uppercase tracking-[0.06em] text-emerald-700">Payment completed</span></div><p className="mt-1 text-[10px] text-slate-500">{record.clientSnapshot.fullName} · {record.requestDetails.visaType || "Visa Support"} · {[record.requestDetails.destinationCountry, record.requestDetails.destinationState].filter(Boolean).join(", ") || "Destination pending"}</p></div>
          <div className="flex flex-col items-start gap-2 sm:items-end">
            <p className="text-[9px] text-slate-400">Travel date: <span className="text-slate-700">{formatDate(record.requestDetails.travelDate)}</span></p>
            {invoiceUrl ? <a href={invoiceUrl} target="_blank" rel="noreferrer" className="inline-flex min-h-9 items-center justify-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 text-[10px] text-emerald-700 hover:bg-emerald-100"><ExternalLink size={12} /> View payment invoice</a> : null}
          </div>
        </div>
      </header>

      <MetricCardGrid cards={applicationMetrics} />

      {!applications.length || submittedIntakes < applications.length ? (
        <section className="rounded-xl border border-blue-200 bg-blue-50 p-5">
          <div className="flex items-start gap-3"><span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-blue-600 text-white"><Clock3 size={18} /></span><div><h2 className="text-[12px] text-[#1E3D73]">Waiting for client application details</h2><p className="mt-1 max-w-2xl text-[10px] leading-5 text-blue-800/70">{applications.length ? `${applications.length - submittedIntakes} of ${applications.length} traveller forms still need to be submitted by the client. ` : "The client has not opened the traveller forms yet. "}Submitted information appears below for review; you do not recreate or complete the client form.</p></div></div>
        </section>
      ) : null}

      <div data-tour="application-workspace" className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_310px]">
        <div className="space-y-4">
          {applications.map((application, applicationIndex) => {
            const intakeReady = ["submitted", "changes_requested"].includes(application.clientIntake?.status || "draft");
            if (!intakeReady) {
              return (
                <section key={application.applicationRef} className="rounded-xl border border-slate-200 bg-white p-5">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div><div className="flex flex-wrap items-center gap-2"><h2 className="text-[13px] text-[#1E3D73]">Traveller {application.applicantIndex}</h2><span className="text-[9px] text-slate-400">{application.applicationRef}</span></div><p className="mt-1 text-[10px] text-slate-500">Application form not submitted by the client yet.</p></div>
                    <span className="inline-flex self-start rounded-full border border-amber-200 bg-amber-50 px-3 py-1.5 text-[9px] text-amber-700">Waiting for client</span>
                  </div>
                </section>
              );
            }
            const nextStatuses = APPLICATION_TRANSITIONS[application.status];
            const applicationDocuments = (record.documentRequests || []).filter((document) => document.applicationRef ? document.applicationRef === application.applicationRef : applicationIndex === 0);
            return (
              <VisaApplicantWorkspaceForm
                key={`${application.applicationRef}-${application.updatedAt || "draft"}`}
                application={application}
                nextStatuses={nextStatuses}
                saving={savingRef === application.applicationRef}
                activeTab={activeApplicationTabs[application.applicationRef] || "identity"}
                onActiveTabChange={(tab) => setActiveApplicationTabs((current) => ({ ...current, [application.applicationRef]: tab }))}
                onSave={(payload) => saveApplication(application, payload)}
                documentsPanel={<CaseDocumentRequestsPanel record={record} documents={applicationDocuments} reviewOnly onUpdate={applyCaseResult} />}
              />
            );
          })}

          {applications.length ? <Panel title="Client Progress Update" subtitle="Post a general update that applies to the full Visa Support case."><div className="p-5"><textarea value={progressMessage} onChange={(event) => setProgressMessage(event.target.value)} placeholder="Example: All applicant documents have been reviewed and the appointment is confirmed." className="min-h-24 w-full rounded-lg border border-slate-200 p-3 text-[10px] text-slate-700 outline-none focus:border-blue-500" /><div className="mt-3 flex flex-wrap justify-end gap-2"><button type="button" disabled={postingProgress} onClick={() => void postProgress()} className="rounded-lg border border-blue-200 bg-white px-4 py-2.5 text-[10px] text-blue-600 hover:bg-blue-50 disabled:opacity-50">{postingProgress ? "Posting..." : "Post Update"}</button><button type="button" disabled={completing} onClick={() => void completeCase()} className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-[10px] text-white hover:bg-emerald-700 disabled:opacity-50"><CheckCircle2 size={14} /> {completing ? "Completing..." : "Complete Case"}</button></div></div></Panel> : null}
        </div>

        <aside data-tour="case-sidebar" className="space-y-4 xl:sticky xl:top-20 xl:z-10 xl:self-start">
           <Panel title="Application Summary"><div className="space-y-3 p-4 text-[10px]"><div className="flex justify-between gap-3"><span className="text-slate-400">Client</span><span className="text-right text-slate-700">{record.clientSnapshot.fullName}</span></div>{record.clientSnapshot.email ? <div className="flex justify-between gap-3"><span className="text-slate-400">Email</span><a href={`mailto:${record.clientSnapshot.email}`} className="min-w-0 truncate text-right text-blue-600 hover:underline">{record.clientSnapshot.email}</a></div> : null}{record.clientSnapshot.contactNumber ? <div className="flex justify-between gap-3"><span className="text-slate-400">Phone</span><a href={`tel:${record.clientSnapshot.contactCode || ""}${record.clientSnapshot.contactNumber}`} className="text-right text-blue-600 hover:underline">{[record.clientSnapshot.contactCode, record.clientSnapshot.contactNumber].filter(Boolean).join(" ")}</a></div> : null}<div className="flex justify-between gap-3"><span className="text-slate-400">Nationality</span><span className="text-right text-slate-700">{record.clientSnapshot.nationality || "—"}</span></div><div className="flex justify-between gap-3"><span className="text-slate-400">Destination</span><span className="text-right text-slate-700">{record.requestDetails.destinationCountry || "—"}</span></div><div className="flex justify-between gap-3"><span className="text-slate-400">Pending documents</span><span className="text-right text-slate-700">{pendingDocuments}</span></div>{invoiceUrl ? <a href={invoiceUrl} target="_blank" rel="noreferrer" className="flex w-full items-center justify-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-[10px] text-emerald-700 hover:bg-emerald-100">View payment invoice <ExternalLink size={12} /></a> : null}<button type="button" onClick={() => navigate(`/services/visaPartner/leads/${record.caseRef}`)} className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-[10px] text-blue-600 hover:bg-blue-50">View Original Lead & Quote</button></div></Panel>
          <Panel title="Application Activity"><div className="max-h-[520px] overflow-y-auto overscroll-contain p-4 xl:max-h-[calc(100vh-420px)] xl:min-h-[220px] xl:[scrollbar-gutter:stable]">{activity.length ? <div className="space-y-4">{activity.map((event) => <div key={event._id || `${event.event}-${event.createdAt}`} className="flex gap-3"><span className="mt-1 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-blue-50 text-blue-600"><Clock3 size={10} /></span><div><p className="text-[9px] leading-4 text-slate-700">{event.message}</p><p className="mt-0.5 text-[8px] text-slate-400">{formatDate(event.createdAt)}</p></div></div>)}</div> : <div className="py-8 text-center"><FileCheck2 size={22} className="mx-auto text-slate-300" /><p className="mt-2 text-[9px] text-slate-400">Application activity will appear here.</p></div>}</div></Panel>
        </aside>
      </div>
    </div>
  );
};

export default VisaApplicationWorkspacePage;
