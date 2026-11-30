import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, ArrowRight, Loader2, X } from "lucide-react";
import { toast } from "sonner";
import api from "../lib/axios";
import { getErrorMessage } from "../lib/getErrorMessage";
import { SERVICE_LABELS, type PartnerService } from "../lib/partnerServices";
import CheckboxMultiSelect from "./CheckboxMultiSelect";
import ServiceDetailsFields from "./PartnerServiceDetailsForm";
import {
  emptyServiceForm,
  requiredServiceFields,
  type ServiceFormState,
} from "../lib/serviceDetailsForm";

export interface ServiceAccessRequest {
  _id: string;
  partnerId: string;
  partnerName: string;
  partnerEmail: string;
  service: PartnerService;
  status: "pending" | "approved" | "rejected";
  requestedAt: string;
  reviewedAt?: string | null;
  rejectionReason?: string;
}

interface RequestAccessModalProps {
  availableServices: PartnerService[];
  requests: ServiceAccessRequest[];
  fullName: string;
  currentCountry: string;
  onClose: () => void;
  onSubmitted: () => void;
}

const FIELD_LABELS: Record<keyof ServiceFormState, string> = {
  companyName: "Company Name",
  countryOfOrigin: "Country of Origin",
  state: "State",
  city: "City",
  address: "Address",
  website: "Website",
  servicesOffered: "Services Offered",
  marketsServed: "Countries of Expertise",
  sameAsFullName: "Same as Full Name",
  sameAsCountry: "Same as country",
};

