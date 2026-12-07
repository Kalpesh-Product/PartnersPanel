import { useMemo, useState } from "react";
import {
  Check,
  Download,
  FileCheck2,
  FilePlus2,
  RotateCcw,
  Send,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import api from "../../lib/axios";
import { getErrorMessage } from "../../lib/getErrorMessage";
import type { DocumentRequest, VisaCase } from "../../types/visaCase";

type DocumentDraft = {
  name: string;
  category: string;
  instructions: string;
  required: boolean;
  deadline: string;
};

type Props = {
  record: VisaCase;
  onUpdate: (record: VisaCase) => void;
  documents?: DocumentRequest[];
  reviewOnly?: boolean;
};

const DOCUMENT_PRESETS = [
  { name: "Passport bio page", category: "Identity" },
  { name: "Recent visa photograph", category: "Identity" },
  { name: "Bank statements", category: "Financial" },
  { name: "Employment or business proof", category: "Financial" },
  { name: "Travel itinerary", category: "Travel" },
  { name: "Accommodation proof", category: "Travel" },
  { name: "Travel insurance", category: "Travel" },
  { name: "Invitation or sponsor letter", category: "Supporting evidence" },
  { name: "Previous visa copies", category: "Travel history" },
] as const;

const emptyDraft = (): DocumentDraft => ({
  name: "",
  category: "Supporting evidence",
  instructions: "",
  required: true,
  deadline: "",
});

const statusCopy: Record<DocumentRequest["status"], { label: string; className: string }> = {
  requested: { label: "Waiting for client", className: "border-amber-200 bg-amber-50 text-amber-700" },
  uploaded: { label: "Client preparing", className: "border-violet-200 bg-violet-50 text-violet-700" },
  submitted: { label: "Ready for review", className: "border-blue-200 bg-blue-50 text-blue-700" },
  approved: { label: "Approved", className: "border-emerald-200 bg-emerald-50 text-emerald-700" },
  reupload_requested: { label: "Re-upload requested", className: "border-rose-200 bg-rose-50 text-rose-700" },
};

const CaseDocumentRequestsPanel = ({ record, onUpdate, documents, reviewOnly = false }: Props) => {
  const [drafts, setDrafts] = useState<DocumentDraft[]>([]);
  const [reviewNotes, setReviewNotes] = useState<Record<string, string>>({});
  const [sending, setSending] = useState(false);
  const [reviewingId, setReviewingId] = useState("");

  const requestedNames = useMemo(
    () => new Set((record.documentRequests || []).map((document) => document.name.trim().toLowerCase())),
    [record.documentRequests],
  );
  const visibleDocuments = documents ?? record.documentRequests ?? [];

  const addPreset = (preset: (typeof DOCUMENT_PRESETS)[number]) => {
    const normalizedName = preset.name.toLowerCase();
    if (requestedNames.has(normalizedName) || drafts.some((draft) => draft.name.trim().toLowerCase() === normalizedName)) {
      toast.error(`${preset.name} is already included.`);
      return;
    }
    setDrafts((current) => [...current, { ...emptyDraft(), ...preset }]);
  };

  const updateDraft = (index: number, update: Partial<DocumentDraft>) => {
    setDrafts((current) => current.map((draft, draftIndex) => (
      draftIndex === index ? { ...draft, ...update } : draft
    )));
  };

  const sendRequests = async () => {
    const documents = drafts
      .map((draft) => ({ ...draft, name: draft.name.trim(), category: draft.category.trim() }))
      .filter((draft) => draft.name);
    if (!documents.length) {
      toast.error("Add at least one document requirement.");
      return;
    }

    setSending(true);
    try {
      const { data } = await api.post(`/partners/me/cases/${record.caseRef}/document-requests`, { documents });
      onUpdate(data.data);
      setDrafts([]);
      toast.success(data.message || "Document requirements sent to the client.");
    } catch (error) {
      toast.error(getErrorMessage(error, "Could not send the document requirements."));
    } finally {
      setSending(false);
    }
  };

  const reviewDocument = async (document: DocumentRequest, action: "approve" | "reupload") => {
    const reviewNote = reviewNotes[document._id]?.trim() || "";
    if (action === "reupload" && !reviewNote) {
      toast.error("Explain what the client needs to correct before requesting a re-upload.");
      return;
    }

    setReviewingId(document._id);
    try {
      const { data } = await api.patch(
        `/partners/me/cases/${record.caseRef}/document-requests/${document._id}`,
        { action, reviewNote },
      );
      onUpdate(data.data);
      setReviewNotes((current) => ({ ...current, [document._id]: "" }));
      toast.success(data.message || "Document review saved.");
    } catch (error) {
      toast.error(getErrorMessage(error, "Could not review this document."));
    } finally {
      setReviewingId("");
    }
  };

  return (
    <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
      <div className="flex flex-col gap-3 border-b border-slate-100 px-5 py-4 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
              <FileCheck2 size={15} />
            </span>
            <h2 className="text-[12px] text-[#1E3D73]">
              {reviewOnly ? "Submitted client documents" : "Client documents"}
            </h2>
          </div>
          <p className="mt-2 max-w-3xl text-[10px] leading-5 text-slate-500">
            {reviewOnly
              ? "This list mirrors the requirements selected for this applicant. Review each uploaded file here or request a replacement."
              : "Send the final document checklist to the client. Uploaded files appear here for approval or a re-upload request."}
          </p>
        </div>
        {!reviewOnly ? <button
          type="button"
          onClick={() => setDrafts((current) => [...current, emptyDraft()])}
          className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-lg border border-blue-200 bg-white px-4 text-[10px] text-blue-700 transition hover:bg-blue-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
        >
          <FilePlus2 size={14} /> Add custom document
        </button> : null}
      </div>

      <div className="space-y-5 p-5">
        {!reviewOnly ? <div>
          <p className="text-[9px] uppercase tracking-[0.08em] text-slate-500">Common requirements</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {DOCUMENT_PRESETS.map((preset) => {
              const unavailable = requestedNames.has(preset.name.toLowerCase())
                || drafts.some((draft) => draft.name.trim().toLowerCase() === preset.name.toLowerCase());
              return (
                <button
                  key={preset.name}
                  type="button"
                  disabled={unavailable}
                  onClick={() => addPreset(preset)}
                  className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-[9px] text-slate-600 transition hover:border-blue-200 hover:bg-blue-50 hover:text-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-300"
                >
                  {unavailable ? "Added · " : "+ "}{preset.name}
                </button>
              );
            })}
          </div>
        </div> : null}

        {!reviewOnly && drafts.length ? (
          <div className="space-y-3 rounded-xl border border-blue-100 bg-blue-50/50 p-4">
            <div>
              <h3 className="text-[11px] text-[#1E3D73]">Requirements to send</h3>
              <p className="mt-1 text-[9px] text-blue-800/70">The client receives these immediately and can upload one file against each requirement.</p>
            </div>
            {drafts.map((draft, index) => (
              <div key={`${draft.name}-${index}`} className="grid grid-cols-1 gap-3 rounded-xl border border-blue-100 bg-white p-4 lg:grid-cols-[minmax(180px,1fr)_160px_minmax(220px,1.4fr)_150px_40px]">
                <label className="text-[9px] uppercase tracking-[0.06em] text-slate-500">
                  Document name
                  <input value={draft.name} onChange={(event) => updateDraft(index, { name: event.target.value })} placeholder="Example: Sponsor letter" className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 px-3 text-[10px] normal-case tracking-normal text-slate-700 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100" />
                </label>
                <label className="text-[9px] uppercase tracking-[0.06em] text-slate-500">
                  Category
                  <input value={draft.category} onChange={(event) => updateDraft(index, { category: event.target.value })} className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 px-3 text-[10px] normal-case tracking-normal text-slate-700 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100" />
                </label>
                <label className="text-[9px] uppercase tracking-[0.06em] text-slate-500">
                  Client instructions
                  <input value={draft.instructions} onChange={(event) => updateDraft(index, { instructions: event.target.value })} placeholder="File period, format or special instruction" className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 px-3 text-[10px] normal-case tracking-normal text-slate-700 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100" />
                </label>
                <label className="text-[9px] uppercase tracking-[0.06em] text-slate-500">
                  Due date
                  <input type="date" value={draft.deadline} onChange={(event) => updateDraft(index, { deadline: event.target.value })} className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 px-3 text-[10px] normal-case tracking-normal text-slate-700 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100" />
                </label>
                <button type="button" aria-label={`Remove ${draft.name || "document"}`} onClick={() => setDrafts((current) => current.filter((_, draftIndex) => draftIndex !== index))} className="mt-[22px] flex h-10 w-10 items-center justify-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"><Trash2 size={14} /></button>
              </div>
            ))}
            <div className="flex justify-end">
              <button type="button" disabled={sending} onClick={() => void sendRequests()} className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-blue-600 px-5 text-[10px] text-white transition hover:bg-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 disabled:cursor-not-allowed disabled:opacity-50"><Send size={13} /> {sending ? "Sending..." : `Send ${drafts.length} requirement${drafts.length === 1 ? "" : "s"}`}</button>
            </div>
          </div>
        ) : null}

        <div>
          <div className="flex items-center justify-between gap-3">
            <h3 className="text-[11px] text-slate-800">Requested documents</h3>
            <span className="text-[9px] tabular-nums text-slate-400">{visibleDocuments.length} total</span>
          </div>
          {visibleDocuments.length ? (
            <div className="mt-3 divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200">
              {visibleDocuments.map((document) => {
                const status = statusCopy[document.status];
                const reviewing = reviewingId === document._id;
                return (
                  <div key={document._id} className="space-y-3 px-4 py-4">
                    <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-[11px] text-slate-800">{document.name}</p>
                          <span className={`rounded-full border px-2.5 py-1 text-[8px] uppercase tracking-[0.06em] ${status.className}`}>{status.label}</span>
                        </div>
                        <p className="mt-1 text-[9px] text-slate-400">{document.category}{document.deadline ? ` · Due ${new Intl.DateTimeFormat("en", { day: "2-digit", month: "short", year: "numeric" }).format(new Date(document.deadline))}` : ""}</p>
                        {document.instructions ? <p className="mt-1 text-[9px] leading-4 text-slate-500">{document.instructions}</p> : null}
                        {document.reviewNote ? <p className="mt-1 text-[9px] leading-4 text-rose-600">Re-upload note: {document.reviewNote}</p> : null}
                      </div>
                      <div className="flex shrink-0 flex-wrap gap-2">
                        {document.fileUrl ? <a href={document.fileUrl} target="_blank" rel="noreferrer" className="inline-flex h-9 items-center justify-center gap-2 rounded-lg border border-slate-200 px-3 text-[9px] text-blue-600 hover:bg-blue-50"><Download size={12} /> {document.fileName || "View upload"}</a> : null}
                        {document.status === "submitted" ? <button type="button" disabled={reviewing} onClick={() => void reviewDocument(document, "approve")} className="inline-flex h-9 items-center justify-center gap-2 rounded-lg bg-emerald-600 px-3 text-[9px] text-white hover:bg-emerald-700 disabled:opacity-50"><Check size={12} /> Approve</button> : null}
                      </div>
                    </div>
                    {document.status === "submitted" ? (
                      <div className="flex flex-col gap-2 sm:flex-row">
                        <input value={reviewNotes[document._id] || ""} onChange={(event) => setReviewNotes((current) => ({ ...current, [document._id]: event.target.value }))} placeholder="Explain what must be corrected before re-upload..." className="h-10 min-w-0 flex-1 rounded-lg border border-slate-200 px-3 text-[10px] text-slate-700 outline-none focus:border-rose-400 focus:ring-2 focus:ring-rose-100" />
                        <button type="button" disabled={reviewing} onClick={() => void reviewDocument(document, "reupload")} className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-lg border border-rose-200 bg-white px-4 text-[9px] text-rose-600 hover:bg-rose-50 disabled:opacity-50"><RotateCcw size={12} /> Request re-upload</button>
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="mt-3 rounded-xl border border-dashed border-slate-200 px-5 py-8 text-center">
              <FileCheck2 size={22} className="mx-auto text-slate-300" />
              <p className="mt-2 text-[10px] text-slate-500">No document requirements sent yet.</p>
              <p className="mt-1 text-[9px] text-slate-400">Select and send requirements from the document checklist above.</p>
            </div>
          )}
        </div>
      </div>
    </section>
  );
};

export default CaseDocumentRequestsPanel;
