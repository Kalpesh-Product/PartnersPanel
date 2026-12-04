import { useEffect, useMemo, useState } from "react";
import { CheckCircle2, Clock3, Eye, FileClock, Plane, UsersRound } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import ModuleHeader from "../components/support/ModuleHeader";
import MetricCardGrid, { type MetricCard } from "../components/support/MetricCardGrid";
import SupportDataTable, { type SupportColumn } from "../components/support/SupportDataTable";
import api from "../lib/axios";
import { getErrorMessage } from "../lib/getErrorMessage";
import { VISA_CASE_STATUS_LABELS, type VisaCase, visaCaseStatusTone } from "../types/visaCase";

const APPLICATION_CASE_STATUSES = ["payment_confirmed", "in_progress", "completed"];

const formatDate = (value?: string) => {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "—"
    : new Intl.DateTimeFormat("en", { day: "2-digit", month: "short", year: "numeric" }).format(date);
};

const VisaApplicationsPage = () => {
  const navigate = useNavigate();
  const [rows, setRows] = useState<VisaCase[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [stage, setStage] = useState("all");

  useEffect(() => {
    let active = true;
    api.get("/partners/me/cases", { params: { service: "visaPartner" } })
      .then(({ data }) => {
        if (active) setRows((Array.isArray(data?.data) ? data.data : []).filter((row: VisaCase) => APPLICATION_CASE_STATUSES.includes(row.status)));
      })
      .catch((error) => {
        if (active) toast.error(getErrorMessage(error, "Could not load Visa applications."));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, []);

  const filteredRows = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return rows.filter((row) => {
      if (stage !== "all" && row.status !== stage) return false;
      if (!needle) return true;
      return [row.caseRef, row.clientSnapshot.fullName, row.requestDetails.visaType,
        row.requestDetails.destinationCountry, row.requestDetails.destinationState]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(needle));
    });
  }, [rows, search, stage]);

  const awaitingStart = rows.filter((row) => row.status === "payment_confirmed").length;
  const active = rows.filter((row) => row.status === "in_progress").length;
  const completed = rows.filter((row) => row.status === "completed").length;
  const applicants = rows.reduce((total, row) => total + Math.max(1, Number(row.requestDetails.travellers) || 1), 0);

  const cards: MetricCard[] = [
    { label: "Paid · Ready to Start", value: awaitingStart, note: awaitingStart ? "Create applicant workspaces" : "No paid cases waiting", icon: FileClock, tone: "bg-amber-50 text-amber-600", accent: "border-l-4 border-l-amber-500", labelTone: "text-amber-600" },
    { label: "Active Applications", value: active, note: "Cases currently being processed", icon: Plane, tone: "bg-blue-50 text-blue-600", accent: "border-l-4 border-l-blue-500", labelTone: "text-blue-600" },
    { label: "Applicants", value: applicants, note: "Across paid Visa Support cases", icon: UsersRound, tone: "bg-violet-50 text-violet-600", accent: "border-l-4 border-l-violet-500", labelTone: "text-violet-600" },
    { label: "Completed Cases", value: completed, note: "Application service delivered", icon: CheckCircle2, tone: "bg-emerald-50 text-emerald-600", accent: "border-l-4 border-l-emerald-500", labelTone: "text-emerald-600" },
  ];

  const columns: SupportColumn<VisaCase>[] = [
    { key: "case", header: "Case", render: (row) => <span className="whitespace-nowrap text-[#1E3D73]">{row.caseRef}</span> },
    { key: "client", header: "Client", render: (row) => <div className="whitespace-nowrap"><p className="text-slate-900">{row.clientSnapshot.fullName}</p><p className="mt-0.5 text-[10px] text-slate-400">{row.clientSnapshot.nationality || "Nationality pending"}</p></div> },
    { key: "service", header: "Visa Service", render: (row) => <span className="whitespace-nowrap">{row.requestDetails.visaType || "Visa Support"}</span> },
    { key: "destination", header: "Destination", render: (row) => <span className="whitespace-nowrap">{[row.requestDetails.destinationCountry, row.requestDetails.destinationState].filter(Boolean).join(" · ") || "—"}</span> },
    { key: "applicants", header: "Applicants", render: (row) => <span className="whitespace-nowrap">{Math.max(1, Number(row.requestDetails.travellers) || 1)}</span> },
    { key: "updated", header: "Last Updated", render: (row) => <span className="whitespace-nowrap">{formatDate(row.updatedAt || row.createdAt)}</span> },
    { key: "status", header: "Stage", render: (row) => <span className={`inline-flex whitespace-nowrap rounded-full border px-2.5 py-1 text-[9px] uppercase tracking-[0.06em] ${visaCaseStatusTone(row.status)}`}>{VISA_CASE_STATUS_LABELS[row.status] || row.status.replaceAll("_", " ")}</span> },
  ];

  return (
    <div className="flex flex-col gap-4 font-pmedium">
      <ModuleHeader
        icon={Plane}
        title="Visa Applications"
        subtitle="Start paid cases, manage each applicant, and keep Visa Support processing visible from intake to completion."
      />
      <MetricCardGrid cards={cards} />
      <SupportDataTable
        columns={columns}
        rows={filteredRows}
        rowKey={(row) => row._id}
        loading={loading}
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search case, client, destination or Visa service..."
        filters={(
          <select value={stage} onChange={(event) => setStage(event.target.value)} className="h-10 rounded-lg border border-slate-200 bg-white px-3 text-[11px] text-slate-600 outline-none focus:border-blue-500">
            <option value="all">All stages</option>
            <option value="payment_confirmed">Ready to start</option>
            <option value="in_progress">In progress</option>
            <option value="completed">Completed</option>
          </select>
        )}
        emptyIcon={Clock3}
        emptyText="No paid Visa Support cases match the current filters."
        actions={(row) => (
          <button type="button" onClick={() => navigate(`/services/visaPartner/applications/${row.caseRef}`)} className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-50 text-blue-600 hover:bg-blue-100" aria-label={`Open application ${row.caseRef}`}>
            <Eye size={15} />
          </button>
        )}
      />
    </div>
  );
};

export default VisaApplicationsPage;
