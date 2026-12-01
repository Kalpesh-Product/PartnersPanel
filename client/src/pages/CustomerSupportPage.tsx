import { useEffect, useId, useMemo, useState, type FormEvent, type ReactNode } from "react";
import axios from "axios";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Eye,
  FileText,
  Headphones,
  Paperclip,
  Pencil,
  Plus,
  Trash2,
  Upload,
  UserCheck,
  X,
  type LucideIcon,
} from "lucide-react";
import { toast } from "sonner";
import api from "../lib/axios";
import { CustomerSupportSkeleton } from "../components/ui/Skeleton";
import { useAppShell } from "../context/appShellContext";
import { SERVICE_LABELS, type PartnerService } from "../lib/partnerServices";
import SupportDataTable, { type SupportColumn } from "../components/support/SupportDataTable";
import { useAppConfirm } from "../components/support/AppConfirmProvider";

// Same two modules HostPanel exposes under Customer Support — "Issues Raised"
// and "Resolved Issues" — with the same composition (header, stat cards,
// sectioned modals, attachment dropzone, ticket-information detail view).
// Partner-specific context is kept: every ticket carries the VAS service and
// partner company it was raised against.

type Attachment = { id: string; url: string; name: string; mimeType?: string };
type TicketStatus = "Open" | "Accepted" | "In Progress" | "Resolved" | "Closed" | "Rejected";
type SupportTicket = {
  _id: string;
  ticketId: string;
  title: string;
  description: string;
  pageUrl?: string;
  status: TicketStatus;
  service?: PartnerService;
  companyName?: string;
  attachments?: Attachment[];
  resolutionMessage?: string;
  resolvedByName?: string;
  resolvedAt?: string;
  closedByPartnerAt?: string;
  createdAt: string;
};
type MetricCard = {
  label: string;
  value: number;
  note: string;
  icon: LucideIcon;
  tone: string;
  accent?: string;
  labelTone?: string;
};

const RESOLVED_STATUSES: TicketStatus[] = ["Resolved", "Closed", "Rejected"];
const ACCEPTED_ATTACHMENT_TYPES = ["image/jpeg", "image/png", "image/webp", "application/pdf", "text/csv"];
const MAX_ATTACHMENTS = 5;
const MAX_ATTACHMENT_MB = 5;
const RAISED_FILTERS = ["All", "Open", "Accepted", "In Progress"];
const RESOLVED_FILTERS = ["All", "Resolved", "Closed", "Rejected"];

const statusClass: Record<TicketStatus, string> = {
  Open: "border-amber-200 bg-amber-50 text-amber-700",
  Accepted: "border-violet-200 bg-violet-50 text-violet-700",
  "In Progress": "border-blue-200 bg-blue-50 text-blue-700",
  Resolved: "border-emerald-200 bg-emerald-50 text-emerald-700",
  Closed: "border-slate-200 bg-slate-100 text-slate-600",
  Rejected: "border-rose-200 bg-rose-50 text-rose-700",
};

const statusLabel = (status: TicketStatus) => (status === "Open" ? "Raised" : status);
const serviceLabel = (service?: PartnerService) =>
  service && SERVICE_LABELS[service] ? SERVICE_LABELS[service] : "General Support";

const formatDate = (value?: string) => {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "2-digit", year: "numeric" }).format(date);
};

const formatDateTime = (value?: string) => {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("en-US", {
    month: "short", day: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit",
  }).format(date);
};

const isImage = (file: Attachment) =>
  file.mimeType?.startsWith("image/") || /\.(png|jpe?g|webp)$/i.test(file.name);

const requestErrorMessage = (error: unknown, fallback: string) =>
  axios.isAxiosError(error) ? String(error.response?.data?.message || fallback) : fallback;

// Mirrors the server-side multer rules so a rejected file is explained in the
// form instead of only failing after submit.
const mergeAttachments = (incoming: File[], current: File[]) => {
  const accepted: File[] = [];
  let error = "";
  incoming.forEach((file) => {
    if (!ACCEPTED_ATTACHMENT_TYPES.includes(file.type)) {
      error = "Only PNG, JPG, WEBP, PDF or CSV files are allowed.";
      return;
    }
    if (file.size > MAX_ATTACHMENT_MB * 1024 * 1024) {
      error = `Each file must be under ${MAX_ATTACHMENT_MB} MB.`;
      return;
    }
    accepted.push(file);
  });
  const merged = [...current, ...accepted];
  if (merged.length > MAX_ATTACHMENTS) error = `You can attach up to ${MAX_ATTACHMENTS} files.`;
  return { files: merged.slice(0, MAX_ATTACHMENTS), error };
};

const FormSection = ({ icon: Icon, title, children }: { icon: LucideIcon; title: string; children: ReactNode }) => (
  <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4">
    <h4 className="flex items-center gap-2.5 border-b border-slate-200/80 pb-2">
      <span className="shrink-0 rounded-lg bg-blue-100 p-1.5 text-blue-700"><Icon size={16} /></span>
      <span className="text-[11px] font-pmedium uppercase tracking-[0.16em] text-primary">{title}</span>
    </h4>
    {children}
  </section>
);

