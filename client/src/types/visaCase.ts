export type QuoteVersion = {
  _id?: string;
  version: number;
  amount: number;
  serviceFee?: number;
  governmentFee?: number;
  otherCharges?: number;
  discount?: number;
  taxRate?: number;
  taxAmount?: number;
  subtotal?: number;
  totalAmount?: number;
  platformFeePercent?: number;
  platformFeeAmount?: number;
  clientTotalAmount?: number;
  partnerPayoutAmount?: number;
  currency: string;
  inclusions: string[];
  exclusions: string[];
  validUntil: string;
  notes?: string;
  expectedTimeline: string;
  paymentTerms?: string;
  status: string;
  createdAt: string;
};

export type NegotiationOffer = {
  _id?: string;
  round: number;
  amount: number;
  currency: string;
  proposedBy: "client" | "partner";
  proposedById: string;
  respondingToAmount: number;
  message?: string;
  status: "pending" | "accepted" | "declined" | "superseded";
  createdAt: string;
  resolvedAt?: string | null;
};

export type DocumentRequest = {
  _id: string;
  applicationRef?: string;
  documentKey?: string;
  name: string;
  category: string;
  instructions?: string;
  required: boolean;
  deadline?: string | null;
  status: "requested" | "uploaded" | "submitted" | "approved" | "reupload_requested";
  requestedAt: string;
  fileUrl?: string;
  fileName?: string;
  submittedAt?: string | null;
  reviewedAt?: string | null;
  reviewNote?: string;
};

export type TimelineEvent = {
  _id?: string;
  event: string;
  actor: "client" | "partner" | "master" | "system";
  message: string;
  metadata?: Record<string, unknown>;
  createdAt: string;
};

export type VisaApplicationStatus =
  | "intake_pending"
  | "documents_pending"
  | "documents_under_review"
  | "ready_to_submit"
  | "appointment_scheduled"
  | "submitted"
  | "under_review"
  | "additional_documents_required"
  | "approved"
  | "rejected"
  | "withdrawn"
  | "completed";

export type VisaDocumentStatus =
  | "not_requested"
  | "requested"
  | "received"
  | "under_review"
  | "accepted"
  | "revision_required"
  | "not_applicable";

export type VisaApplicationDocument = {
  _id?: string;
  key: string;
  name: string;
  category: string;
  required: boolean;
  status: VisaDocumentStatus;
  note?: string;
  fileUrl?: string;
  fileName?: string;
  requestedAt?: string | null;
  submittedAt?: string | null;
};

export type VisaQuestionType = "text" | "textarea" | "select" | "date" | "boolean";

export type VisaApplicationQuestion = {
  _id?: string;
  key: string;
  section: string;
  label: string;
  helpText?: string;
  type: VisaQuestionType;
  required: boolean;
  options?: string[];
  source: "system" | "destination" | "partner";
  answer?: string | boolean | null;
};

export type VisaApplication = {
  _id: string;
  applicationRef: string;
  caseRef: string;
  applicantIndex: number;
  applicantSnapshot: {
    fullName: string;
    nationality?: string;
    dateOfBirth?: string | null;
    gender?: string;
    countryOfResidence?: string;
  };
  passport?: {
    number?: string;
    issuingCountry?: string;
    placeOfIssue?: string;
    issueDate?: string | null;
    expiryDate?: string | null;
  };
  travelPlan?: {
    purposeOfTravel?: string;
    intendedArrival?: string | null;
    intendedDeparture?: string | null;
    entriesRequested?: "not_set" | "single" | "multiple" | "transit";
    destinationAddress?: string;
    fundingSource?: string;
    sponsorName?: string;
  };
  visaType?: string;
  destinationCountry?: string;
  destinationState?: string;
  status: VisaApplicationStatus;
  externalReference?: string;
  embassyName?: string;
  appointmentLocation?: string;
  appointmentAt?: string | null;
  applicationMethod?: "not_set" | "online" | "paper" | "visa_application_centre" | "embassy";
  formStatus?: "not_started" | "in_progress" | "completed";
  governmentFee?: {
    amount?: number;
    currency?: string;
    status?: "not_recorded" | "pending" | "paid" | "waived";
    paidAt?: string | null;
  };
  biometrics?: {
    status?: "not_confirmed" | "not_required" | "required" | "scheduled" | "completed";
    appointmentAt?: string | null;
    location?: string;
    completedAt?: string | null;
  };
  interview?: {
    status?: "not_confirmed" | "not_required" | "required" | "scheduled" | "completed";
    appointmentAt?: string | null;
    location?: string;
    completedAt?: string | null;
  };
  passportReturnStatus?: "not_applicable" | "with_applicant" | "submitted" | "ready_for_collection" | "dispatched" | "returned";
  documentChecklist?: VisaApplicationDocument[];
  questionnaire?: VisaApplicationQuestion[];
  clientIntake?: {
    status?: "draft" | "submitted" | "changes_requested";
    informationConfirmed?: boolean;
    consentToProcess?: boolean;
    representationAuthorized?: boolean;
    submittedAt?: string | null;
  };
  internalNotes?: string;
  submittedAt?: string | null;
  completedAt?: string | null;
  lastUpdate?: string;
  startedAt: string;
  updatedAt?: string;
};

