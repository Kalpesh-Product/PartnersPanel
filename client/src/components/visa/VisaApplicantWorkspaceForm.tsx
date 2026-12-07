import { useMemo, useState } from "react";
import {
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  ClipboardCheck,
  FileText,
  LockKeyhole,
  MessageSquareText,
  Save,
  Send,
  UserRound,
} from "lucide-react";
import {
  VISA_APPLICATION_STATUS_LABELS,
  visaApplicationStatusTone,
  type VisaApplication,
  type VisaApplicationDocument,
  type VisaApplicationQuestion,
  type VisaApplicationStatus,
  type VisaDocumentStatus,
} from "../../types/visaCase";

const DEFAULT_DOCUMENTS: VisaApplicationDocument[] = [
  { key: "passport_bio_page", name: "Passport bio page", category: "Identity", required: true, status: "not_requested" },
  { key: "photograph", name: "Visa photograph", category: "Identity", required: true, status: "not_requested" },
  { key: "application_form", name: "Completed application form", category: "Application", required: true, status: "not_requested" },
  { key: "travel_itinerary", name: "Travel itinerary", category: "Travel", required: true, status: "not_requested" },
  { key: "accommodation", name: "Accommodation evidence", category: "Travel", required: true, status: "not_requested" },
  { key: "financial_evidence", name: "Financial evidence", category: "Funds", required: true, status: "not_requested" },
  { key: "employment_business", name: "Employment or business evidence", category: "Background", required: false, status: "not_requested" },
  { key: "insurance", name: "Travel insurance", category: "Travel", required: false, status: "not_requested" },
  { key: "invitation_sponsor", name: "Invitation or sponsor evidence", category: "Sponsor", required: false, status: "not_requested" },
  { key: "residence_status", name: "Residence status evidence", category: "Identity", required: false, status: "not_requested" },
  { key: "previous_visas", name: "Previous visas and travel history", category: "Travel history", required: false, status: "not_requested" },
];

const DOCUMENT_STATUS_LABELS: Record<VisaDocumentStatus, string> = {
  not_requested: "Not requested",
  requested: "Requested",
  received: "Received",
  under_review: "Under review",
  accepted: "Accepted",
  revision_required: "Revision required",
  not_applicable: "Not applicable",
};

const tabs = [
  { id: "identity", label: "Client identity", icon: UserRound },
  { id: "travel", label: "Client travel details", icon: CalendarClock },
  { id: "questions", label: "Visa questions", icon: ClipboardCheck },
  { id: "documents", label: "Documents", icon: FileText },
  { id: "submission", label: "Submission", icon: ClipboardCheck },
  { id: "updates", label: "Notes & update", icon: MessageSquareText },
] as const;

type TabId = (typeof tabs)[number]["id"];

type Draft = {
  status: VisaApplicationStatus;
  note: string;
  applicantSnapshot: {
    fullName: string;
    nationality: string;
    dateOfBirth: string;
    gender: string;
    countryOfResidence: string;
  };
  passport: {
    number: string;
    issuingCountry: string;
    placeOfIssue: string;
    issueDate: string;
    expiryDate: string;
  };
  travelPlan: {
    purposeOfTravel: string;
    intendedArrival: string;
    intendedDeparture: string;
    entriesRequested: "not_set" | "single" | "multiple" | "transit";
    destinationAddress: string;
    fundingSource: string;
    sponsorName: string;
  };
  applicationMethod: "not_set" | "online" | "paper" | "visa_application_centre" | "embassy";
  formStatus: "not_started" | "in_progress" | "completed";
  externalReference: string;
  embassyName: string;
  appointmentLocation: string;
  appointmentAt: string;
  governmentFee: {
    amount: string;
    currency: string;
    status: "not_recorded" | "pending" | "paid" | "waived";
  };
  biometrics: {
    status: "not_confirmed" | "not_required" | "required" | "scheduled" | "completed";
    appointmentAt: string;
    location: string;
  };
  interview: {
    status: "not_confirmed" | "not_required" | "required" | "scheduled" | "completed";
    appointmentAt: string;
    location: string;
  };
  passportReturnStatus: "not_applicable" | "with_applicant" | "submitted" | "ready_for_collection" | "dispatched" | "returned";
  documentChecklist: VisaApplicationDocument[];
  questionnaire: VisaApplicationQuestion[];
  internalNotes: string;
};

