import mongoose, { Schema } from "mongoose";
import { PARTNER_SERVICES, type PartnerService } from "../constants/partnerServices.js";

export const PARTNER_CASE_STATUSES = [
  "partner_selection",
  "awaiting_partner",
  "partner_declined",
  "partner_response_expired",
  "accepted_awaiting_quote",
  "quote_received",
  "negotiating",
  "quote_response_expired",
  "quote_declined",
  "quote_accepted",
  "payment_pending",
  "payment_confirmed",
  "in_progress",
  "completed",
  "cancelled",
] as const;

export type PartnerCaseStatus = (typeof PARTNER_CASE_STATUSES)[number];
export type PartnerCaseWaitingOn = "client" | "partner" | "payment" | "system" | "closed";

export interface IPartnerCaseTimelineEvent {
  event: string;
  actor: "client" | "partner" | "master" | "system";
  actorId: string;
  message: string;
  metadata: Record<string, unknown>;
  createdAt: Date;
}

export interface IPartnerCaseQuoteVersion {
  version: number;
  amount: number;
  serviceFee: number;
  governmentFee: number;
  otherCharges: number;
  discount: number;
  taxRate: number;
  taxAmount: number;
  subtotal: number;
  totalAmount: number;
  platformFeePercent: number;
  platformFeeAmount: number;
  clientTotalAmount: number;
  partnerPayoutAmount: number;
  currency: string;
  inclusions: string[];
  exclusions: string[];
  validUntil: Date;
  notes: string;
  expectedTimeline: string;
  paymentTerms: string;
  status: "submitted" | "accepted" | "declined" | "superseded";
  createdBy: "client" | "partner" | "master";
  createdById: string;
  createdAt: Date;
}

export interface IPartnerCaseNegotiationOffer {
  round: number;
  amount: number;
  currency: string;
  proposedBy: "client" | "partner";
  proposedById: string;
  respondingToAmount: number;
  message: string;
  status: "pending" | "accepted" | "declined" | "superseded";
  createdAt: Date;
  resolvedAt: Date | null;
}

export interface IPartnerCaseAssignment {
  partnerId: mongoose.Types.ObjectId;
  companyName: string;
  selectedAt: Date;
  responseDueAt: Date;
  outcome: "pending" | "accepted" | "declined" | "expired";
  decidedAt: Date | null;
  reason: string;
}

export interface IPartnerCaseDocumentRequest {
  applicationRef?: string;
  documentKey?: string;
  name: string;
  category: string;
  instructions: string;
  required: boolean;
  deadline: Date | null;
  status: "requested" | "uploaded" | "submitted" | "approved" | "reupload_requested";
  requestedById: string;
  requestedAt: Date;
  fileUrl: string;
  fileName: string;
  submittedAt: Date | null;
  reviewedAt: Date | null;
  reviewNote: string;
}

export interface IPartnerServiceCase extends mongoose.Document {
  caseRef: string;
  clientRequestId: string;
  service: PartnerService;
  nomadUserId: string;
  legacyNomadsRequestId: string;
  clientSnapshot: {
    fullName: string;
    email: string;
    contactCode: string;
    contactNumber: string;
    nationality: string;
  };
  requestDetails: {
    visaType: string;
    originCountry: string;
    destinationCountry: string;
    destinationState: string;
    travelDate: Date | null;
    travellers: number;
    comments: string;
  };
  selectedPartnerId: mongoose.Types.ObjectId | null;
  partnerSnapshot: {
    fullName: string;
    companyName: string;
    email: string;
    contactCode: string;
    contactNumber: string;
  } | null;
  serviceReview: {
    rating: number;
    review: string;
    submittedByUserId: string;
    submittedAt: Date;
    updatedAt: Date;
  } | null;
  status: PartnerCaseStatus;
  waitingOn: PartnerCaseWaitingOn;
  partnerDecision: {
    status: "pending" | "accepted" | "declined" | "expired";
    reason: string;
    decidedAt: Date | null;
  };
  partnerResponseDueAt: Date | null;
  quoteDueAt: Date | null;
  partnerAssignments: IPartnerCaseAssignment[];
  quoteVersions: IPartnerCaseQuoteVersion[];
  negotiationOffers: IPartnerCaseNegotiationOffer[];
  acceptedQuoteVersionId: mongoose.Types.ObjectId | null;
  documentRequests: IPartnerCaseDocumentRequest[];
  timeline: IPartnerCaseTimelineEvent[];
}