const ModalShell = ({
  icon, title, subtitle, onClose, children, footer,
}: {
  icon: ReactNode; title: string; subtitle?: string; onClose: () => void;
  children: ReactNode; footer: ReactNode;
}) => (
  <div
    className="fixed inset-0 z-[80] flex items-center justify-center bg-[#0F172A]/40 p-3 backdrop-blur-sm"
    onMouseDown={onClose}
  >
    <div
      className="flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-[2rem] border border-white/70 bg-white shadow-2xl"
      onMouseDown={(event) => event.stopPropagation()}
    >
      <div className="flex items-center justify-between gap-3 border-b border-slate-100 bg-blue-50/30 p-5 sm:p-6">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#2563EB] text-white shadow-sm">{icon}</span>
          <div className="min-w-0">
            <h2 className="truncate text-base font-pmedium tracking-tight text-slate-800 lg:text-lg">{title}</h2>
            {subtitle ? <p className="mt-1 text-[10px] font-pmedium uppercase tracking-widest text-slate-500">{subtitle}</p> : null}
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close dialog"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-400 shadow-sm transition hover:text-rose-500"
        >
          <X size={16} />
        </button>
      </div>
      {children}
      {footer}
    </div>
  </div>
);

const AttachmentDraftList = ({ files, onRemove }: { files: File[]; onRemove: (index: number) => void }) => {
  const previews = useMemo(
    () => files.map((file) => (file.type.startsWith("image/") ? URL.createObjectURL(file) : null)),
    [files],
  );
  useEffect(() => () => previews.forEach((url) => { if (url) URL.revokeObjectURL(url); }), [previews]);

  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
      {files.map((file, index) => (
        <div key={`${file.name}-${file.size}`} className="relative overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
          {previews[index]
            ? <img src={previews[index] as string} alt={file.name} className="h-16 w-full object-cover" />
            : <div className="flex h-16 items-center justify-center text-slate-400"><FileText size={22} /></div>}
          <div className="flex items-center gap-1 px-2 py-1.5">
            <p className="min-w-0 flex-1 truncate text-[10px] font-pmedium text-slate-600" title={file.name}>{file.name}</p>
            <span className="shrink-0 text-[9px] font-pmedium text-slate-400">{(file.size / (1024 * 1024)).toFixed(1)} MB</span>
          </div>
          <button
            type="button"
            onClick={() => onRemove(index)}
            aria-label={`Remove ${file.name}`}
            className="absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-white/95 text-slate-500 shadow-sm transition hover:text-rose-600"
          >
            <X size={12} />
          </button>
        </div>
      ))}
    </div>
  );
};

const AttachmentDropzone = ({ id, disabled, onFiles }: { id: string; disabled?: boolean; onFiles: (files: File[]) => void }) => (
  <>
    <input
      id={id}
      type="file"
      multiple
      accept="image/png,image/jpeg,image/webp,application/pdf,text/csv"
      className="hidden"
      onChange={(event) => {
        onFiles(Array.from(event.target.files || []));
        event.target.value = "";
      }}
    />
    <label
      htmlFor={id}
      onDragOver={(event) => event.preventDefault()}
      onDrop={(event) => {
        event.preventDefault();
        if (!disabled) onFiles(Array.from(event.dataTransfer.files));
      }}
      className={`flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-200 bg-white p-5 text-center transition hover:border-[#2563EB] hover:bg-slate-50 ${
        disabled ? "pointer-events-none opacity-50" : ""
      }`}
    >
      <span className="mb-2 flex h-11 w-11 items-center justify-center rounded-full bg-blue-50 shadow-sm">
        <Paperclip className="text-[#2563EB]" size={18} />
      </span>
      <span className="text-[11px] font-pmedium text-[#0F172A]">Upload screenshot or document</span>
      <span className="mt-1 text-[10px] font-pmedium text-slate-400">
        PNG, JPG, WEBP, PDF or CSV · up to {MAX_ATTACHMENT_MB} MB each · max {MAX_ATTACHMENTS} files
      </span>
    </label>
  </>
);

const StoredAttachmentGrid = ({ attachments }: { attachments?: Attachment[] }) => {
  if (!attachments?.length) {
    return <p className="text-[11px] font-pmedium text-slate-400">No attachments</p>;
  }
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
      {attachments.map((file) => (
        <a
          key={file.id}
          href={file.url}
          target="_blank"
          rel="noreferrer"
          className="overflow-hidden rounded-xl border border-slate-200 bg-white transition hover:border-blue-300"
        >
          {isImage(file)
            ? <img src={file.url} alt={file.name} className="h-16 w-full object-cover" />
            : <span className="flex h-16 items-center justify-center text-slate-400"><FileText size={22} /></span>}
          <span className="block truncate px-2 py-1.5 text-[10px] font-pmedium text-slate-600">{file.name}</span>
        </a>
      ))}
    </div>
  );
};