export type VisaCase = {
  _id: string;
  caseRef: string;
  status: string;
  waitingOn: "client" | "partner" | "payment" | "system" | "closed";
  createdAt: string;
  updatedAt?: string;
  clientSnapshot: {
    fullName: string;
    nationality?: string;
    email?: string;
    contactCode?: string;
    contactNumber?: string;
  };
  partnerSnapshot?: {
    fullName?: string;
    companyName?: string;
    email?: string;
    contactCode?: string;
    contactNumber?: string;
  } | null;
  serviceReview?: {
    rating: number;
    review: string;
    submittedAt: string;
    updatedAt: string;
  } | null;
  requestDetails: {
    visaType?: string;
    originCountry?: string;
    destinationCountry?: string;
    destinationState?: string;
    travelDate?: string;
    travellers?: number;
    comments?: string;
  };
  partnerDecision?: { status?: string; reason?: string; decidedAt?: string };
  partnerResponseDueAt?: string | null;
  quoteDueAt?: string | null;
  quoteVersions?: QuoteVersion[];
  negotiationOffers?: NegotiationOffer[];
  documentRequests?: DocumentRequest[];
  visaApplications?: VisaApplication[];
  timeline?: TimelineEvent[];
};

export const VISA_APPLICATION_STATUS_LABELS: Record<VisaApplicationStatus, string> = {
  intake_pending: "Intake pending",
  documents_pending: "Documents pending",
  documents_under_review: "Documents under review",
  ready_to_submit: "Ready to submit",
  appointment_scheduled: "Appointment scheduled",
  submitted: "Submitted",
  under_review: "Under review",
  additional_documents_required: "More documents required",
  approved: "Approved",
  rejected: "Rejected",
  withdrawn: "Withdrawn",
  completed: "Completed",
};

export const visaApplicationStatusTone = (status: VisaApplicationStatus) => {
  if (["approved", "completed"].includes(status)) return "border-emerald-200 bg-emerald-50 text-emerald-700";
  if (["rejected", "withdrawn"].includes(status)) return "border-rose-200 bg-rose-50 text-rose-700";
  if (["documents_pending", "additional_documents_required"].includes(status)) return "border-amber-200 bg-amber-50 text-amber-700";
  return "border-blue-200 bg-blue-50 text-blue-700";
};

export const VISA_CASE_STATUS_LABELS: Record<string, string> = {
  awaiting_partner: "Awaiting review",
  accepted_awaiting_quote: "Accepted · action required",
  partner_declined: "Declined",
  partner_response_expired: "Response expired",
  quote_received: "Quote submitted",
  negotiating: "Negotiation",
  quote_response_expired: "Quote window expired",
  quote_declined: "Quote declined",
  quote_accepted: "Client approved",
  payment_pending: "Payment pending",
  payment_confirmed: "Payment completed",
  in_progress: "In progress",
  completed: "Completed",
  cancelled: "Cancelled",
};

export const visaCaseStatusTone = (status: string) => {
  if (["completed", "payment_confirmed", "quote_accepted"].includes(status)) return "border-emerald-200 bg-emerald-50 text-emerald-700";
  if (["partner_declined", "partner_response_expired", "quote_response_expired", "quote_declined", "cancelled"].includes(status)) return "border-rose-200 bg-rose-50 text-rose-700";
  if (["awaiting_partner", "payment_pending"].includes(status)) return "border-amber-200 bg-amber-50 text-amber-700";
  return "border-blue-200 bg-blue-50 text-blue-700";
};
