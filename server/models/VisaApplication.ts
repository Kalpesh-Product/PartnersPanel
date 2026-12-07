import mongoose, { Schema } from "mongoose";

export const VISA_APPLICATION_STATUSES = [
  "intake_pending",
  "documents_pending",
  "documents_under_review",
  "ready_to_submit",
  "appointment_scheduled",
  "submitted",
  "under_review",
  "additional_documents_required",
  "approved",
  "rejected",
  "withdrawn",
  "completed",
] as const;

export type VisaApplicationStatus = (typeof VISA_APPLICATION_STATUSES)[number];

export const VISA_DOCUMENT_STATUSES = [
  "not_requested",
  "requested",
  "received",
  "under_review",
  "accepted",
  "revision_required",
  "not_applicable",
] as const;

export type VisaDocumentStatus = (typeof VISA_DOCUMENT_STATUSES)[number];

export interface IVisaApplicationDocument {
  key: string;
  name: string;
  category: string;
  required: boolean;
  status: VisaDocumentStatus;
  note: string;
  fileUrl: string;
  fileName: string;
  requestedAt: Date | null;
  submittedAt: Date | null;
}

export type VisaQuestionType = "text" | "textarea" | "select" | "date" | "boolean";

export interface IVisaApplicationQuestion {
  key: string;
  section: string;
  label: string;
  helpText: string;
  type: VisaQuestionType;
  required: boolean;
  options: string[];
  source: "system" | "destination" | "partner";
  answer: string | boolean | null;
}

export interface IVisaApplicationTimelineEvent {
  event: string;
  actor: "client" | "partner" | "master" | "system";
  actorId: string;
  message: string;
  metadata: Record<string, unknown>;
  createdAt: Date;
}

export interface IVisaApplication extends mongoose.Document {
  applicationRef: string;
  caseId: mongoose.Types.ObjectId;
  caseRef: string;
  partnerId: mongoose.Types.ObjectId;
  nomadUserId: string;
  applicantIndex: number;
  applicantSnapshot: {
    fullName: string;
    nationality: string;
    dateOfBirth: Date | null;
    gender: string;
    countryOfResidence: string;
  };
  passport: {
    number: string;
    issuingCountry: string;
    placeOfIssue: string;
    issueDate: Date | null;
    expiryDate: Date | null;
  };
  travelPlan: {
    purposeOfTravel: string;
    intendedArrival: Date | null;
    intendedDeparture: Date | null;
    entriesRequested: "not_set" | "single" | "multiple" | "transit";
    destinationAddress: string;
    fundingSource: string;
    sponsorName: string;
  };
  visaType: string;
  destinationCountry: string;
  destinationState: string;
  status: VisaApplicationStatus;
  externalReference: string;
  embassyName: string;
  appointmentLocation: string;
  appointmentAt: Date | null;
  applicationMethod: "not_set" | "online" | "paper" | "visa_application_centre" | "embassy";
  formStatus: "not_started" | "in_progress" | "completed";
  governmentFee: {
    amount: number;
    currency: string;
    status: "not_recorded" | "pending" | "paid" | "waived";
    paidAt: Date | null;
  };
  biometrics: {
    status: "not_confirmed" | "not_required" | "required" | "scheduled" | "completed";
    appointmentAt: Date | null;
    location: string;
    completedAt: Date | null;
  };
  interview: {
    status: "not_confirmed" | "not_required" | "required" | "scheduled" | "completed";
    appointmentAt: Date | null;
    location: string;
    completedAt: Date | null;
  };
  passportReturnStatus: "not_applicable" | "with_applicant" | "submitted" | "ready_for_collection" | "dispatched" | "returned";
  documentChecklist: IVisaApplicationDocument[];
  questionnaire: IVisaApplicationQuestion[];
  clientIntake: {
    status: "draft" | "submitted" | "changes_requested";
    informationConfirmed: boolean;
    consentToProcess: boolean;
    representationAuthorized: boolean;
    submittedAt: Date | null;
  };
  internalNotes: string;
  submittedAt: Date | null;
  decision: {
    outcome: "pending" | "approved" | "rejected" | "withdrawn";
    decidedAt: Date | null;
    reason: string;
  };
  startedAt: Date;
  completedAt: Date | null;
  lastUpdate: string;
  timeline: IVisaApplicationTimelineEvent[];
}