const quoteVersionSchema = new Schema<IPartnerCaseQuoteVersion>(
  {
    version: { type: Number, min: 1, required: true },
    amount: { type: Number, min: 0.01, required: true },
    serviceFee: { type: Number, min: 0, default: 0 },
    governmentFee: { type: Number, min: 0, default: 0 },
    otherCharges: { type: Number, min: 0, default: 0 },
    discount: { type: Number, min: 0, default: 0 },
    taxRate: { type: Number, min: 0, max: 100, default: 0 },
    taxAmount: { type: Number, min: 0, default: 0 },
    subtotal: { type: Number, min: 0, default: 0 },
    totalAmount: { type: Number, min: 0, default: 0 },
    // Snapshotted from PartnerPlanSettings.visaServiceCommissionPercent at the
    // moment this quote was submitted, so a later change to that global %
    // never retroactively changes what this partner was already quoted. The
    // fee is charged on top of the partner's own ask, not deducted from it:
    // clientTotalAmount = totalAmount + platformFeeAmount, and the partner is
    // paid totalAmount in full — the fee itself is WONO's revenue alone.
    platformFeePercent: { type: Number, min: 0, max: 100, default: 0 },
    platformFeeAmount: { type: Number, min: 0, default: 0 },
    clientTotalAmount: { type: Number, min: 0, default: 0 },
    partnerPayoutAmount: { type: Number, min: 0, default: 0 },
    currency: { type: String, trim: true, uppercase: true, minlength: 3, maxlength: 3, required: true },
    inclusions: { type: [String], default: [] },
    exclusions: { type: [String], default: [] },
    validUntil: { type: Date, required: true },
    notes: { type: String, trim: true, default: "" },
    expectedTimeline: { type: String, trim: true, required: true },
    paymentTerms: { type: String, trim: true, default: "" },
    status: {
      type: String,
      enum: ["submitted", "accepted", "declined", "superseded"],
      default: "submitted",
    },
    createdBy: { type: String, enum: ["client", "partner", "master"], required: true },
    createdById: { type: String, trim: true, required: true },
    createdAt: { type: Date, default: () => new Date() },
  },
  { _id: true },
);

const negotiationOfferSchema = new Schema<IPartnerCaseNegotiationOffer>(
  {
    round: { type: Number, min: 1, required: true },
    amount: { type: Number, min: 0.01, required: true },
    currency: {
      type: String,
      trim: true,
      uppercase: true,
      minlength: 3,
      maxlength: 3,
      required: true,
    },
    proposedBy: { type: String, enum: ["client", "partner"], required: true },
    proposedById: { type: String, trim: true, required: true },
    respondingToAmount: { type: Number, min: 0.01, required: true },
    message: { type: String, trim: true, default: "" },
    status: {
      type: String,
      enum: ["pending", "accepted", "declined", "superseded"],
      default: "pending",
    },
    createdAt: { type: Date, default: () => new Date() },
    resolvedAt: { type: Date, default: null },
  },
  { _id: true },
);

const partnerAssignmentSchema = new Schema<IPartnerCaseAssignment>(
  {
    partnerId: { type: Schema.Types.ObjectId, ref: "Partner", required: true },
    companyName: { type: String, trim: true, default: "" },
    selectedAt: { type: Date, required: true },
    responseDueAt: { type: Date, required: true },
    outcome: { type: String, enum: ["pending", "accepted", "declined", "expired"], default: "pending" },
    decidedAt: { type: Date, default: null },
    reason: { type: String, trim: true, default: "" },
  },
  { _id: true },
);

const documentRequestSchema = new Schema<IPartnerCaseDocumentRequest>(
  {
    applicationRef: { type: String, trim: true, uppercase: true, default: "" },
    documentKey: { type: String, trim: true, default: "" },
    name: { type: String, trim: true, required: true },
    category: { type: String, trim: true, default: "Other" },
    instructions: { type: String, trim: true, default: "" },
    required: { type: Boolean, default: true },
    deadline: { type: Date, default: null },
    status: {
      type: String,
      enum: ["requested", "uploaded", "submitted", "approved", "reupload_requested"],
      default: "requested",
    },
    requestedById: { type: String, trim: true, required: true },
    requestedAt: { type: Date, default: () => new Date() },
    fileUrl: { type: String, trim: true, default: "" },
    fileName: { type: String, trim: true, default: "" },
    submittedAt: { type: Date, default: null },
    reviewedAt: { type: Date, default: null },
    reviewNote: { type: String, trim: true, default: "" },
  },
  { _id: true },
);

