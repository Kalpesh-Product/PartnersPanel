import { useEffect, useMemo, useState } from "react";
import { Banknote, CircleDollarSign, Clock3, Eye, ReceiptText, Wallet } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import MetricCardGrid, { type MetricCard } from "../components/support/MetricCardGrid";
import ModuleHeader from "../components/support/ModuleHeader";
import SupportDataTable, { type SupportColumn } from "../components/support/SupportDataTable";
import api from "../lib/axios";
import { getErrorMessage } from "../lib/getErrorMessage";
import type { QuoteVersion, VisaCase } from "../types/visaCase";

type CommissionRecord = {
  _id: string;
  leadRefCode: string;
  amount: number;
  currency: string;
  status: "pending" | "paid";
  dueDate?: string | null;
  paidAt?: string | null;
  note?: string;
  createdAt: string;
};

const money = (amount: number, currency: string) =>
  new Intl.NumberFormat("en", { style: "currency", currency, maximumFractionDigits: 2 }).format(amount || 0);

const date = (value?: string | null) => {
  if (!value) return "—";
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime())
    ? "—"
    : new Intl.DateTimeFormat("en", { day: "2-digit", month: "short", year: "numeric" }).format(parsed);
};

const acceptedQuote = (record?: VisaCase): QuoteVersion | undefined =>
  record?.quoteVersions?.find((quote) => quote.status === "accepted") || record?.quoteVersions?.at(-1);