const InfoField = ({ label, value }: { label: string; value: ReactNode }) => (
  <div>
    <p className="mb-1 text-[9px] font-pmedium uppercase tracking-widest text-slate-500">{label}</p>
    <p className="break-words text-[12px] font-pmedium text-slate-900">{value}</p>
  </div>
);

const TicketFormModal = ({
  mode, ticket, services, onClose, onSaved,
}: {
  mode: "create" | "edit";
  ticket?: SupportTicket;
  services: PartnerService[];
  onClose: () => void;
  onSaved: (message: string) => Promise<void>;
}) => {
  const fileInputId = useId();
  const [form, setForm] = useState<{ title: string; description: string; pageUrl: string; service: string }>({
    title: ticket?.title || "",
    description: ticket?.description || "",
    pageUrl: ticket?.pageUrl ?? (mode === "create" ? window.location.pathname : ""),
    service: ticket?.service || services[0] || "",
  });
  const [files, setFiles] = useState<File[]>([]);
  const [attachmentError, setAttachmentError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const addFiles = (incoming: File[]) => {
    if (!incoming.length) return;
    const merged = mergeAttachments(incoming, files);
    setFiles(merged.files);
    setAttachmentError(merged.error);
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!form.title.trim() || !form.description.trim()) {
      toast.error("Enter a title and description.");
      return;
    }
    setSubmitting(true);
    try {
      const payload = new FormData();
      payload.append("title", form.title.trim());
      payload.append("description", form.description.trim());
      payload.append("pageUrl", form.pageUrl.trim());
      payload.append("service", form.service);
      files.forEach((file) => payload.append("attachments", file));
      if (mode === "edit" && ticket) await api.patch(`/partners/me/support-tickets/${ticket._id}`, payload);
      else await api.post("/partners/me/support-tickets", payload);
      await onSaved(mode === "edit" ? "Support ticket updated." : "Support ticket submitted.");
      onClose();
    } catch (error: unknown) {
      toast.error(requestErrorMessage(error, mode === "edit" ? "Could not update the support ticket." : "Could not submit the support ticket."));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={submit}>
      <ModalShell
        icon={mode === "edit" ? <Pencil size={17} /> : <Headphones size={17} />}
        title={mode === "edit" ? "Edit Support Issue" : "Raise a Support Issue"}
        subtitle={mode === "edit" ? ticket?.ticketId : "Sent to the WONO team for resolution"}
        onClose={onClose}
        footer={
          <div className="flex shrink-0 gap-3 border-t border-slate-100 bg-white p-3 sm:p-4">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 rounded-xl border border-slate-200 px-4 py-2.5 text-[10px] font-pmedium uppercase tracking-wider text-slate-600 transition hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || !form.title.trim() || !form.description.trim()}
              className="flex-1 rounded-xl bg-[#2563EB] px-4 py-2.5 text-[10px] font-pmedium uppercase tracking-wider text-white shadow-sm transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {submitting ? "Submitting..." : mode === "edit" ? "Save Changes" : "Submit Issue"}
            </button>
          </div>
        }
      >
        <div className="flex-1 space-y-4 overflow-y-auto bg-slate-50/40 p-3 sm:p-4">
          <FormSection icon={AlertCircle} title="Issue Details">
            <label className="block text-[10px] font-pmedium uppercase tracking-widest text-slate-500">
              Service
              <select
                value={form.service}
                onChange={(event) => setForm({ ...form, service: event.target.value })}
                className="mt-1.5 h-10 w-full rounded-lg border border-slate-200/60 bg-white px-3 text-[12px] font-pmedium text-[#0F172A] outline-none transition focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/20"
              >
                <option value="">General Support</option>
                {services.map((service) => (
                  <option key={service} value={service}>{SERVICE_LABELS[service]}</option>
                ))}
              </select>
            </label>
            <label className="block text-[10px] font-pmedium uppercase tracking-widest text-slate-500">
              Title <span className="text-red-400">*</span>
              <input
                maxLength={120}
                value={form.title}
                onChange={(event) => setForm({ ...form, title: event.target.value })}
                placeholder="e.g. Dashboard lead list not loading"
                className="mt-1.5 h-10 w-full rounded-lg border border-slate-200/60 bg-white px-3 text-[12px] font-pmedium text-[#0F172A] outline-none transition placeholder:text-slate-400 focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/20"
              />
            </label>
            <label className="block text-[10px] font-pmedium uppercase tracking-widest text-slate-500">
              Description / Issue <span className="text-red-400">*</span>
              <textarea
                rows={5}
                maxLength={2000}
                value={form.description}
                onChange={(event) => setForm({ ...form, description: event.target.value })}
                placeholder="Explain what happened and what you expected to happen."
                className="mt-1.5 w-full resize-none rounded-lg border border-slate-200/60 bg-white p-3 text-[12px] font-pmedium text-[#0F172A] outline-none transition placeholder:text-slate-400 focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/20"
              />
            </label>
          </FormSection>

          <FormSection icon={Upload} title="Attachments">
            <label className="block text-[10px] font-pmedium uppercase tracking-widest text-slate-500">
              Page URL
              <input
                maxLength={500}
                value={form.pageUrl}
                onChange={(event) => setForm({ ...form, pageUrl: event.target.value })}
                placeholder="e.g. /dashboard"
                className="mt-1.5 h-10 w-full rounded-lg border border-slate-200/60 bg-white px-3 text-[12px] font-pmedium text-[#0F172A] outline-none transition placeholder:text-slate-400 focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/20"
              />
              <span className="mt-1 block text-[10px] font-pmedium normal-case tracking-normal text-slate-400">
                The page you were on when the issue happened.
              </span>
            </label>
            <div className="space-y-2">
              {files.length < MAX_ATTACHMENTS
                ? <AttachmentDropzone id={fileInputId} onFiles={addFiles} />
                : null}
              {attachmentError
                ? <p className="text-[10px] font-pmedium text-rose-500">{attachmentError}</p>
                : null}
              {files.length
                ? <AttachmentDraftList files={files} onRemove={(index) => {
                    setFiles((current) => current.filter((_, position) => position !== index));
                    setAttachmentError("");
                  }} />
                : null}
            </div>
          </FormSection>
        </div>
      </ModalShell>
    </form>
  );
};