const dateInput = (value?: string | null) => {
  if (!value) return "";
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? "" : parsed.toISOString().slice(0, 10);
};

const dateTimeInput = (value?: string | null) => {
  if (!value) return "";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "";
  const offset = parsed.getTimezoneOffset() * 60_000;
  return new Date(parsed.getTime() - offset).toISOString().slice(0, 16);
};

const makeDraft = (application: VisaApplication): Draft => ({
  status: application.status,
  note: "",
  applicantSnapshot: {
    fullName: application.applicantSnapshot.fullName || "",
    nationality: application.applicantSnapshot.nationality || "",
    dateOfBirth: dateInput(application.applicantSnapshot.dateOfBirth),
    gender: application.applicantSnapshot.gender || "",
    countryOfResidence: application.applicantSnapshot.countryOfResidence || "",
  },
  passport: {
    number: application.passport?.number || "",
    issuingCountry: application.passport?.issuingCountry || "",
    placeOfIssue: application.passport?.placeOfIssue || "",
    issueDate: dateInput(application.passport?.issueDate),
    expiryDate: dateInput(application.passport?.expiryDate),
  },
  travelPlan: {
    purposeOfTravel: application.travelPlan?.purposeOfTravel || "",
    intendedArrival: dateInput(application.travelPlan?.intendedArrival),
    intendedDeparture: dateInput(application.travelPlan?.intendedDeparture),
    entriesRequested: application.travelPlan?.entriesRequested || "not_set",
    destinationAddress: application.travelPlan?.destinationAddress || "",
    fundingSource: application.travelPlan?.fundingSource || "",
    sponsorName: application.travelPlan?.sponsorName || "",
  },
  applicationMethod: application.applicationMethod || "not_set",
  formStatus: application.formStatus || "not_started",
  externalReference: application.externalReference || "",
  embassyName: application.embassyName || "",
  appointmentLocation: application.appointmentLocation || "",
  appointmentAt: dateTimeInput(application.appointmentAt),
  governmentFee: {
    amount: String(application.governmentFee?.amount || ""),
    currency: application.governmentFee?.currency || "USD",
    status: application.governmentFee?.status || "not_recorded",
  },
  biometrics: {
    status: application.biometrics?.status || "not_confirmed",
    appointmentAt: dateTimeInput(application.biometrics?.appointmentAt),
    location: application.biometrics?.location || "",
  },
  interview: {
    status: application.interview?.status || "not_confirmed",
    appointmentAt: dateTimeInput(application.interview?.appointmentAt),
    location: application.interview?.location || "",
  },
  passportReturnStatus: application.passportReturnStatus || "not_applicable",
  documentChecklist: (application.documentChecklist?.length ? application.documentChecklist : DEFAULT_DOCUMENTS).map((document) => ({ ...document })),
  questionnaire: (application.questionnaire || []).map((question) => ({ ...question, options: [...(question.options || [])] })),
  internalNotes: application.internalNotes || "",
});

const fieldClass = "mt-1.5 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-[11px] text-slate-700 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100";
const labelClass = "text-[9px] uppercase tracking-[0.08em] text-slate-500";

const ReadOnlyField = ({ label, value, wide = false }: { label: string; value?: string | null; wide?: boolean }) => (
  <div className={wide ? "md:col-span-2 lg:col-span-3" : ""}>
    <dt className={labelClass}>{label}</dt>
    <dd className="mt-1.5 min-h-10 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-[11px] leading-5 text-slate-700">
      {value || "Not provided"}
    </dd>
  </div>
);

