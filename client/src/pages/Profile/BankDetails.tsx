import { useEffect, useState, type FormEvent } from "react";
import { Landmark, Loader2, Pencil, Save, ShieldCheck, X } from "lucide-react";
import { toast } from "sonner";
import api from "../../lib/axios";
import { getErrorMessage } from "../../lib/getErrorMessage";
import { fieldClassName } from "../../lib/serviceDetailsForm";
import { FieldLabel } from "../../components/PartnerServiceDetailsForm";
import LoadingContainer from "../../components/LoadingContainer";
import { showSuccessAlert } from "../../utils/alerts";
import type { PartnerBankDetails, PartnerProfile } from "./types";

interface BankFormState {
  accountHolderName: string;
  bankName: string;
  accountNumber: string;
  ifscCode: string;
  swiftCode: string;
  branchName: string;
  bankCountry: string;
  currency: string;
  upiId: string;
}

const emptyForm: BankFormState = {
  accountHolderName: "",
  bankName: "",
  accountNumber: "",
  ifscCode: "",
  swiftCode: "",
  branchName: "",
  bankCountry: "",
  currency: "",
  upiId: "",
};

const toForm = (bankDetails?: PartnerBankDetails): BankFormState => ({
  accountHolderName: bankDetails?.accountHolderName || "",
  bankName: bankDetails?.bankName || "",
  accountNumber: bankDetails?.accountNumber || "",
  ifscCode: bankDetails?.ifscCode || "",
  swiftCode: bankDetails?.swiftCode || "",
  branchName: bankDetails?.branchName || "",
  bankCountry: bankDetails?.bankCountry || "",
  currency: bankDetails?.currency || "",
  upiId: bankDetails?.upiId || "",
});

const formatDate = (value?: string | null) => {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? ""
    : new Intl.DateTimeFormat("en", { day: "2-digit", month: "short", year: "numeric" }).format(date);
};