const FollowUpModal = ({
  ticket, onClose, onSaved,
}: {
  ticket: SupportTicket;
  onClose: () => void;
  onSaved: (message: string) => Promise<void>;
}) => {
  const fileInputId = useId();
  const [description, setDescription] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [attachmentError, setAttachmentError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!description.trim()) {
      toast.error("Describe what is still unresolved.");
      return;
    }
    setSubmitting(true);
    try {
      const payload = new FormData();
      payload.append("title", `Follow-up: ${ticket.title}`.slice(0, 120));
      payload.append("description", description.trim());
      payload.append("pageUrl", ticket.pageUrl || "");
      payload.append("service", ticket.service || "");
      files.forEach((file) => payload.append("attachments", file));
      await api.post(`/partners/me/support-tickets/${ticket._id}/follow-up`, payload);
      await onSaved("Follow-up issue raised successfully.");
      onClose();
    } catch (error: unknown) {
      toast.error(requestErrorMessage(error, "Could not create the follow-up ticket."));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={submit}>
      <ModalShell
        icon={<AlertCircle size={17} />}
        title="Follow Up Issue"
        subtitle={ticket.ticketId}
        onClose={onClose}
        footer={
          <div className="shrink-0 border-t border-slate-100 bg-white p-3 sm:p-4">
            <button
              type="submit"
              disabled={submitting || !description.trim()}
              className="w-full rounded-xl bg-[#2563EB] py-2.5 text-[10px] font-pmedium uppercase tracking-wider text-white shadow-sm transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {submitting ? "Submitting..." : "Submit Follow Up"}
            </button>
          </div>
        }
      >
        <div className="flex-1 space-y-4 overflow-y-auto bg-slate-50/40 p-3 sm:p-4">
          <FormSection icon={AlertCircle} title="Follow Up">
            <p className="text-[12px] font-pmedium text-slate-500">
              Follow-up for ticket <span className="font-pmedium text-[#0F172A]">{ticket.ticketId}</span>.
            </p>
            <label className="block text-[10px] font-pmedium uppercase tracking-widest text-slate-500">
              Follow Up Message <span className="text-red-400">*</span>
              <textarea
                rows={4}
                maxLength={2000}
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                placeholder="Explain what is still pending or unresolved."
                className="mt-1.5 w-full resize-none rounded-lg border border-slate-200/60 bg-white p-3 text-[12px] font-pmedium text-[#0F172A] outline-none transition placeholder:text-slate-400 focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/20"
              />
            </label>
            <div className="space-y-2">
              {files.length < MAX_ATTACHMENTS ? (
                <AttachmentDropzone
                  id={fileInputId}
                  onFiles={(incoming) => {
                    const merged = mergeAttachments(incoming, files);
                    setFiles(merged.files);
                    setAttachmentError(merged.error);
                  }}
                />
              ) : null}
              {attachmentError ? <p className="text-[10px] font-pmedium text-rose-500">{attachmentError}</p> : null}
              {files.length ? (
                <AttachmentDraftList
                  files={files}
                  onRemove={(index) => {
                    setFiles((current) => current.filter((_, position) => position !== index));
                    setAttachmentError("");
                  }}
                />
              ) : null}
            </div>
          </FormSection>
        </div>
      </ModalShell>
    </form>
  );
};

