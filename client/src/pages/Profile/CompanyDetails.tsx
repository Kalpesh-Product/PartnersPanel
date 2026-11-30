import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { Building2, Camera, Eye, Loader2, Pencil, Save, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import api from "../../lib/axios";
import { getErrorMessage } from "../../lib/getErrorMessage";
import {
  PARTNER_SERVICES,
  SERVICE_LABELS,
  type PartnerService,
} from "../../lib/partnerServices";
import {
  emptyServiceForm,
  requiredServiceFields,
  type ServiceFormState,
} from "../../lib/serviceDetailsForm";
import { showSuccessAlert } from "../../utils/alerts";
import LoadingContainer from "../../components/LoadingContainer";
import ServiceDetailsFields from "../../components/PartnerServiceDetailsForm";
import ProfileImagePreview from "../../components/ProfileImagePreview";
import type { PartnerProfile } from "./types";

const isPartnerService = (value: string): value is PartnerService =>
  (PARTNER_SERVICES as readonly string[]).includes(value);

const toFormState = (entry: Partial<ServiceFormState>): ServiceFormState => ({
  ...emptyServiceForm(),
  companyName: entry.companyName || "",
  countryOfOrigin: entry.countryOfOrigin || "",
  state: entry.state || "",
  city: entry.city || "",
  address: entry.address || "",
  website: entry.website || "",
  servicesOffered: entry.servicesOffered || [],
  marketsServed: entry.marketsServed || [],
});

// Company Details is the partner-panel equivalent of HostPanel's Company
// Profile: it reuses the exact service-details fields from account setup, but
// is editable after approval and saves back to the partner record.
const CompanyDetails = () => {
  const [profile, setProfile] = useState<PartnerProfile | null>(null);
  const [forms, setForms] = useState<Record<string, ServiceFormState>>({});
  const [selectedService, setSelectedService] = useState<PartnerService | "">("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [logoPreviewOpen, setLogoPreviewOpen] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [removingLogo, setRemovingLogo] = useState(false);
  const [showValidationErrors, setShowValidationErrors] = useState(false);
  const logoInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let active = true;
    api
      .get("/partners/me")
      .then(({ data }) => {
        if (!active) return;
        const partner = (data?.data as PartnerProfile) || null;
        if (!partner) return;
        const services = (partner.services || []).filter((entry) => isPartnerService(entry.service));
        const nextForms: Record<string, ServiceFormState> = {};
        services.forEach((entry) => {
          nextForms[entry.service] = toFormState(entry);
        });
        setProfile(partner);
        setForms(nextForms);
        setSelectedService(services[0]?.service || "");
      })
      .catch((error) => {
        if (active) toast.error(getErrorMessage(error, "Failed to load company details."));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  if (loading) return <LoadingContainer height="min-h-[360px]" />;
  if (!profile) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-6 text-[13px] font-pmedium text-slate-500">
        Company details could not be loaded. Refresh the page to try again.
      </div>
    );
  }

  const services = profile.services.filter((entry) => isPartnerService(entry.service));

  if (services.length === 0) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-6">
        <h2 className="text-lg font-pmedium text-[#1E3D73]">Company Details</h2>
        <p className="mt-2 text-[13px] font-pmedium text-slate-500">
          No approved Value Added Services are linked to your account yet. Request access first, then add your company details.
        </p>
      </div>
    );
  }

  const updateField = (service: string, field: keyof ServiceFormState, value: string | string[] | boolean) => {
    setForms((previous) => ({
      ...previous,
      [service]: { ...(previous[service] || emptyServiceForm()), [field]: value },
    }));
  };

  const handleSave = async (event: FormEvent) => {
    event.preventDefault();
    setShowValidationErrors(true);
    const hasMissing = services.some((entry) =>
      requiredServiceFields.some((field) => !String(forms[entry.service]?.[field] || "").trim()),
    );
    if (hasMissing) {
      toast.error("Please complete the highlighted required fields.");
      return;
    }

    setSaving(true);
    try {
      const agreement = profile.agreementAcceptance;
      const { data } = await api.put("/partners/me/profile", {
        linkedinProfile: profile.linkedinProfile || "",
        services: services.map((entry) => {
          const form = forms[entry.service] || emptyServiceForm();
          return {
            service: entry.service,
            companyName: form.companyName.trim(),
            countryOfOrigin: form.countryOfOrigin,
            state: form.state,
            city: form.city,
            address: form.address.trim(),
            website: form.website.trim(),
            servicesOffered: form.servicesOffered,
            marketsServed: form.marketsServed,
          };
        }),
        agreementAcceptance: agreement
          ? {
              accepted: Boolean(agreement.accepted),
              signedDocument: agreement.signedDocument || null,
              businessDocuments: agreement.businessDocuments || [],
            }
          : undefined,
      });
      const updatedProfile = (data?.data as PartnerProfile) || profile;
      setProfile(updatedProfile);
      window.dispatchEvent(new CustomEvent("partner-profile-updated", { detail: updatedProfile }));
      setShowValidationErrors(false);
      setIsEditing(false);
      await showSuccessAlert("Company details updated successfully.");
    } catch (error) {
      toast.error(getErrorMessage(error, "Failed to save company details."));
    } finally {
      setSaving(false);
    }
  };

  const activeForm = selectedService ? forms[selectedService] || emptyServiceForm() : emptyServiceForm();
  const activeServiceProfile = services.find((entry) => entry.service === selectedService);
  const activeLogo = activeServiceProfile?.companyLogo?.url || "";
  const companyInitial = (activeForm.companyName || SERVICE_LABELS[selectedService as PartnerService] || "C").charAt(0).toUpperCase();

  const handleLogoChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file || !selectedService) return;
    if (file.size > 2 * 1024 * 1024) {
      toast.error("Company logo must be 2 MB or smaller.");
      return;
    }
    setUploadingLogo(true);
    try {
      const imageData = new FormData();
      imageData.append("kind", "companyLogo");
      imageData.append("service", selectedService);
      imageData.append("file", file);
      const { data } = await api.patch("/partners/me/profile-image", imageData);
      const updated = {
        ...profile,
        services: profile.services.map((entry) => entry.service === selectedService ? { ...entry, companyLogo: data?.data } : entry),
      };
      setProfile(updated);
      window.dispatchEvent(new CustomEvent("partner-profile-updated", { detail: updated }));
      toast.success("Company logo updated.");
    } catch (error) {
      toast.error(getErrorMessage(error, "Failed to update company logo."));
    } finally {
      setUploadingLogo(false);
      event.target.value = "";
    }
  };

  const removeLogo = async () => {
    if (!selectedService || !activeLogo || !window.confirm("Remove this company logo?")) return;
    setRemovingLogo(true);
    try {
      const { data } = await api.delete("/partners/me/profile-image", { data: { kind: "companyLogo", service: selectedService } });
      const updated = (data?.data as PartnerProfile) || {
        ...profile,
        services: profile.services.map((entry) => entry.service === selectedService ? { ...entry, companyLogo: null } : entry),
      };
      setProfile(updated);
      setLogoPreviewOpen(false);
      window.dispatchEvent(new CustomEvent("partner-profile-updated", { detail: updated }));
      toast.success("Company logo removed.");
    } catch (error) {
      toast.error(getErrorMessage(error, "Failed to remove company logo."));
    } finally {
      setRemovingLogo(false);
    }
  };

  const cancelEditing = () => {
    const resetForms: Record<string, ServiceFormState> = {};
    services.forEach((entry) => { resetForms[entry.service] = toFormState(entry); });
    setForms(resetForms);
    setShowValidationErrors(false);
    setIsEditing(false);
  };

  return (
    <form onSubmit={handleSave} className="flex flex-col gap-4 font-pmedium" noValidate>
      <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
        <div className="mb-4 flex flex-col gap-4 border-b border-slate-100 pb-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <button type="button" onClick={() => activeLogo && setLogoPreviewOpen(true)} className="relative flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-blue-50 text-xl text-[#2563EB] ring-1 ring-blue-100" aria-label={activeLogo ? "View company logo" : "Company logo placeholder"}>
              {activeLogo ? <img src={activeLogo} alt="Company logo" className="h-full w-full object-contain" /> : companyInitial || <Building2 size={24} />}
            </button>
            <input ref={logoInputRef} type="file" accept="image/png,image/jpeg,image/webp" onChange={handleLogoChange} className="hidden" />
            <div>
              <p className="text-[10px] uppercase tracking-[0.2em] text-[#2563EB]">Company profile</p>
              <h2 className="text-lg text-slate-900">{activeForm.companyName || "Company Details"}</h2>
              <p className="mt-1 text-[12px] text-slate-500">{selectedService ? SERVICE_LABELS[selectedService] : "Approved partner service"}</p>
              {(activeLogo || isEditing) ? <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px]">
                {activeLogo ? <button type="button" onClick={() => setLogoPreviewOpen(true)} className="inline-flex items-center gap-1 text-slate-600 hover:text-[#2563EB]"><Eye size={13} />View</button> : null}
                {isEditing ? <><button type="button" onClick={() => logoInputRef.current?.click()} disabled={uploadingLogo} className="inline-flex items-center gap-1 text-[#2563EB] disabled:opacity-60">{uploadingLogo ? <Loader2 size={13} className="animate-spin" /> : <Camera size={13} />}{activeLogo ? "Change" : "Add logo"}</button>{activeLogo ? <button type="button" onClick={removeLogo} disabled={removingLogo} className="inline-flex items-center gap-1 text-rose-600 disabled:opacity-60">{removingLogo ? <Loader2 size={13} className="animate-spin" /> : <Trash2 size={13} />}Remove</button> : null}</> : null}
              </div> : null}
            </div>
          </div>
          <div className="flex items-center gap-2 self-start sm:self-center">
            {isEditing ? <><button type="button" onClick={cancelEditing} disabled={saving} className="inline-flex h-10 items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-[12px] text-slate-600 hover:bg-slate-50"><X size={15} />Cancel</button><button type="submit" disabled={saving} className="inline-flex h-10 items-center gap-2 rounded-xl bg-[#2563EB] px-5 text-[12px] text-white hover:bg-[#1E3D73] disabled:opacity-60">{saving ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}{saving ? "Saving..." : "Save"}</button></> : <button type="button" onClick={() => setIsEditing(true)} className="inline-flex h-10 items-center gap-2 rounded-xl bg-[#2563EB] px-5 text-[12px] text-white hover:bg-[#1E3D73]"><Pencil size={15} />Edit</button>}
          </div>
        </div>

        {services.length > 1 ? (
          <div className="mb-5 flex flex-wrap gap-2">
            {services.map((entry) => (
              <button
                key={entry.service}
                type="button"
                onClick={() => setSelectedService(entry.service)}
                className={`rounded-xl border px-3.5 py-2 text-[12px] font-pmedium transition-colors ${
                  selectedService === entry.service
                    ? "border-[#2563EB] bg-[#2563EB] text-white"
                    : "border-slate-200 bg-white text-slate-600 hover:border-blue-200 hover:text-[#2563EB]"
                }`}
              >
                {SERVICE_LABELS[entry.service]}
              </button>
            ))}
          </div>
        ) : null}

        {selectedService ? (
          <fieldset disabled={!isEditing} className={!isEditing ? "[&_input]:cursor-default [&_select]:cursor-default [&_button]:cursor-default" : ""}>
            <ServiceDetailsFields
              service={selectedService}
              value={activeForm}
              fullName={profile.fullName}
              currentCountry={profile.currentCountry || ""}
              showValidationErrors={showValidationErrors}
              onChange={(field, next) => updateField(selectedService, field, next)}
              showHeading={false}
            />
          </fieldset>
        ) : null}
      </section>
      <ProfileImagePreview open={logoPreviewOpen} src={activeLogo} alt="Company logo" onClose={() => setLogoPreviewOpen(false)} />
    </form>
  );
};

export default CompanyDetails;