// Same pattern as MyProfile: read-only fields that unlock on Edit, saved via
// its own PATCH endpoint. Master Panel reads this straight off the partner
// record for payouts — this form never triggers a payout itself.
const BankDetails = () => {
  const [profile, setProfile] = useState<PartnerProfile | null>(null);
  const [form, setForm] = useState<BankFormState>(emptyForm);
  const [isEditing, setIsEditing] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    api.get("/partners/me")
      .then(({ data }) => {
        if (!active) return;
        const partner = (data?.data as PartnerProfile) || null;
        if (!partner) return;
        setProfile(partner);
        setForm(toForm(partner.bankDetails));
      })
      .catch((error) => active && toast.error(getErrorMessage(error, "Failed to load your bank details.")))
      .finally(() => active && setLoading(false));
    return () => { active = false; };
  }, []);

  if (loading) return <LoadingContainer height="min-h-[360px]" />;
  if (!profile) return <div className="rounded-xl border border-slate-200 bg-white p-6 text-[13px] font-pmedium text-slate-500">Your bank details could not be loaded. Refresh the page to try again.</div>;

  const updateField = (field: keyof BankFormState, value: string) => setForm((previous) => ({ ...previous, [field]: value }));
  const submittedAt = profile.bankDetails?.submittedAt;

  const cancelEditing = () => {
    setForm(toForm(profile.bankDetails));
    setIsEditing(false);
  };

  const handleSave = async (event: FormEvent) => {
    event.preventDefault();
    if (!form.accountHolderName.trim() || !form.bankName.trim() || !form.accountNumber.trim()) {
      return toast.error("Account holder name, bank name and account number are required.");
    }
    if (!form.ifscCode.trim() && !form.swiftCode.trim()) {
      return toast.error("Provide an IFSC code (domestic) or a SWIFT code (international).");
    }

    setSaving(true);
    try {
      const { data } = await api.patch("/partners/me/bank-details", form);
      const updated = (data?.data as PartnerProfile) || { ...profile, bankDetails: { ...profile.bankDetails, ...form } };
      setProfile(updated);
      setForm(toForm(updated.bankDetails));
      setIsEditing(false);
      await showSuccessAlert("Your bank details have been saved.");
    } catch (error) {
      toast.error(getErrorMessage(error, "Failed to save your bank details."));
    } finally {
      setSaving(false);
    }
  };

  const controlClass = `${fieldClassName()} disabled:cursor-default disabled:border-slate-200 disabled:bg-white disabled:text-slate-700 disabled:opacity-100`;

  return (
    <form onSubmit={handleSave} className="font-pmedium" noValidate>
      <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
        <div className="mb-5 flex flex-col gap-4 border-b border-slate-100 pb-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-[#2563EB]"><Landmark size={20} /></div>
            <div>
              <h2 className="text-lg text-slate-900">Payout Bank Details</h2>
              <p className="mt-1 text-[12px] text-slate-500">Where WONO sends your commission payouts.</p>
              {submittedAt ? (
                <span className="mt-2 inline-flex items-center gap-1 rounded-full border border-emerald-100 bg-emerald-50 px-2.5 py-1 text-[10px] uppercase tracking-wider text-emerald-700">
                  <ShieldCheck size={12} /> Submitted {formatDate(submittedAt)}
                </span>
              ) : (
                <span className="mt-2 inline-flex rounded-full border border-amber-100 bg-amber-50 px-2.5 py-1 text-[10px] uppercase tracking-wider text-amber-700">Not submitted yet</span>
              )}
            </div>
          </div>
          <div className="flex items-center gap-2 self-start sm:self-center">
            {isEditing ? (
              <>
                <button type="button" onClick={cancelEditing} disabled={saving} className="inline-flex h-10 items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-[12px] text-slate-600 hover:bg-slate-50"><X size={15} />Cancel</button>
                <button type="submit" disabled={saving} className="inline-flex h-10 items-center gap-2 rounded-xl bg-[#2563EB] px-5 text-[12px] text-white hover:bg-[#1E3D73] disabled:opacity-60">{saving ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}{saving ? "Saving..." : "Save"}</button>
              </>
            ) : (
              <button type="button" onClick={() => setIsEditing(true)} className="inline-flex h-10 items-center gap-2 rounded-xl bg-[#2563EB] px-5 text-[12px] text-white hover:bg-[#1E3D73]"><Pencil size={15} />{submittedAt ? "Edit" : "Add bank details"}</button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 md:gap-5">
          <div className="flex flex-col"><FieldLabel required>Account Holder Name</FieldLabel><input value={form.accountHolderName} disabled={!isEditing} onChange={(event) => updateField("accountHolderName", event.target.value)} className={controlClass} /></div>
          <div className="flex flex-col"><FieldLabel required>Bank Name</FieldLabel><input value={form.bankName} disabled={!isEditing} onChange={(event) => updateField("bankName", event.target.value)} className={controlClass} /></div>
          <div className="flex flex-col"><FieldLabel required>Account Number</FieldLabel><input value={form.accountNumber} disabled={!isEditing} onChange={(event) => updateField("accountNumber", event.target.value)} className={controlClass} /></div>
          <div className="flex flex-col"><FieldLabel>Branch Name</FieldLabel><input value={form.branchName} disabled={!isEditing} onChange={(event) => updateField("branchName", event.target.value)} className={controlClass} /></div>
          <div className="flex flex-col"><FieldLabel>IFSC Code</FieldLabel><input value={form.ifscCode} disabled={!isEditing} onChange={(event) => updateField("ifscCode", event.target.value.toUpperCase())} className={controlClass} placeholder="Domestic (India) transfers" /></div>
          <div className="flex flex-col"><FieldLabel>SWIFT Code</FieldLabel><input value={form.swiftCode} disabled={!isEditing} onChange={(event) => updateField("swiftCode", event.target.value.toUpperCase())} className={controlClass} placeholder="International transfers" /></div>
          <div className="flex flex-col"><FieldLabel>Bank Country</FieldLabel><input value={form.bankCountry} disabled={!isEditing} onChange={(event) => updateField("bankCountry", event.target.value)} className={controlClass} /></div>
          <div className="flex flex-col"><FieldLabel>Payout Currency</FieldLabel><input value={form.currency} disabled={!isEditing} onChange={(event) => updateField("currency", event.target.value.toUpperCase())} className={controlClass} placeholder="e.g. INR, USD" /></div>
          <div className="flex flex-col"><FieldLabel>UPI ID</FieldLabel><input value={form.upiId} disabled={!isEditing} onChange={(event) => updateField("upiId", event.target.value)} className={controlClass} placeholder="Optional, India only" /></div>
        </div>

        <p className="mt-5 text-[10px] leading-4 text-slate-400">Provide either an IFSC code for domestic transfers or a SWIFT code for international transfers. WONO's master panel uses these details only to send your approved payouts — saving this form does not trigger one.</p>
      </section>
    </form>
  );
};

export default BankDetails;
