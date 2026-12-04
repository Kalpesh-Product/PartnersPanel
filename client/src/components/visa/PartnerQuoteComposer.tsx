import { useEffect, useMemo, useState } from "react";
import { CalendarDays, Check, CheckCircle2, ChevronDown, Plus, Send, Sparkles, X } from "lucide-react";
import { toast } from "sonner";
import api from "../../lib/axios";
import { getErrorMessage } from "../../lib/getErrorMessage";

type PartnerQuoteComposerProps<T> = {
  caseRef: string;
  onSubmitted: (updatedCase: T) => void;
};

type ChecklistPickerProps = {
  label: string;
  required?: boolean;
  options: string[];
  selected: string[];
  customValue: string;
  onCustomValueChange: (value: string) => void;
  onToggle: (value: string) => void;
  onAddCustom: () => void;
  onRemove: (value: string) => void;
};

const currencies = ["USD", "EUR", "GBP", "SGD", "INR", "AED"];
const inclusionOptions = [
  "Eligibility assessment",
  "Personalised document checklist",
  "Document review",
  "Application preparation",
  "Form filling assistance",
  "Embassy appointment guidance",
  "Submission support",
  "Application status follow-up",
  "Interview preparation",
];
const exclusionOptions = [
  "Government or embassy fees",
  "Translation charges",
  "Notarisation or apostille",
  "Courier charges",
  "Travel insurance",
  "Flight or accommodation reservations",
];

const numberValue = (value: string) => {
  const parsed = Number(value || 0);
  return Number.isFinite(parsed) ? Math.max(0, parsed) : 0;
};