const TicketDetailsModal = ({
  ticket, closing, onClose, onCloseTicket, onFollowUp,
}: {
  ticket: SupportTicket;
  closing: boolean;
  onClose: () => void;
  onCloseTicket: (ticket: SupportTicket) => void;
  onFollowUp: (ticket: SupportTicket) => void;
}) => {
  const resolved = ["Resolved", "Closed"].includes(ticket.status);
  return (
    <ModalShell
      icon={<AlertCircle size={17} />}
      title={ticket.title || "Ticket Details"}
      subtitle={ticket.ticketId}
      onClose={onClose}
      footer={
        <div className="flex shrink-0 gap-2.5 border-t border-slate-100 bg-slate-50 p-4">
          {ticket.status === "Resolved" ? (
            <>
              <button
                type="button"
                onClick={() => onFollowUp(ticket)}
                disabled={closing}
                className="flex-1 rounded-xl border border-slate-200 bg-white py-2.5 text-[11px] font-pmedium text-slate-600 shadow-sm transition hover:bg-slate-50 disabled:opacity-50"
              >
                Follow Up
              </button>
              <button
                type="button"
                onClick={() => onCloseTicket(ticket)}
                disabled={closing}
                className="flex-1 rounded-xl bg-[#2563EB] py-2.5 text-[11px] font-pmedium text-white shadow-sm transition hover:bg-blue-700 disabled:opacity-50"
              >
                {closing ? "Closing..." : "Close Ticket"}
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={onClose}
              className="w-full rounded-xl bg-[#2563EB] py-2.5 text-[11px] font-pmedium text-white shadow-sm transition hover:bg-blue-700"
            >
              Close
            </button>
          )}
        </div>
      }
    >
      <div className="flex-1 space-y-5 overflow-y-auto p-5 sm:p-6">
        <div>
          <h3 className="mb-3 flex items-center gap-2 border-b border-slate-100 pb-2 text-[10px] font-pmedium uppercase tracking-widest text-slate-500">
            <AlertCircle size={14} /> Ticket Information
          </h3>
          <div className="grid grid-cols-1 gap-4 rounded-2xl border border-slate-100 bg-slate-50/60 p-4 sm:grid-cols-2">
            <InfoField label="Status" value={
              <span className={`inline-flex rounded-full border px-2.5 py-1 text-[9px] uppercase tracking-wider ${statusClass[ticket.status]}`}>
                {statusLabel(ticket.status)}
              </span>
            } />
            <InfoField label="Service" value={serviceLabel(ticket.service)} />
            <InfoField label="Company" value={ticket.companyName || "—"} />
            <InfoField label="Raised On" value={formatDateTime(ticket.createdAt)} />
            <InfoField label="Resolved By" value={ticket.resolvedByName || "—"} />
            <InfoField label="Resolved On" value={resolved ? formatDateTime(ticket.resolvedAt) : "—"} />
          </div>
        </div>

        <div>
          <h3 className="mb-3 flex items-center gap-2 border-b border-slate-100 pb-2 text-[10px] font-pmedium uppercase tracking-widest text-slate-500">
            <FileText size={14} /> Issue Details
          </h3>
          <div className="space-y-4 rounded-2xl border border-slate-100 bg-slate-50/60 p-4">
            <div>
              <p className="mb-1 text-[9px] font-pmedium uppercase tracking-widest text-slate-500">Issue Title</p>
              <p className="text-[12px] font-pmedium text-slate-900">{ticket.title || "—"}</p>
            </div>
            <div>
              <p className="mb-1 text-[9px] font-pmedium uppercase tracking-widest text-slate-500">Description / Follow Up</p>
              <p className="max-h-28 overflow-y-auto whitespace-pre-wrap text-[12px] font-pmedium leading-5 text-slate-700">
                {ticket.description || "—"}
              </p>
            </div>
            {ticket.pageUrl ? (
              <div>
                <p className="mb-1 text-[9px] font-pmedium uppercase tracking-widest text-slate-500">Page URL</p>
                <p className="break-all text-[12px] font-pmedium text-[#2563EB]">{ticket.pageUrl}</p>
              </div>
            ) : null}
            <div>
              <p className="mb-1 text-[9px] font-pmedium uppercase tracking-widest text-slate-500">
                Issue Attachment{(ticket.attachments?.length || 0) > 1 ? "s" : ""}
              </p>
              <StoredAttachmentGrid attachments={ticket.attachments} />
            </div>
          </div>
        </div>

        <div>
          <h3 className="mb-3 flex items-center gap-2 border-b border-slate-100 pb-2 text-[10px] font-pmedium uppercase tracking-widest text-slate-500">
            <CheckCircle2 size={14} /> Resolution
          </h3>
          <div className="space-y-3 rounded-2xl border border-slate-100 bg-slate-50/60 p-4">
            <div>
              <p className="mb-1 text-[9px] font-pmedium uppercase tracking-widest text-slate-500">Resolution Message</p>
              <p className="max-h-28 overflow-y-auto whitespace-pre-wrap text-[12px] font-pmedium leading-5 text-slate-700">
                {ticket.resolutionMessage || "No resolution message yet."}
              </p>
            </div>
            {resolved ? (
              <p className="text-[10px] font-pmedium text-slate-500">
                Handled by {ticket.resolvedByName || "the WONO team"} · {formatDateTime(ticket.resolvedAt)}
              </p>
            ) : null}
          </div>
        </div>
      </div>
    </ModalShell>
  );
};