const applicationTimelineSchema = new Schema<IVisaApplicationTimelineEvent>(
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

const applicationDocumentSchema = new Schema<IVisaApplicationDocument>(
  {
    key: { type: String, trim: true, required: true },
    name: { type: String, trim: true, required: true },
    category: { type: String, trim: true, default: "Supporting evidence" },
    required: { type: Boolean, default: false },
    status: { type: String, enum: VISA_DOCUMENT_STATUSES, default: "not_requested" },
    note: { type: String, trim: true, default: "" },
    fileUrl: { type: String, trim: true, default: "" },
    fileName: { type: String, trim: true, default: "" },
    requestedAt: { type: Date, default: null },
    submittedAt: { type: Date, default: null },
  },
  { _id: true },
);

const applicationQuestionSchema = new Schema<IVisaApplicationQuestion>(
  {
    key: { type: String, trim: true, required: true },
    section: { type: String, trim: true, default: "Additional details" },
    label: { type: String, trim: true, required: true },
    helpText: { type: String, trim: true, default: "" },
    type: { type: String, enum: ["text", "textarea", "select", "date", "boolean"], default: "text" },
    required: { type: Boolean, default: false },
    options: { type: [String], default: [] },
    source: { type: String, enum: ["system", "destination", "partner"], default: "system" },
    answer: { type: Schema.Types.Mixed, default: null },
  },
  { _id: true },
);

const visaApplicationSchema = new Schema<IVisaApplication>(
  {
    applicationRef: { type: String, trim: true, uppercase: true, required: true, unique: true },
    caseId: { type: Schema.Types.ObjectId, ref: "PartnerServiceCase", required: true, index: true },
    caseRef: { type: String, trim: true, uppercase: true, required: true, index: true },
    partnerId: { type: Schema.Types.ObjectId, ref: "Partner", required: true, index: true },
    nomadUserId: { type: String, trim: true, required: true, index: true },
    applicantIndex: { type: Number, min: 1, required: true },
    applicantSnapshot: {
      fullName: { type: String, trim: true, required: true },
      nationality: { type: String, trim: true, default: "" },
      dateOfBirth: { type: Date, default: null },
      gender: { type: String, trim: true, default: "" },
      countryOfResidence: { type: String, trim: true, default: "" },
    },
    passport: {
      number: { type: String, trim: true, default: "" },
      issuingCountry: { type: String, trim: true, default: "" },
      placeOfIssue: { type: String, trim: true, default: "" },
      issueDate: { type: Date, default: null },
      expiryDate: { type: Date, default: null },
    },
    travelPlan: {
      purposeOfTravel: { type: String, trim: true, default: "" },
      intendedArrival: { type: Date, default: null },
      intendedDeparture: { type: Date, default: null },
      entriesRequested: { type: String, enum: ["not_set", "single", "multiple", "transit"], default: "not_set" },
      destinationAddress: { type: String, trim: true, default: "" },
      fundingSource: { type: String, trim: true, default: "" },
      sponsorName: { type: String, trim: true, default: "" },
    },
    visaType: { type: String, trim: true, default: "" },
    destinationCountry: { type: String, trim: true, default: "" },
    destinationState: { type: String, trim: true, default: "" },
    status: { type: String, enum: VISA_APPLICATION_STATUSES, default: "intake_pending", index: true },
    externalReference: { type: String, trim: true, default: "" },
    embassyName: { type: String, trim: true, default: "" },
    appointmentLocation: { type: String, trim: true, default: "" },
    appointmentAt: { type: Date, default: null },
    applicationMethod: { type: String, enum: ["not_set", "online", "paper", "visa_application_centre", "embassy"], default: "not_set" },
    formStatus: { type: String, enum: ["not_started", "in_progress", "completed"], default: "not_started" },
    governmentFee: {
      amount: { type: Number, min: 0, default: 0 },
      currency: { type: String, trim: true, uppercase: true, default: "USD" },
      status: { type: String, enum: ["not_recorded", "pending", "paid", "waived"], default: "not_recorded" },
      paidAt: { type: Date, default: null },
    },
    biometrics: {
      status: { type: String, enum: ["not_confirmed", "not_required", "required", "scheduled", "completed"], default: "not_confirmed" },
      appointmentAt: { type: Date, default: null },
      location: { type: String, trim: true, default: "" },
      completedAt: { type: Date, default: null },
    },
    interview: {
      status: { type: String, enum: ["not_confirmed", "not_required", "required", "scheduled", "completed"], default: "not_confirmed" },
      appointmentAt: { type: Date, default: null },
      location: { type: String, trim: true, default: "" },
      completedAt: { type: Date, default: null },
    },
    passportReturnStatus: { type: String, enum: ["not_applicable", "with_applicant", "submitted", "ready_for_collection", "dispatched", "returned"], default: "not_applicable" },
    documentChecklist: { type: [applicationDocumentSchema], default: [] },
    questionnaire: { type: [applicationQuestionSchema], default: [] },
    clientIntake: {
      status: { type: String, enum: ["draft", "submitted", "changes_requested"], default: "draft" },
      informationConfirmed: { type: Boolean, default: false },
      consentToProcess: { type: Boolean, default: false },
      representationAuthorized: { type: Boolean, default: false },
      submittedAt: { type: Date, default: null },
    },
    internalNotes: { type: String, trim: true, default: "" },
    submittedAt: { type: Date, default: null },
    decision: {
      outcome: { type: String, enum: ["pending", "approved", "rejected", "withdrawn"], default: "pending" },
      decidedAt: { type: Date, default: null },
      reason: { type: String, trim: true, default: "" },
    },
    startedAt: { type: Date, default: () => new Date() },
    completedAt: { type: Date, default: null },
    lastUpdate: { type: String, trim: true, default: "Application workspace created." },
    timeline: { type: [applicationTimelineSchema], default: [] },
  },
  { timestamps: true },
);

visaApplicationSchema.index({ caseRef: 1, applicantIndex: 1 }, { unique: true });
visaApplicationSchema.index({ partnerId: 1, status: 1, updatedAt: -1 });

const VisaApplication =
  (mongoose.models.VisaApplication as mongoose.Model<IVisaApplication>) ||
  mongoose.model<IVisaApplication>("VisaApplication", visaApplicationSchema);

export default VisaApplication;
