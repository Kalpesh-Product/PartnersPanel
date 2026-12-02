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

export type DocumentRequest = {
  _id: string;
  name: string;
  category: string;
  instructions?: string;
  required: boolean;
  deadline?: string | null;
  status: "requested" | "submitted" | "approved" | "reupload_requested";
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
  };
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
  quoteVersions?: QuoteVersion[];
  documentRequests?: DocumentRequest[];
  timeline?: TimelineEvent[];
};

export const VISA_CASE_STATUS_LABELS: Record<string, string> = {
  awaiting_partner: "Awaiting review",
  accepted_awaiting_quote: "Accepted · action required",
  partner_declined: "Declined",
  partner_response_expired: "Response expired",
  quote_received: "Quote submitted",
  negotiating: "Negotiation",
  quote_declined: "Quote declined",
  quote_accepted: "Client approved",
  payment_pending: "Payment pending",
  payment_confirmed: "Payment confirmed",
  in_progress: "In progress",
  completed: "Completed",
  cancelled: "Cancelled",
};

export const visaCaseStatusTone = (status: string) => {
  if (["completed", "payment_confirmed", "quote_accepted"].includes(status)) return "border-emerald-200 bg-emerald-50 text-emerald-700";
  if (["partner_declined", "partner_response_expired", "quote_declined", "cancelled"].includes(status)) return "border-rose-200 bg-rose-50 text-rose-700";
  if (["awaiting_partner", "payment_pending"].includes(status)) return "border-amber-200 bg-amber-50 text-amber-700";
  return "border-blue-200 bg-blue-50 text-blue-700";
};