const ChecklistPicker = ({
  label,
  required,
  options,
  selected,
  customValue,
  onCustomValueChange,
  onToggle,
  onAddCustom,
  onRemove,
}: ChecklistPickerProps) => (
  <div className="text-[10px] uppercase tracking-[0.08em] text-slate-500">
    {label} {required ? <span className="text-rose-500">*</span> : null}
    <details className="group mt-1.5 rounded-lg border border-slate-200 bg-white open:border-blue-200 open:ring-2 open:ring-blue-50">
      <summary className="flex min-h-10 cursor-pointer list-none items-center justify-between gap-3 px-3 text-[11px] normal-case tracking-normal text-slate-700">
        <span>{selected.length ? `${selected.length} selected` : `Choose ${label.toLowerCase()}`}</span>
        <ChevronDown size={15} className="text-slate-400 transition group-open:rotate-180" />
      </summary>
      <div className="border-t border-slate-100 p-2">
        <div className="max-h-48 space-y-1 overflow-y-auto pr-1">
          {options.map((option) => {
            const active = selected.includes(option);
            return (
              <button
                key={option}
                type="button"
                onClick={() => onToggle(option)}
                className={`flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-[10px] normal-case tracking-normal transition ${active ? "bg-blue-50 text-blue-700" : "text-slate-600 hover:bg-slate-50"}`}
              >
                <span className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${active ? "border-blue-600 bg-blue-600 text-white" : "border-slate-300 bg-white"}`}>
                  {active ? <Check size={11} /> : null}
                </span>
                {option}
              </button>
            );
          })}
        </div>
        <div className="mt-2 flex gap-2 border-t border-slate-100 pt-2">
          <input
            value={customValue}
            onChange={(event) => onCustomValueChange(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                onAddCustom();
              }
            }}
            placeholder="Add another item"
            className="h-9 min-w-0 flex-1 rounded-md border border-slate-200 px-2.5 text-[10px] normal-case tracking-normal outline-none focus:border-blue-500"
          />
          <button type="button" onClick={onAddCustom} className="inline-flex h-9 items-center gap-1 rounded-md bg-slate-900 px-3 text-[10px] normal-case tracking-normal text-white">
            <Plus size={12} /> Add
          </button>
        </div>
      </div>
    </details>
    {selected.length ? (
      <div className="mt-2 flex flex-wrap gap-1.5">
        {selected.map((item) => (
          <span key={item} className="inline-flex items-center gap-1 rounded-full border border-blue-100 bg-blue-50 px-2 py-1 text-[9px] normal-case tracking-normal text-blue-700">
            {item}
            <button type="button" onClick={() => onRemove(item)} aria-label={`Remove ${item}`}><X size={10} /></button>
          </span>
        ))}
      </div>
    ) : null}
  </div>
);

const PartnerQuoteComposer = <T,>({ caseRef, onSubmitted }: PartnerQuoteComposerProps<T>) => {
  const [serviceFee, setServiceFee] = useState("");
  const [governmentFee, setGovernmentFee] = useState("");
  const [otherCharges, setOtherCharges] = useState("");
  const [discount, setDiscount] = useState("");
  const [taxRate, setTaxRate] = useState("");
  const [currency, setCurrency] = useState("USD");
  const [expectedTimeline, setExpectedTimeline] = useState("");
  const [validUntil, setValidUntil] = useState("");
  const [paymentTerms, setPaymentTerms] = useState("");
  const [inclusions, setInclusions] = useState<string[]>(["Eligibility assessment", "Personalised document checklist", "Document review"]);
  const [exclusions, setExclusions] = useState<string[]>(["Government or embassy fees", "Translation charges"]);
  const [customInclusion, setCustomInclusion] = useState("");
  const [customExclusion, setCustomExclusion] = useState("");
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [commissionPercent, setCommissionPercent] = useState(0);

  useEffect(() => {
    api.get("/partners/plans").then(({ data }) => {
      setCommissionPercent(Number(data?.data?.visaServiceCommissionPercent) || 0);
    }).catch(() => undefined);
  }, []);

  const minimumDate = useMemo(() => {
    const date = new Date();
    date.setDate(date.getDate() + 1);
    return date.toISOString().slice(0, 10);
  }, []);

  const totals = useMemo(() => {
    const gross = numberValue(serviceFee) + numberValue(governmentFee) + numberValue(otherCharges);
    const subtotal = Math.max(0, gross - numberValue(discount));
    const tax = subtotal * (numberValue(taxRate) / 100);
    const total = subtotal + tax;
    const platformFee = total * (commissionPercent / 100);
    return { gross, subtotal, tax, total, platformFee, clientTotal: total + platformFee };
  }, [commissionPercent, discount, governmentFee, otherCharges, serviceFee, taxRate]);

  const toggleItem = (item: string, selected: string[], setter: (items: string[]) => void) => {
    setter(selected.includes(item) ? selected.filter((entry) => entry !== item) : [...selected, item]);
  };

  const addCustomItem = (value: string, selected: string[], setter: (items: string[]) => void, clear: () => void) => {
    const cleaned = value.trim();
    if (cleaned && !selected.some((item) => item.toLowerCase() === cleaned.toLowerCase())) setter([...selected, cleaned]);
    clear();
  };

  const submitQuote = async () => {
    if (numberValue(serviceFee) <= 0) {
      toast.error("Enter a valid professional service fee.");
      return;
    }
    if (numberValue(discount) > totals.gross) {
      toast.error("Discount cannot exceed the quote subtotal.");
      return;
    }
    if (numberValue(taxRate) > 100) {
      toast.error("Tax rate cannot be more than 100%.");
      return;
    }
    if (!expectedTimeline.trim() || !validUntil || !inclusions.length) {
      toast.error("Add the timeline, validity date, and at least one included service.");
      return;
    }

    setSubmitting(true);
    try {
      const { data } = await api.post(`/partners/me/cases/${caseRef}/quotes`, {
        serviceFee: numberValue(serviceFee),
        governmentFee: numberValue(governmentFee),
        otherCharges: numberValue(otherCharges),
        discount: numberValue(discount),
        taxRate: numberValue(taxRate),
        currency,
        expectedTimeline: expectedTimeline.trim(),
        validUntil,
        inclusions,
        exclusions,
        paymentTerms: paymentTerms.trim(),
        notes: notes.trim(),
      });
      onSubmitted(data.data);
      toast.success("Quote sent to the client for review.");
    } catch (error) {
      toast.error(getErrorMessage(error, "Could not send this quote."));
    } finally {
      setSubmitting(false);
    }
  };

  const fieldClass = "mt-1.5 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-[11px] text-slate-800 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100";
  const textareaClass = "mt-1.5 min-h-20 w-full rounded-lg border border-slate-200 bg-white p-3 text-[11px] text-slate-800 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100";

  return (
    <section className="overflow-hidden rounded-xl border border-blue-100 bg-white">
      <div className="flex items-start gap-3 border-b border-blue-100 bg-gradient-to-r from-blue-50 to-cyan-50 px-4 py-4">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-blue-600 text-white"><Sparkles size={17} /></span>
        <div>
          <p className="font-pmedium text-[12px] text-[#1E3D73]">Lead accepted — prepare the client quote</p>
          <p className="mt-1 text-[10px] leading-4 text-slate-500">Build a clear fee breakdown, choose what is included, and set the service timeline before sending it to the client.</p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 p-4 sm:grid-cols-2">
        <label className="text-[10px] uppercase tracking-[0.08em] text-slate-500">
          Professional service fee <span className="text-rose-500">*</span>
          <div className="mt-1.5 flex">
            <select value={currency} onChange={(event) => setCurrency(event.target.value)} className="h-10 rounded-l-lg border border-r-0 border-slate-200 bg-slate-50 px-3 text-[11px] text-slate-700 outline-none focus:border-blue-500">
              {currencies.map((item) => <option key={item} value={item}>{item}</option>)}
            </select>
            <input type="number" min="0.01" step="0.01" value={serviceFee} onChange={(event) => setServiceFee(event.target.value)} placeholder="0.00" className="h-10 min-w-0 flex-1 rounded-r-lg border border-slate-200 px-3 text-[11px] text-slate-800 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100" />
          </div>
        </label>
        <label className="text-[10px] uppercase tracking-[0.08em] text-slate-500">Government / embassy fee<input type="number" min="0" step="0.01" value={governmentFee} onChange={(event) => setGovernmentFee(event.target.value)} placeholder="0.00" className={fieldClass} /></label>
        <label className="text-[10px] uppercase tracking-[0.08em] text-slate-500">Other charges<input type="number" min="0" step="0.01" value={otherCharges} onChange={(event) => setOtherCharges(event.target.value)} placeholder="0.00" className={fieldClass} /></label>
        <label className="text-[10px] uppercase tracking-[0.08em] text-slate-500">Discount<input type="number" min="0" step="0.01" value={discount} onChange={(event) => setDiscount(event.target.value)} placeholder="0.00" className={fieldClass} /></label>
        <label className="text-[10px] uppercase tracking-[0.08em] text-slate-500">Tax rate (%)<input type="number" min="0" max="100" step="0.01" value={taxRate} onChange={(event) => setTaxRate(event.target.value)} placeholder="0" className={fieldClass} /></label>
        <div className="rounded-lg border border-blue-100 bg-blue-50/70 px-3 py-2.5">
          <div className="flex items-center justify-between text-[10px] text-slate-500"><span>Subtotal after discount</span><span>{currency} {totals.subtotal.toFixed(2)}</span></div>
          <div className="mt-1 flex items-center justify-between text-[10px] text-slate-500"><span>Tax</span><span>{currency} {totals.tax.toFixed(2)}</span></div>
          <div className="mt-2 flex items-center justify-between border-t border-blue-100 pt-2 font-pmedium text-[12px] text-emerald-700"><span>You'll receive</span><span>{currency} {totals.total.toFixed(2)}</span></div>
          {commissionPercent > 0 ? (
            <>
              <div className="mt-2 flex items-center justify-between border-t border-blue-100 pt-2 text-[10px] text-slate-500"><span>+ WONO platform fee ({commissionPercent}%, added for the client)</span><span>{currency} {totals.platformFee.toFixed(2)}</span></div>
              <div className="mt-1 flex items-center justify-between font-pmedium text-[11px] text-blue-800"><span>Client pays</span><span>{currency} {totals.clientTotal.toFixed(2)}</span></div>
            </>
          ) : null}
        </div>
        <label className="text-[10px] uppercase tracking-[0.08em] text-slate-500">Expected timeline <span className="text-rose-500">*</span><input value={expectedTimeline} onChange={(event) => setExpectedTimeline(event.target.value)} placeholder="Example: 7–10 business days" className={fieldClass} /></label>
        <label className="text-[10px] uppercase tracking-[0.08em] text-slate-500">Quote valid until <span className="text-rose-500">*</span><div className="relative"><input type="date" min={minimumDate} value={validUntil} onChange={(event) => setValidUntil(event.target.value)} className={`${fieldClass} pr-10`} /><CalendarDays size={15} className="pointer-events-none absolute right-3 top-4 text-slate-400" /></div></label>

        <ChecklistPicker label="Included services" required options={inclusionOptions} selected={inclusions} customValue={customInclusion} onCustomValueChange={setCustomInclusion} onToggle={(item) => toggleItem(item, inclusions, setInclusions)} onAddCustom={() => addCustomItem(customInclusion, inclusions, setInclusions, () => setCustomInclusion(""))} onRemove={(item) => setInclusions(inclusions.filter((entry) => entry !== item))} />
        <ChecklistPicker label="Exclusions" options={exclusionOptions} selected={exclusions} customValue={customExclusion} onCustomValueChange={setCustomExclusion} onToggle={(item) => toggleItem(item, exclusions, setExclusions)} onAddCustom={() => addCustomItem(customExclusion, exclusions, setExclusions, () => setCustomExclusion(""))} onRemove={(item) => setExclusions(exclusions.filter((entry) => entry !== item))} />

        <label className="text-[10px] uppercase tracking-[0.08em] text-slate-500 sm:col-span-2">Payment terms<textarea value={paymentTerms} onChange={(event) => setPaymentTerms(event.target.value)} placeholder="Example: Full payment after quote acceptance and before application preparation begins." className={textareaClass} /></label>
        <label className="text-[10px] uppercase tracking-[0.08em] text-slate-500 sm:col-span-2">Notes for the client<textarea value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="Add assumptions, dependencies, or other useful information." className={textareaClass} /></label>
        <div className="flex items-center rounded-lg border border-emerald-100 bg-emerald-50 px-3 py-2.5 text-[10px] leading-4 text-emerald-700 sm:col-span-2"><CheckCircle2 size={15} className="mr-2 shrink-0" />The client sees the service scope and fee breakdown. Their private contact details remain hidden.</div>
      </div>
      <div className="flex items-center justify-between gap-3 border-t border-slate-100 bg-slate-50/70 px-4 py-3">
        <p className="text-[9px] leading-4 text-slate-400">Submitting creates a versioned quote and moves this case to client review.</p>
        <button type="button" disabled={submitting} onClick={() => void submitQuote()} className="inline-flex shrink-0 items-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 font-pmedium text-[11px] text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"><Send size={14} /> {submitting ? "Sending..." : "Send Quote to Client"}</button>
      </div>
    </section>
  );
};

export default PartnerQuoteComposer;