const CustomerSupportPage = ({ modulePage }: { modulePage?: "raised" | "resolved" }) => {
  const confirm = useAppConfirm();
  const { services } = useAppShell();
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedTab, setSelectedTab] = useState<"raised" | "resolved">("raised");
  const activeTab = modulePage || selectedTab;
  const [statusFilter, setStatusFilter] = useState("All");
  const [searchQuery, setSearchQuery] = useState("");

  // Switching between the two module routes keeps this component mounted (only
  // the content pane re-renders), so reset the filters when the module changes
  // instead of carrying "Open" into the resolved register.
  const [syncedTab, setSyncedTab] = useState(activeTab);
  if (activeTab !== syncedTab) {
    setSyncedTab(activeTab);
    setStatusFilter("All");
    setSearchQuery("");
  }
  const [formModal, setFormModal] = useState<{ mode: "create" } | { mode: "edit"; ticket: SupportTicket } | null>(null);
  const [followUpFor, setFollowUpFor] = useState<SupportTicket | null>(null);
  const [selected, setSelected] = useState<SupportTicket | null>(null);
  const [closing, setClosing] = useState(false);

  const loadTickets = async () => {
    const { data } = await api.get("/partners/me/support-tickets");
    setTickets(Array.isArray(data?.data) ? data.data : []);
  };

  // The shell already owns the partner profile; this page only loads its tickets.
  useEffect(() => {
    let active = true;
    api.get("/partners/me/support-tickets")
      .then(({ data }) => {
        if (active) setTickets(Array.isArray(data?.data) ? data.data : []);
      })
      .catch(() => {
        if (active) toast.error("Could not load support tickets.");
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const raisedTickets = useMemo(
    () => tickets.filter((ticket) => !RESOLVED_STATUSES.includes(ticket.status)),
    [tickets],
  );
  const resolvedTickets = useMemo(
    () => tickets.filter((ticket) => RESOLVED_STATUSES.includes(ticket.status)),
    [tickets],
  );
  const currentTickets = activeTab === "raised" ? raisedTickets : resolvedTickets;

  const visibleTickets = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return currentTickets.filter((ticket) => {
      if (statusFilter !== "All" && ticket.status !== statusFilter) return false;
      if (!query) return true;
      return [
        ticket.ticketId, ticket.title, ticket.description, statusLabel(ticket.status),
        serviceLabel(ticket.service),
      ].some((value) => String(value || "").toLowerCase().includes(query));
    });
  }, [currentTickets, searchQuery, statusFilter]);

  const metricCards = useMemo<MetricCard[]>(() => {
    const countByStatus = (status: TicketStatus) => tickets.filter((ticket) => ticket.status === status).length;
    if (activeTab === "raised") {
      return [
        {
          label: "Total Raised", value: raisedTickets.length, note: "Active support register",
          icon: AlertCircle, tone: "bg-slate-50 text-slate-600",
        },
        {
          label: "Open (Raised)", value: countByStatus("Open"), note: "Awaiting first response",
          icon: AlertTriangle, tone: "bg-amber-50 text-amber-600",
          accent: "border-l-4 border-l-amber-500", labelTone: "text-amber-600",
        },
        {
          label: "Accepted", value: countByStatus("Accepted"), note: "Acknowledged by WONO",
          icon: UserCheck, tone: "bg-violet-50 text-violet-600",
          accent: "border-l-4 border-l-violet-500", labelTone: "text-violet-600",
        },
        {
          label: "In Progress", value: countByStatus("In Progress"), note: "Being worked on now",
          icon: Clock, tone: "bg-blue-50 text-blue-600",
          accent: "border-l-4 border-l-blue-500", labelTone: "text-blue-600",
        },
      ];
    }
    const now = new Date();
    const resolvedThisMonth = resolvedTickets.filter((ticket) => {
      const date = new Date(ticket.resolvedAt || ticket.closedByPartnerAt || ticket.createdAt);
      return date.getFullYear() === now.getFullYear() && date.getMonth() === now.getMonth();
    }).length;
    return [
      {
        label: "Total Resolved", value: resolvedTickets.length, note: `${resolvedThisMonth} this month`,
        icon: AlertCircle, tone: "bg-slate-50 text-slate-600",
      },
      {
        label: "Resolved", value: countByStatus("Resolved"), note: "Solutions delivered",
        icon: CheckCircle2, tone: "bg-emerald-50 text-emerald-600",
        accent: "border-l-4 border-l-emerald-500", labelTone: "text-emerald-600",
      },
      {
        label: "Closed", value: countByStatus("Closed"), note: "Confirmed by you",
        icon: FileText, tone: "bg-slate-100 text-slate-500",
        accent: "border-l-4 border-l-slate-400", labelTone: "text-slate-500",
      },
      {
        label: "Rejected", value: countByStatus("Rejected"), note: "Closed without resolution",
        icon: X, tone: "bg-rose-50 text-rose-600",
        accent: "border-l-4 border-l-rose-500", labelTone: "text-rose-600",
      },
    ];
  }, [activeTab, raisedTickets, resolvedTickets, tickets]);

  const columns = useMemo<SupportColumn<SupportTicket>[]>(() => {
    const base: SupportColumn<SupportTicket>[] = [
      {
        key: "ticket", header: "Ticket ID",
        render: (ticket) => <span className="font-pmedium text-slate-700">{ticket.ticketId}</span>,
      },
      {
        key: "issue", header: "Issue Title", className: "whitespace-normal",
        render: (ticket) => (
          <div className="max-w-[260px]">
            <p className="truncate text-[12px] font-pmedium text-[#0F172A]">{ticket.title}</p>
            <p className="mt-0.5 truncate text-[10px] font-pmedium text-slate-400">{ticket.description}</p>
          </div>
        ),
      },
      { key: "service", header: "Service", render: (ticket) => serviceLabel(ticket.service) },
      { key: "raised", header: "Raised On", render: (ticket) => formatDate(ticket.createdAt) },
    ];
    if (activeTab === "resolved") {
      base.push({
        key: "resolved", header: "Resolved On",
        render: (ticket) => formatDate(ticket.resolvedAt || ticket.closedByPartnerAt),
      });
    }
    base.push({
      key: "status", header: "Status",
      render: (ticket) => (
        <span className={`inline-flex rounded-full border px-2.5 py-1 text-[9px] uppercase tracking-wider ${statusClass[ticket.status]}`}>
          {statusLabel(ticket.status)}
        </span>
      ),
    });
    return base;
  }, [activeTab]);

  // Switching modules starts from the unfiltered register of that module.
  const switchTab = (tab: "raised" | "resolved") => {
    setSelectedTab(tab);
    setStatusFilter("All");
    setSearchQuery("");
  };

  const closeTicket = async (ticket: SupportTicket) => {
    setClosing(true);
    try {
      await api.patch(`/partners/me/support-tickets/${ticket._id}/close`);
      await loadTickets();
      setSelected(null);
      switchTab("resolved");
      toast.success(`Ticket ${ticket.ticketId} closed.`);
    } catch (error: unknown) {
      toast.error(requestErrorMessage(error, "Could not close the ticket."));
    } finally {
      setClosing(false);
    }
  };

  const deleteTicket = async (ticket: SupportTicket) => {
    const approved = await confirm({
      title: "Delete support ticket?",
      message: `This will permanently remove ${ticket.ticketId}. This action cannot be undone.`,
      confirmLabel: "Delete Ticket",
      tone: "danger",
    });
    if (!approved) return;
    try {
      await api.delete(`/partners/me/support-tickets/${ticket._id}`);
      setSelected(null);
      await loadTickets();
      toast.success("Support ticket deleted.");
    } catch (error: unknown) {
      toast.error(requestErrorMessage(error, "Could not delete the support ticket."));
    }
  };

  const afterTicketSaved = async (message: string) => {
    await loadTickets();
    toast.success(message);
  };

  const activeFilters = activeTab === "raised" ? RAISED_FILTERS : RESOLVED_FILTERS;
  const ActiveTabIcon = activeTab === "raised" ? Headphones : CheckCircle2;

  if (loading) return <CustomerSupportSkeleton />;

  return (
    <div className="flex flex-col gap-4">
              {/* Header */}
              <div className="mb-3 flex flex-col items-start justify-between gap-2 md:flex-row md:items-end">
                <div className="min-w-0">
                  <h1 className="flex items-center gap-2 text-lg font-pmedium uppercase tracking-tight text-primary sm:text-xl">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-accent">
                      <ActiveTabIcon size={16} />
                    </span>
                    {activeTab === "raised" ? "Issues Raised" : "Resolved Issues"}
                  </h1>
                  <p className="mt-1 text-xs font-pmedium text-slate-500">
                    {activeTab === "raised"
                      ? "Raise issues to the WONO Team — every ticket is sent for reference and resolution."
                      : "Review resolved, closed and rejected ticket history."}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full border border-blue-100 bg-blue-50 px-3 py-1.5 text-[9px] font-pmedium uppercase tracking-[0.08em] text-blue-600">
                    {currentTickets.length} {activeTab === "raised" ? "active" : "completed"} tickets
                  </span>
                </div>
              </div>

              {/* Stat cards */}
              <div className="mb-3 grid shrink-0 grid-cols-2 gap-3 md:grid-cols-4">
                {metricCards.map(({ label, value, note, icon: Icon, tone, accent, labelTone }) => (
                  <div
                    key={label}
                    className={`flex items-center justify-between gap-3 rounded-2xl border border-slate-100 bg-white p-4 shadow-sm transition-all hover:shadow-md ${accent || ""}`}
                  >
                    <div className="min-w-0">
                      <p className={`mb-1 text-[10px] font-pmedium uppercase tracking-widest ${labelTone || "text-slate-400"}`}>{label}</p>
                      <p className="text-[18px] font-pmedium leading-none text-slate-900">{value}</p>
                      <p className="mt-1.5 truncate text-[9px] font-pmedium text-slate-400">{note}</p>
                    </div>
                    <div className={`shrink-0 rounded-2xl p-2 ${tone}`}><Icon size={16} /></div>
                  </div>
                ))}
              </div>

              {/* Tabs (only when both modules share one page) */}
              {!modulePage ? (
                <div className="mb-3 flex flex-wrap gap-1.5 rounded-2xl border border-slate-100 bg-white p-1 shadow-sm">
                  {([
                    ["raised", "Issues Raised"],
                    ["resolved", "Issue Resolved"],
                  ] as const).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => switchTab(key)}
                      className={`flex-1 rounded-xl px-4 py-2 text-[10px] font-pmedium uppercase tracking-widest transition-all ${
                        activeTab === key ? "bg-[#2563EB] text-white shadow-sm" : "text-slate-500 hover:bg-slate-50 hover:text-slate-900"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              ) : null}

              {/* Register */}
              <SupportDataTable
                columns={columns}
                rows={visibleTickets}
                rowKey={(ticket) => ticket._id}
                emptyIcon={Headphones}
                emptyText={activeTab === "raised" ? "No raised issues found." : "No resolved issues found."}
                searchValue={searchQuery}
                onSearchChange={setSearchQuery}
                searchPlaceholder="Search tickets..."
                onRowClick={(ticket) => setSelected(ticket)}
                filters={
                  <>
                    {activeFilters.map((status) => (
                      <button
                        key={status}
                        type="button"
                        onClick={() => setStatusFilter(status)}
                        className={`whitespace-nowrap rounded-lg px-3 py-2 text-[11px] font-pmedium transition ${
                          statusFilter === status ? "bg-[#2563EB] text-white shadow-sm" : "bg-slate-100 text-slate-500 hover:bg-slate-200/70"
                        }`}
                      >
                        {status === "Open" ? "Raised" : status}
                      </button>
                    ))}
                  </>
                }
                toolbarActions={
                  activeTab === "raised" ? (
                    <button
                      type="button"
                      onClick={() => setFormModal({ mode: "create" })}
                      className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#2563EB] px-3 py-2 text-[10px] font-pmedium uppercase tracking-wider text-white shadow-sm transition hover:bg-blue-700 active:scale-95"
                    >
                      <Plus size={13} strokeWidth={3} /> Raise Issue
                    </button>
                  ) : null
                }
                actions={(ticket) => (
                  <>
                    <button
                      type="button"
                      onClick={() => setSelected(ticket)}
                      className="rounded-lg bg-slate-100 p-1.5 text-slate-600 transition hover:bg-blue-100 hover:text-blue-700"
                      aria-label={`View ${ticket.ticketId}`}
                    >
                      <Eye size={15} />
                    </button>
                    {ticket.status === "Open" ? (
                      <>
                        <button
                          type="button"
                          onClick={() => setFormModal({ mode: "edit", ticket })}
                          className="rounded-lg bg-slate-100 p-1.5 text-slate-600 transition hover:bg-amber-100 hover:text-amber-700"
                          aria-label={`Edit ${ticket.ticketId}`}
                        >
                          <Pencil size={15} />
                        </button>
                        <button
                          type="button"
                          onClick={() => void deleteTicket(ticket)}
                          className="rounded-lg bg-slate-100 p-1.5 text-slate-600 transition hover:bg-rose-100 hover:text-rose-700"
                          aria-label={`Delete ${ticket.ticketId}`}
                        >
                          <Trash2 size={15} />
                        </button>
                      </>
                    ) : null}
                  </>
                )}
              />

      {formModal ? (
        <TicketFormModal
          mode={formModal.mode}
          ticket={formModal.mode === "edit" ? formModal.ticket : undefined}
          services={services}
          onClose={() => setFormModal(null)}
          onSaved={async (message) => {
            switchTab("raised");
            await afterTicketSaved(message);
          }}
        />
      ) : null}

      {followUpFor ? (
        <FollowUpModal
          ticket={followUpFor}
          onClose={() => setFollowUpFor(null)}
          onSaved={async (message) => {
            setSelected(null);
            switchTab("raised");
            await afterTicketSaved(message);
          }}
        />
      ) : null}

      {selected ? (
        <TicketDetailsModal
          ticket={selected}
          closing={closing}
          onClose={() => setSelected(null)}
          onCloseTicket={(ticket) => void closeTicket(ticket)}
          onFollowUp={(ticket) => {
            setSelected(null);
            setFollowUpFor(ticket);
          }}
        />
      ) : null}
    </div>
  );
};

export default CustomerSupportPage;