type Props = {
  application: VisaApplication;
  nextStatuses: VisaApplicationStatus[];
  saving: boolean;
  onSave: (payload: Record<string, unknown>) => Promise<void>;
  documentsPanel?: React.ReactNode;
};

const VisaApplicantWorkspaceForm = ({ application, nextStatuses, saving, onSave, documentsPanel }: Props) => {
  const [activeTab, setActiveTab] = useState<TabId>("identity");
  const [draft, setDraft] = useState(() => makeDraft(application));
  const [requirementsOpen, setRequirementsOpen] = useState(false);
  const clientSubmitted = application.clientIntake?.status === "submitted";

  const missingItems = useMemo(() => {
    const missing = [
      !draft.applicantSnapshot.fullName && "Applicant name",
      !draft.applicantSnapshot.dateOfBirth && "Date of birth",
      !draft.applicantSnapshot.nationality && "Nationality",
      !draft.passport.number && "Passport number",
      !draft.passport.issuingCountry && "Issuing country",
      !draft.passport.expiryDate && "Passport expiry",
      draft.formStatus !== "completed" && "Official application form",
    ].filter(Boolean) as string[];
    const missingDocuments = draft.documentChecklist
      .filter((document) => document.required && !["accepted", "not_applicable"].includes(document.status))
      .map((document) => document.name);
    return [...missing, ...missingDocuments];
  }, [draft]);

  const readinessTotal = 7 + draft.documentChecklist.filter((document) => document.required).length;
  const readinessComplete = Math.max(0, readinessTotal - missingItems.length);
  const readiness = Math.round((readinessComplete / Math.max(1, readinessTotal)) * 100);
  const unrequestedDocuments = draft.documentChecklist.filter(
    (document) => document.status === "not_requested" && !document.requestedAt,
  );
  const selectedRequirements = unrequestedDocuments.filter((document) => document.required);

  const updateDocument = (key: string, update: Partial<VisaApplicationDocument>) => {
    setDraft((current) => ({
      ...current,
      documentChecklist: current.documentChecklist.map((document) => document.key === key ? { ...document, ...update } : document),
    }));
  };

  const submit = async (sendDocumentRequests = false, sendQuestionRequests = false) => {
    await onSave({
      status: draft.status,
      note: draft.note,
      applicationMethod: draft.applicationMethod,
      formStatus: draft.formStatus,
      externalReference: draft.externalReference,
      embassyName: draft.embassyName,
      appointmentLocation: draft.appointmentLocation,
      appointmentAt: draft.appointmentAt,
      governmentFee: { ...draft.governmentFee, amount: Number(draft.governmentFee.amount) || 0 },
      biometrics: draft.biometrics,
      interview: draft.interview,
      passportReturnStatus: draft.passportReturnStatus,
      documentChecklist: draft.documentChecklist,
      questionnaire: draft.questionnaire,
      internalNotes: draft.internalNotes,
      sendDocumentRequests,
      sendQuestionRequests,
    });
  };

  return (
    <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
      <div className="border-b border-slate-100 px-5 py-4">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="truncate text-[14px] text-[#1E3D73]">{application.applicantSnapshot.fullName}</h2>
              <span className="text-[10px] text-slate-400">{application.applicationRef}</span>
              <span className={`inline-flex rounded-full border px-2.5 py-1 text-[9px] uppercase tracking-[0.06em] ${visaApplicationStatusTone(application.status)}`}>
                {VISA_APPLICATION_STATUS_LABELS[application.status]}
              </span>
            </div>
            <p className="mt-1 text-[10px] text-slate-500">
              {application.visaType || "Visa Support"} · {application.destinationCountry || "Destination pending"}
            </p>
          </div>
          <div className="w-full max-w-sm">
            <div className="flex items-center justify-between text-[9px] text-slate-500">
              <span>Submission readiness</span>
              <span className="tabular-nums text-slate-700">{readiness}%</span>
            </div>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100">
              <div className="h-full rounded-full bg-blue-600 transition-[width] duration-300" style={{ width: `${readiness}%` }} />
            </div>
          </div>
        </div>
      </div>

      <div className="border-b border-slate-100 px-3 sm:px-5">
        <div className="flex gap-1 overflow-x-auto py-2" role="tablist" aria-label="Visa application sections">
          {tabs.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={activeTab === id}
              onClick={() => setActiveTab(id)}
              className={`inline-flex shrink-0 items-center gap-2 rounded-lg px-3 py-2 text-[10px] transition ${activeTab === id ? "bg-blue-50 text-blue-700" : "text-slate-500 hover:bg-slate-50 hover:text-slate-800"}`}
            >
              <Icon size={13} /> {label}
            </button>
          ))}
        </div>
      </div>

      <div className="p-5">
        {activeTab === "identity" ? (
          <div>
            <div className="mb-4"><h3 className="text-[12px] text-slate-800">Client-submitted identity</h3><p className="mt-1 text-[10px] leading-5 text-slate-500">This is a read-only record of what the client submitted. Verify it against the supporting documents before continuing.</p></div>
            <dl className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
              <ReadOnlyField label="Full name" value={draft.applicantSnapshot.fullName} />
              <ReadOnlyField label="Date of birth" value={draft.applicantSnapshot.dateOfBirth} />
              <ReadOnlyField label="Nationality" value={draft.applicantSnapshot.nationality} />
              <ReadOnlyField label="Gender / sex on passport" value={draft.applicantSnapshot.gender} />
              <ReadOnlyField label="Country of residence" value={draft.applicantSnapshot.countryOfResidence} />
            </dl>
            <div className="my-5 border-t border-slate-100" />
            <div className="mb-4"><h3 className="text-[12px] text-slate-800">Passport details</h3><p className="mt-1 text-[10px] leading-5 text-slate-500">Confirm the passport number, issuing authority and validity against the uploaded passport copy.</p></div>
            <dl className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
              <ReadOnlyField label="Passport number" value={draft.passport.number} />
              <ReadOnlyField label="Issuing country" value={draft.passport.issuingCountry} />
              <ReadOnlyField label="Place of issue" value={draft.passport.placeOfIssue} />
              <ReadOnlyField label="Issue date" value={draft.passport.issueDate} />
              <ReadOnlyField label="Expiry date" value={draft.passport.expiryDate} />
            </dl>
          </div>
        ) : null}

        {activeTab === "travel" ? (
          <div>
            <div className="mb-4"><h3 className="text-[12px] text-slate-800">Client-submitted trip details</h3><p className="mt-1 text-[10px] leading-5 text-slate-500">Use this read-only travel plan to confirm the correct checklist and prepare the official application.</p></div>
            <dl className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
              <ReadOnlyField label="Purpose of travel" value={draft.travelPlan.purposeOfTravel} />
              <ReadOnlyField label="Intended arrival" value={draft.travelPlan.intendedArrival} />
              <ReadOnlyField label="Intended departure" value={draft.travelPlan.intendedDeparture} />
              <ReadOnlyField label="Entries requested" value={draft.travelPlan.entriesRequested === "not_set" ? "Not confirmed" : draft.travelPlan.entriesRequested.replaceAll("_", " ")} />
              <ReadOnlyField label="Funding source" value={draft.travelPlan.fundingSource} />
              <ReadOnlyField label="Sponsor name" value={draft.travelPlan.sponsorName} />
              <ReadOnlyField label="Destination address" value={draft.travelPlan.destinationAddress} wide />
            </dl>
          </div>
        ) : null}

        {activeTab === "questions" ? (
          <div className="space-y-5">
            <div><h3 className="text-[12px] text-slate-800">Submitted Visa questionnaire</h3><p className="mt-1 max-w-3xl text-[10px] leading-5 text-slate-500">These answers came from the configured form for this Visa type and destination. Application settings control future forms; this submitted record remains unchanged.</p></div>
            <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
              {draft.questionnaire.map((question) => {
                const answered = question.type === "boolean" ? typeof question.answer === "boolean" : Boolean(String(question.answer ?? "").trim());
                return <div key={question.key} className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-[10px] leading-5 text-slate-700">{question.label}</p><span className="text-[8px] uppercase tracking-[0.08em] text-slate-400">{question.section}</span></div>
                  {question.helpText ? <p className="mt-1 text-[9px] leading-4 text-slate-500">{question.helpText}</p> : null}
                  <p className="mt-3 whitespace-pre-wrap rounded-lg bg-white px-3 py-2.5 text-[10px] leading-5 text-slate-800">{answered ? question.type === "boolean" ? question.answer ? "Yes" : "No" : String(question.answer) : "Not answered"}</p>
                </div>;
              })}
              {!draft.questionnaire.length ? <div className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-[10px] text-slate-500">No questionnaire has been generated for this application yet.</div> : null}
            </div>
          </div>
        ) : null}

        {activeTab === "documents" ? (
          <div>
            <div className="mb-4"><h3 className="text-[12px] text-slate-800">Document requirements for this traveller</h3><p className="mt-1 max-w-3xl text-[10px] leading-5 text-slate-500">Select from the checklist configured for this Visa type and route. The client uploads each requested file in Nomads, and submitted files appear below for review.</p></div>
            <div className="relative mb-4 rounded-xl border border-blue-100 bg-blue-50/60 p-4">
              <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                <div>
                  <p className="text-[11px] text-[#1E3D73]">Request documents from the client</p>
                  <p className="mt-1 text-[9px] leading-4 text-blue-800/70">Select requirements below and send them once. The application will wait on the client until the documents are received.</p>
                </div>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <button type="button" onClick={() => setRequirementsOpen((open) => !open)} aria-expanded={requirementsOpen} className="inline-flex h-10 min-w-56 items-center justify-between gap-3 rounded-lg border border-blue-200 bg-white px-3 text-[10px] text-slate-700 outline-none focus:ring-2 focus:ring-blue-200">
                    <span>{selectedRequirements.length ? `${selectedRequirements.length} selected` : "Select document requirements"}</span>
                    <ChevronDown size={14} className={`transition-transform ${requirementsOpen ? "rotate-180" : ""}`} />
                  </button>
                   <button type="button" disabled={saving || !clientSubmitted || !selectedRequirements.length} onClick={() => void submit(true)} className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 text-[10px] text-white transition hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-300 disabled:cursor-not-allowed disabled:opacity-50"><Send size={13} /> {saving ? "Sending..." : `Send ${selectedRequirements.length || ""} request${selectedRequirements.length === 1 ? "" : "s"}`}</button>
                </div>
              </div>
               {!clientSubmitted ? <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[9px] leading-4 text-amber-800">Document requests become available after the client submits the application form.</p> : null}
              {requirementsOpen ? <div className="mt-3 grid max-h-64 grid-cols-1 gap-2 overflow-y-auto rounded-lg border border-blue-100 bg-white p-2 sm:grid-cols-2">
                {unrequestedDocuments.length ? unrequestedDocuments.map((document) => <label key={document.key} className="flex cursor-pointer items-start gap-2 rounded-lg px-3 py-2.5 hover:bg-blue-50"><input type="checkbox" checked={document.required} onChange={(event) => updateDocument(document.key, { required: event.target.checked })} className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500" /><span><span className="block text-[10px] text-slate-700">{document.name || "Untitled custom requirement"}</span><span className="mt-0.5 block text-[8px] text-slate-400">{document.category || "Other"}</span></span></label>) : <p className="col-span-full px-3 py-5 text-center text-[10px] text-slate-500">All current requirements have already been sent. Add a custom requirement if more evidence is needed.</p>}
              </div> : null}
            </div>
            <div className="overflow-x-auto rounded-xl border border-slate-200">
              <table className="w-full min-w-[760px] text-left">
                <thead className="bg-slate-50 text-[9px] uppercase tracking-[0.08em] text-slate-500"><tr><th className="px-4 py-3">Document</th><th className="px-4 py-3">Category</th><th className="px-4 py-3">Required</th><th className="px-4 py-3">Review status</th><th className="px-4 py-3">Instruction / note</th></tr></thead>
                <tbody className="divide-y divide-slate-100">
                  {draft.documentChecklist.map((document) => {
                    const requestLocked = Boolean(document.requestedAt) || document.status !== "not_requested";
                    return <tr key={document.key} className="align-top text-[10px] text-slate-700">
                      <td className="px-4 py-3"><p className="min-w-44 py-2 text-[10px] text-slate-700">{document.name}</p></td>
                      <td className="px-4 py-3"><p className="py-2 text-[10px] text-slate-500">{document.category || "Supporting evidence"}</p></td>
                      <td className="px-4 py-3"><label className="inline-flex items-center gap-2"><input type="checkbox" disabled={requestLocked} checked={document.required} onChange={(event) => updateDocument(document.key, { required: event.target.checked })} className="h-4 w-4 rounded border-slate-300 text-blue-600 disabled:opacity-50" /> <span>{requestLocked ? "Sent" : document.required ? "Selected" : "Optional"}</span></label></td>
                      <td className="px-4 py-3"><select aria-label={`Status for ${document.name || "document"}`} disabled={!requestLocked} value={document.status} onChange={(event) => updateDocument(document.key, { status: event.target.value as VisaDocumentStatus })} className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 outline-none focus:border-blue-500 disabled:bg-slate-50 disabled:text-slate-400">{Object.entries(DOCUMENT_STATUS_LABELS).filter(([value]) => requestLocked ? value !== "not_requested" : value === "not_requested").map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></td>
                      <td className="px-4 py-3"><input aria-label={`Note for ${document.name || "document"}`} value={document.note || ""} onChange={(event) => updateDocument(document.key, { note: event.target.value })} className="h-9 w-full min-w-48 rounded-lg border border-slate-200 px-2.5 outline-none focus:border-blue-500" /></td>
                    </tr>;
                  })}
                </tbody>
              </table>
            </div>
            {documentsPanel ? <div className="mt-5">{documentsPanel}</div> : null}
          </div>
        ) : null}

        {activeTab === "submission" ? (
          <div className="space-y-8">
            <div>
              <h3 className="text-[12px] text-slate-800">Application and authority submission</h3>
              <p className="mt-1 max-w-3xl text-[10px] leading-5 text-slate-500">Track the official submission without recreating the government process here. Record only the latest verified details that WONO and the client need to follow.</p>
            </div>

            <section aria-labelledby="authority-details-heading">
              <div className="mb-4 flex items-start gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-600"><FileText size={16} /></span>
                <div><h4 id="authority-details-heading" className="text-[11px] text-slate-800">Authority submission details</h4><p className="mt-1 text-[9px] leading-4 text-slate-500">How and where the application is being handled.</p></div>
              </div>
              <div className="grid grid-cols-1 gap-x-5 gap-y-4 md:grid-cols-2">
                <label className={labelClass}>Application method<select value={draft.applicationMethod} onChange={(event) => setDraft({ ...draft, applicationMethod: event.target.value as Draft["applicationMethod"] })} className={fieldClass}><option value="not_set">Not confirmed</option><option value="online">Online</option><option value="paper">Paper</option><option value="visa_application_centre">Visa application centre</option><option value="embassy">Embassy / consulate</option></select></label>
                <label className={labelClass}>Official form status *<select value={draft.formStatus} onChange={(event) => setDraft({ ...draft, formStatus: event.target.value as Draft["formStatus"] })} className={fieldClass}><option value="not_started">Not started</option><option value="in_progress">In progress</option><option value="completed">Completed</option></select></label>
                <label className={labelClass}>Embassy, consulate or VAC<input value={draft.embassyName} onChange={(event) => setDraft({ ...draft, embassyName: event.target.value })} className={fieldClass} placeholder="Enter the handling authority" /></label>
                <label className={labelClass}>Authority reference<input value={draft.externalReference} onChange={(event) => setDraft({ ...draft, externalReference: event.target.value })} className={fieldClass} placeholder="Add after official submission" /></label>
              </div>
              <div className="mt-5 border-t border-slate-100 pt-5">
                <p className="mb-3 text-[9px] font-medium uppercase tracking-[0.08em] text-slate-400">Primary appointment</p>
                <div className="grid grid-cols-1 gap-x-5 gap-y-4 md:grid-cols-2">
                  <label className={labelClass}>Location<input value={draft.appointmentLocation} onChange={(event) => setDraft({ ...draft, appointmentLocation: event.target.value })} className={fieldClass} placeholder="City, embassy or application centre" /></label>
                  <label className={labelClass}>Date and time<input type="datetime-local" value={draft.appointmentAt} onChange={(event) => setDraft({ ...draft, appointmentAt: event.target.value })} className={fieldClass} /></label>
                </div>
              </div>
            </section>

            <section aria-labelledby="payment-handling-heading" className="border-t border-slate-200 pt-7">
              <div className="mb-4"><h4 id="payment-handling-heading" className="text-[11px] text-slate-800">Payment and passport handling</h4><p className="mt-1 text-[9px] leading-4 text-slate-500">Keep the authority fee separate from the partner quote and record where the traveller's passport currently is.</p></div>
              <div className="grid grid-cols-1 gap-x-5 gap-y-4 md:grid-cols-2 xl:grid-cols-4">
                <label className={labelClass}>Government fee status<select value={draft.governmentFee.status} onChange={(event) => setDraft({ ...draft, governmentFee: { ...draft.governmentFee, status: event.target.value as Draft["governmentFee"]["status"] } })} className={fieldClass}><option value="not_recorded">Not recorded</option><option value="pending">Pending</option><option value="paid">Paid</option><option value="waived">Waived / not required</option></select></label>
                <label className={labelClass}>Government fee amount<input type="number" min="0" value={draft.governmentFee.amount} onChange={(event) => setDraft({ ...draft, governmentFee: { ...draft.governmentFee, amount: event.target.value } })} className={fieldClass} placeholder="0.00" /></label>
                <label className={labelClass}>Currency<input maxLength={3} value={draft.governmentFee.currency} onChange={(event) => setDraft({ ...draft, governmentFee: { ...draft.governmentFee, currency: event.target.value.toUpperCase() } })} className={fieldClass} placeholder="USD" /></label>
                <label className={labelClass}>Passport handling<select value={draft.passportReturnStatus} onChange={(event) => setDraft({ ...draft, passportReturnStatus: event.target.value as Draft["passportReturnStatus"] })} className={fieldClass}><option value="not_applicable">Not applicable / not confirmed</option><option value="with_applicant">With applicant</option><option value="submitted">Submitted to authority</option><option value="ready_for_collection">Ready for collection</option><option value="dispatched">Dispatched</option><option value="returned">Returned to applicant</option></select></label>
              </div>
            </section>

            <section aria-labelledby="appointment-requirements-heading" className="border-t border-slate-200 pt-7">
              <div className="mb-5"><h4 id="appointment-requirements-heading" className="text-[11px] text-slate-800">Applicant requirements</h4><p className="mt-1 text-[9px] leading-4 text-slate-500">Track biometrics and interview requirements independently.</p></div>
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-2 lg:gap-0">
                {(["biometrics", "interview"] as const).map((key, index) => <fieldset key={key} className={index ? "lg:border-l lg:border-slate-200 lg:pl-6" : "lg:pr-6"}>
                  <legend className="text-[10px] capitalize text-slate-700">{key}</legend>
                  <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <label className={`${labelClass} sm:col-span-2`}>Status<select value={draft[key].status} onChange={(event) => setDraft({ ...draft, [key]: { ...draft[key], status: event.target.value as Draft[typeof key]["status"] } })} className={fieldClass}><option value="not_confirmed">Not confirmed</option><option value="not_required">Not required</option><option value="required">Required</option><option value="scheduled">Scheduled</option><option value="completed">Completed</option></select></label>
                    <label className={labelClass}>Appointment<input type="datetime-local" value={draft[key].appointmentAt} onChange={(event) => setDraft({ ...draft, [key]: { ...draft[key], appointmentAt: event.target.value } })} className={fieldClass} /></label>
                    <label className={labelClass}>Location<input value={draft[key].location} onChange={(event) => setDraft({ ...draft, [key]: { ...draft[key], location: event.target.value } })} className={fieldClass} placeholder="Appointment location" /></label>
                  </div>
                </fieldset>)}
              </div>
            </section>
          </div>
        ) : null}

        {activeTab === "updates" ? (
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <div><div className="flex items-center gap-2"><MessageSquareText size={15} className="text-blue-600" /><h3 className="text-[12px] text-slate-800">Update for the client</h3></div><p className="mt-1 text-[10px] leading-4 text-slate-500">Only add a message when the client needs to know what changed or what action is next. Saving a draft without a message stays internal.</p><textarea value={draft.note} onChange={(event) => setDraft({ ...draft, note: event.target.value })} placeholder="Example: Your documents are approved. Please attend biometrics on the scheduled date." className="mt-3 min-h-32 w-full rounded-lg border border-slate-200 p-3 text-[11px] text-slate-700 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100" /></div>
            <div><div className="flex items-center gap-2"><LockKeyhole size={15} className="text-slate-500" /><h3 className="text-[12px] text-slate-800">Internal case notes</h3></div><p className="mt-1 text-[10px] leading-4 text-slate-500">Visible only inside the partner workspace. Do not store passwords, payment card data, or unnecessary sensitive information.</p><textarea value={draft.internalNotes} onChange={(event) => setDraft({ ...draft, internalNotes: event.target.value })} placeholder="Record review findings, follow-up context or handling notes..." className="mt-3 min-h-32 w-full rounded-lg border border-slate-200 p-3 text-[11px] text-slate-700 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100" /></div>
          </div>
        ) : null}
      </div>

      <div className="border-t border-slate-100 bg-slate-50 px-5 py-4">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2"><CheckCircle2 size={14} className={missingItems.length ? "text-amber-500" : "text-emerald-600"} /><p className="text-[10px] text-slate-700">{missingItems.length ? `${missingItems.length} readiness item${missingItems.length === 1 ? "" : "s"} remaining` : "Ready for submission"}</p></div>
            {missingItems.length ? <p className="mt-1 truncate text-[9px] text-slate-500" title={missingItems.join(", ")}>{missingItems.slice(0, 4).join(" · ")}{missingItems.length > 4 ? ` · +${missingItems.length - 4} more` : ""}</p> : null}
          </div>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <label className={`${labelClass} min-w-56`}>Application stage<select value={draft.status} disabled={!nextStatuses.length} onChange={(event) => setDraft({ ...draft, status: event.target.value as VisaApplicationStatus })} className={fieldClass}><option value={application.status}>{VISA_APPLICATION_STATUS_LABELS[application.status]}</option>{nextStatuses.map((status) => <option key={status} value={status}>{VISA_APPLICATION_STATUS_LABELS[status]}</option>)}</select></label>
            <button type="button" disabled={saving} onClick={() => void submit()} className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 text-[10px] text-white transition hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-300 disabled:cursor-not-allowed disabled:opacity-50"><Save size={14} /> {saving ? "Saving..." : "Save application"}</button>
          </div>
        </div>
      </div>
    </section>
  );
};

export default VisaApplicantWorkspaceForm;