const VisaCommissionWalletPage = () => {
  const navigate = useNavigate();
  const [records, setRecords] = useState<CommissionRecord[]>([]);
  const [cases, setCases] = useState<VisaCase[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("all");
  const [currency, setCurrency] = useState("all");

  useEffect(() => {
    let active = true;
    Promise.all([
      api.get("/partners/me/commissions", { params: { service: "visaPartner" } }),
      api.get("/partners/me/cases", { params: { service: "visaPartner" } }),
    ])
      .then(([commissionResponse, caseResponse]) => {
        if (!active) return;
        setRecords(Array.isArray(commissionResponse.data?.data) ? commissionResponse.data.data : []);
        setCases(Array.isArray(caseResponse.data?.data) ? caseResponse.data.data : []);
      })
      .catch((error) => {
        if (active) toast.error(getErrorMessage(error, "Could not load the Visa commission wallet."));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, []);

  const caseByRef = useMemo(() => new Map(cases.map((record) => [record.caseRef, record])), [cases]);
  const currencies = useMemo(() => Array.from(new Set(records.map((record) => record.currency))).sort(), [records]);
  const visibleRecords = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return records.filter((record) => {
      if (status !== "all" && record.status !== status) return false;
      if (currency !== "all" && record.currency !== currency) return false;
      if (!needle) return true;
      const linkedCase = caseByRef.get(record.leadRefCode);
      return [record.leadRefCode, linkedCase?.clientSnapshot.fullName, linkedCase?.requestDetails.destinationCountry]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(needle));
    });
  }, [caseByRef, currency, records, search, status]);

  const totals = (recordStatus: CommissionRecord["status"]) => {
    const matches = records.filter((record) => record.status === recordStatus && (currency === "all" || record.currency === currency));
    const grouped = new Map<string, number>();
    matches.forEach((record) => grouped.set(record.currency, (grouped.get(record.currency) || 0) + record.amount));
    if (!grouped.size) return currency === "all" ? "—" : money(0, currency);
    if (grouped.size === 1) {
      const [entryCurrency, amount] = Array.from(grouped.entries())[0];
      return money(amount, entryCurrency);
    }
    return `${grouped.size} currencies`;
  };

  const nextDue = records
    .filter((record) => record.status === "pending" && record.dueDate)
    .sort((left, right) => new Date(left.dueDate || 0).getTime() - new Date(right.dueDate || 0).getTime())[0];

  const cards: MetricCard[] = [
    { label: "Pending Earnings", value: totals("pending"), note: `${records.filter((record) => record.status === "pending").length} records awaiting settlement`, icon: Clock3, tone: "bg-amber-50 text-amber-600", accent: "border-l-4 border-l-amber-500", labelTone: "text-amber-600" },
    { label: "Paid Earnings", value: totals("paid"), note: `${records.filter((record) => record.status === "paid").length} settled records`, icon: CircleDollarSign, tone: "bg-emerald-50 text-emerald-600", accent: "border-l-4 border-l-emerald-500", labelTone: "text-emerald-600" },
    { label: "Paid Visa Cases", value: records.length, note: "Commission records linked to payments", icon: ReceiptText, tone: "bg-blue-50 text-blue-600", accent: "border-l-4 border-l-blue-500", labelTone: "text-blue-600" },
    { label: "Next Due Date", value: nextDue ? date(nextDue.dueDate) : "—", note: nextDue ? nextDue.leadRefCode : "No payout date scheduled", icon: Banknote, tone: "bg-violet-50 text-violet-600", accent: "border-l-4 border-l-violet-500", labelTone: "text-violet-600" },
  ];

  const columns: SupportColumn<CommissionRecord>[] = [
    { key: "case", header: "Case", render: (record) => <span className="text-[#1E3D73]">{record.leadRefCode || "—"}</span> },
    { key: "client", header: "Client", render: (record) => caseByRef.get(record.leadRefCode)?.clientSnapshot.fullName || "—" },
    { key: "gross", header: "Gross Quote", render: (record) => {
      const quote = acceptedQuote(caseByRef.get(record.leadRefCode));
      return quote ? money(quote.totalAmount ?? quote.amount, quote.currency) : "—";
    } },
    { key: "fee", header: "WONO Fee", render: (record) => {
      const quote = acceptedQuote(caseByRef.get(record.leadRefCode));
      return quote ? `${quote.platformFeePercent || 0}%` : "—";
    } },
    { key: "earnings", header: "Your Earnings", render: (record) => <span className="text-emerald-700">{money(record.amount, record.currency)}</span> },
    { key: "status", header: "Settlement", render: (record) => <span className={`inline-flex rounded-full border px-2.5 py-1 text-[9px] uppercase tracking-[0.06em] ${record.status === "paid" ? "border-emerald-200 bg-emerald-50 text-emerald-700" : "border-amber-200 bg-amber-50 text-amber-700"}`}>{record.status}</span> },
    { key: "date", header: "Due / Paid", render: (record) => date(record.status === "paid" ? record.paidAt : record.dueDate) },
  ];

  return (
    <div className="flex flex-col gap-4 font-pmedium">
      <ModuleHeader icon={Wallet} title="Visa Commission Wallet" subtitle="Track earnings created from paid Visa Support quotes and their settlement status." />
      <MetricCardGrid cards={cards} />
      <SupportDataTable
        columns={columns}
        rows={visibleRecords}
        rowKey={(record) => record._id}
        loading={loading}
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search case, client or destination..."
        filters={<><select value={currency} onChange={(event) => setCurrency(event.target.value)} className="h-10 rounded-lg border border-slate-200 bg-white px-3 text-[11px] text-slate-600 outline-none focus:border-blue-500"><option value="all">All currencies</option>{currencies.map((item) => <option key={item} value={item}>{item}</option>)}</select><select value={status} onChange={(event) => setStatus(event.target.value)} className="h-10 rounded-lg border border-slate-200 bg-white px-3 text-[11px] text-slate-600 outline-none focus:border-blue-500"><option value="all">All settlements</option><option value="pending">Pending</option><option value="paid">Paid</option></select></>}
        emptyIcon={Wallet}
        emptyText="Commission records appear automatically after a Visa Support payment is confirmed."
        actions={(record) => <button type="button" onClick={() => navigate(`/services/visaPartner/applications/${record.leadRefCode}`)} className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-50 text-blue-600 hover:bg-blue-100" aria-label={`Open ${record.leadRefCode}`}><Eye size={15} /></button>}
      />
    </div>
  );
};

export default VisaCommissionWalletPage;