const RequestAccessModal = ({
  availableServices,
  requests,
  fullName,
  currentCountry,
  onClose,
  onSubmitted,
}: RequestAccessModalProps) => {
  const pendingServices = useMemo(
    () => new Set(
      requests.filter((request) => request.status === "pending").map((request) => request.service),
    ),
    [requests],
  );
  const selectableServices = useMemo(
    () => availableServices.filter((service) => !pendingServices.has(service)),
    [availableServices, pendingServices],
  );
  const requestedLabels = useMemo(
    () => availableServices.filter((service) => pendingServices.has(service)).map((service) => SERVICE_LABELS[service]),
    [availableServices, pendingServices],
  );
  const serviceByLabel = useMemo(
    () => new Map(selectableServices.map((service) => [SERVICE_LABELS[service], service] as const)),
    [selectableServices],
  );
  const serviceOptions = useMemo(
    () => selectableServices.map((service) => SERVICE_LABELS[service]),
    [selectableServices],
  );

  const [selectedLabels, setSelectedLabels] = useState<string[]>([]);
  const [forms, setForms] = useState<Record<string, ServiceFormState>>({});
  const [showValidationErrors, setShowValidationErrors] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const activeSelectedLabels = useMemo(
    () => selectedLabels.filter((label) => serviceByLabel.has(label)),
    [selectedLabels, serviceByLabel],
  );
  const selectedServices = useMemo(
    () => activeSelectedLabels.map((label) => serviceByLabel.get(label)!),
    [activeSelectedLabels, serviceByLabel],
  );

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const buildInitialForm = (): ServiceFormState => ({
    ...emptyServiceForm(),
    sameAsFullName: true,
    companyName: fullName,
    sameAsCountry: Boolean(currentCountry),
    countryOfOrigin: currentCountry,
  });

  const getForm = (service: PartnerService): ServiceFormState => forms[service] || buildInitialForm();

  const updateField = (service: PartnerService, field: keyof ServiceFormState, next: string | string[] | boolean) => {
    setForms((previous) => ({
      ...previous,
      [service]: { ...(previous[service] || buildInitialForm()), [field]: next },
    }));
  };

  const missingByService = selectedServices
    .map((service) => ({
      service,
      fields: requiredServiceFields.filter((field) => !String(getForm(service)[field] || "").length),
    }))
    .filter((entry) => entry.fields.length > 0);

  const warningDetails = missingByService
    .map(({ service, fields }) => `${SERVICE_LABELS[service]}: ${fields.map((field) => FIELD_LABELS[field]).join(", ")}`)
    .join(" • ");

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setShowValidationErrors(true);

    if (selectedServices.length === 0) {
      toast.warning("Choose at least one service", {
        description: "Pick the Value Added Services you want to request access to.",
      });
      return;
    }

    if (missingByService.length > 0) {
      toast.warning("Some selected services still need details", {
        description: warningDetails,
        duration: 6000,
      });
      return;
    }

    setSubmitting(true);
    try {
      const { data } = await api.post("/partners/me/service-access-requests/bulk", {
        requests: selectedServices.map((service) => {
          const form = getForm(service);
          return {
            service,
            details: {
              companyName: form.companyName,
              countryOfOrigin: form.countryOfOrigin,
              state: form.state,
              city: form.city,
              address: form.address,
              website: form.website,
              servicesOffered: form.servicesOffered,
              marketsServed: form.marketsServed,
            },
          };
        }),
      });
      toast.success(data?.message || "Your request has been sent to the WONO team.");
      onSubmitted();
      onClose();
    } catch (error) {
      toast.error(getErrorMessage(error, "Could not send your request. Please try again."));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[1200] flex items-center justify-center overflow-hidden bg-[#0f172a]/55 p-3 backdrop-blur-[2px] sm:p-6">
      <div className="flex h-[calc(100vh-1.5rem)] max-h-[calc(100vh-1.5rem)] w-full max-w-4xl flex-col overflow-hidden rounded-[2rem] bg-white shadow-2xl sm:h-[calc(100vh-3rem)] sm:max-h-[calc(100vh-3rem)]">
        <div className="z-10 flex shrink-0 items-start justify-between gap-4 rounded-t-[2rem] border-b border-[#e1e6ef] bg-white px-5 py-4 sm:px-7">
          <div>
            <p className="text-[10px] font-pmedium uppercase tracking-[0.22em] text-[#2563EB]">Value Added Services</p>
            <h2 className="mt-1 text-xl font-pmedium text-[#1E3D73]">Request service access</h2>
            <p className="mt-1 text-[12px] font-pmedium text-[#63738d]">
              Choose one or more services, complete their details, then send them to WONO for review and activation.
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close request access form" className="rounded-full p-2 text-slate-500 transition hover:bg-slate-100 hover:text-slate-900">
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} noValidate className="flex min-h-0 flex-1 flex-col overflow-hidden">
          {/* Modal keeps one fixed size from open; only this body scrolls.
              Dropdowns scroll into view, and forms sit directly below. */}
          <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5 sm:px-7">
            <section>
              <div className="mb-3 border-b border-[#e1e6ef] pb-3">
                <h3 className="text-base font-pmedium text-[#233552]">Choose services</h3>
                <p className="mt-1 text-[12px] font-pmedium text-[#63738d]">
                  Only services that are not active or already pending can be selected.
                </p>
              </div>

              {selectableServices.length === 0 ? (
                <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-[13px] font-pmedium text-amber-800">
                  All available services have already been requested. We’ll notify you once they are reviewed.
                </div>
              ) : (
                <>
                  <CheckboxMultiSelect
                    options={serviceOptions}
                    value={activeSelectedLabels}
                    onChange={setSelectedLabels}
                    placeholder="Select one or more services"
                    hasError={showValidationErrors && selectedServices.length === 0}
                  />
                  <p className="mt-2 text-[11px] font-pmedium text-[#63738d]">
                    {selectedServices.length === 0
                      ? "Select every service you want to request. A separate details form will appear for each one."
                      : `${selectedServices.length} service${selectedServices.length === 1 ? "" : "s"} selected — complete the form${selectedServices.length === 1 ? "" : "s"} below.`}
                  </p>
                </>
              )}

              {requestedLabels.length > 0 ? (
                <p className="mt-3 text-[11px] font-pmedium text-amber-700">
                  Already requested and awaiting review: {requestedLabels.join(", ")}
                </p>
              ) : null}
            </section>

            {showValidationErrors && (selectedServices.length === 0 || missingByService.length > 0) ? (
              <div role="alert" className="mt-3 flex gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3">
                <AlertTriangle size={17} className="mt-0.5 shrink-0 text-amber-600" />
                <div className="min-w-0">
                  <p className="text-[13px] font-pmedium text-amber-900">
                    {selectedServices.length === 0 ? "Choose at least one service before sending." : "Complete the highlighted fields before sending."}
                  </p>
                  {warningDetails ? <p className="mt-1 break-words text-[12px] font-pmedium text-amber-800">{warningDetails}</p> : null}
                </div>
              </div>
            ) : null}

            <div className="space-y-3">
              {selectedServices.map((service) => (
                <div key={service} className="rounded-3xl border border-[#e1e6ef] bg-white p-4 sm:p-5">
                  <ServiceDetailsFields
                    service={service}
                    value={getForm(service)}
                    fullName={fullName}
                    currentCountry={currentCountry}
                    showValidationErrors={showValidationErrors}
                    onChange={(field, next) => updateField(service, field, next)}
                  />
                </div>
              ))}
            </div>
          </div>

          <div className="flex shrink-0 flex-col-reverse gap-3 rounded-b-[2rem] border-t border-[#e1e6ef] bg-white px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-7">
            <p className="text-[12px] font-pmedium text-[#63738d]">You can send another request after these are reviewed.</p>
            <div className="flex flex-col gap-2 sm:flex-row">
              <button type="button" onClick={onClose} className="h-10 rounded-xl border border-[#d2d9e5] px-5 text-[13px] font-pmedium text-slate-600 transition hover:bg-slate-50">
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting || selectableServices.length === 0}
                className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-[#2d67f0] px-6 text-[13px] font-pmedium text-white transition hover:bg-[#2558d5] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {submitting ? <Loader2 size={15} className="animate-spin" /> : <ArrowRight size={15} />}
                {submitting
                  ? "Sending…"
                  : selectedServices.length > 1
                    ? `Send ${selectedServices.length} requests`
                    : "Send request"}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};

export default RequestAccessModal;