const timelineEventSchema = new Schema<IPartnerCaseTimelineEvent>(
  {
    event: { type: String, trim: true, required: true },
    actor: { type: String, enum: ["client", "partner", "master", "system"], required: true },
    actorId: { type: String, trim: true, default: "" },
    message: { type: String, trim: true, default: "" },
    metadata: { type: Schema.Types.Mixed, default: {} },
    createdAt: { type: Date, default: () => new Date() },
  },
  { _id: true },
);

const partnerServiceCaseSchema = new Schema<IPartnerServiceCase>(
  {
    caseRef: { type: String, trim: true, uppercase: true, required: true, unique: true },
    clientRequestId: { type: String, trim: true, required: true, unique: true },
    service: { type: String, enum: PARTNER_SERVICES, required: true, index: true },
    nomadUserId: { type: String, trim: true, required: true, index: true },
    legacyNomadsRequestId: { type: String, trim: true, default: "" },
    clientSnapshot: {
      fullName: { type: String, trim: true, required: true },
      email: { type: String, trim: true, lowercase: true, required: true },
      contactCode: { type: String, trim: true, default: "" },
      contactNumber: { type: String, trim: true, default: "" },
      nationality: { type: String, trim: true, default: "" },
    },
    requestDetails: {
      visaType: { type: String, trim: true, default: "" },
      originCountry: { type: String, trim: true, default: "" },
      destinationCountry: { type: String, trim: true, default: "" },
      destinationState: { type: String, trim: true, default: "" },
      travelDate: { type: Date, default: null },
      travellers: { type: Number, min: 1, default: 1 },
      comments: { type: String, trim: true, default: "" },
    },
    selectedPartnerId: { type: Schema.Types.ObjectId, ref: "Partner", default: null, index: true },
    partnerSnapshot: {
      type: {
        fullName: { type: String, trim: true, default: "" },
        companyName: { type: String, trim: true, default: "" },
        email: { type: String, trim: true, lowercase: true, default: "" },
        contactCode: { type: String, trim: true, default: "" },
        contactNumber: { type: String, trim: true, default: "" },
      },
      default: null,
      _id: false,
    },
    serviceReview: {
      type: {
        rating: { type: Number, min: 1, max: 5, required: true },
        review: { type: String, trim: true, maxlength: 1500, default: "" },
        submittedByUserId: { type: String, trim: true, required: true },
        submittedAt: { type: Date, required: true },
        updatedAt: { type: Date, required: true },
      },
      default: null,
      _id: false,
    },
    status: { type: String, enum: PARTNER_CASE_STATUSES, default: "partner_selection", index: true },
    waitingOn: {
      type: String,
      enum: ["client", "partner", "payment", "system", "closed"],
      default: "client",
    },
    partnerDecision: {
      status: { type: String, enum: ["pending", "accepted", "declined", "expired"], default: "pending" },
      reason: { type: String, trim: true, default: "" },
      decidedAt: { type: Date, default: null },
    },
    partnerResponseDueAt: { type: Date, default: null, index: true },
    // Deadline for the partner to submit (or resubmit, after a revision
    // request) a quote once they've accepted the lead. Cleared the moment
    // they submit one; if it lapses, control reverts to the client the same
    // way partnerResponseDueAt does.
    quoteDueAt: { type: Date, default: null, index: true },
    partnerAssignments: { type: [partnerAssignmentSchema], default: [] },
    quoteVersions: { type: [quoteVersionSchema], default: [] },
    negotiationOffers: { type: [negotiationOfferSchema], default: [] },
    acceptedQuoteVersionId: { type: Schema.Types.ObjectId, default: null },
    documentRequests: { type: [documentRequestSchema], default: [] },
    timeline: { type: [timelineEventSchema], default: [] },
  },
  { timestamps: true },
);

partnerServiceCaseSchema.index({ selectedPartnerId: 1, service: 1, updatedAt: -1 });
partnerServiceCaseSchema.index({ nomadUserId: 1, updatedAt: -1 });

const PartnerServiceCase =
  (mongoose.models.PartnerServiceCase as mongoose.Model<IPartnerServiceCase>) ||
  mongoose.model<IPartnerServiceCase>("PartnerServiceCase", partnerServiceCaseSchema);

export default PartnerServiceCase;
