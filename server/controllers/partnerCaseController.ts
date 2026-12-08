import crypto from "crypto";
import type { NextFunction, Request, Response } from "express";
import mongoose from "mongoose";
import Partner from "../models/Partner.js";
import { emitNotificationForPartner } from "../lib/notificationBus.js";
import PartnerServiceCase, {
  PARTNER_CASE_STATUSES,
  type PartnerCaseStatus,
} from "../models/PartnerServiceCase.js";
import VisaApplication, {
  VISA_APPLICATION_STATUSES,
  VISA_DOCUMENT_STATUSES,
  type VisaDocumentStatus,
  type VisaApplicationStatus,
  type VisaQuestionType,
} from "../models/VisaApplication.js";
import { getOrCreatePartnerPlanSettings } from "../models/PartnerPlanSettings.js";
import { PARTNER_SERVICES, type PartnerService } from "../constants/partnerServices.js";
import type { AuthedRequest } from "../middlewares/verifyJwt.js";
import { syncCommissionForCase } from "../utils/commissionLedger.js";
import { sendMail } from "../config/mailer.js";
import { buildNewLeadEmail, buildPartnerCaseStatusEmail, buildVisaApplicationUpdateEmail } from "../utils/emailTemplates.js";

const clean = (value: unknown, max = 500) => String(value ?? "").trim().slice(0, max);
const routeParam = (value: string | string[] | undefined) => clean(Array.isArray(value) ? value[0] : value, 120);
const normalize = (value: unknown) => clean(value, 200).toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const validEmail = (value: string) => /^\S+@\S+\.\S+$/.test(value);
const stringList = (value: unknown, maxItems = 30) => {
  const values = Array.isArray(value) ? value : String(value ?? "").split(/[\n,]+/);
  return values.map((entry) => clean(entry, 300)).filter(Boolean).slice(0, maxItems);
};
const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const isService = (value: string): value is PartnerService => PARTNER_SERVICES.includes(value as PartnerService);
const isStatus = (value: string): value is PartnerCaseStatus =>
  PARTNER_CASE_STATUSES.includes(value as PartnerCaseStatus);
const partnerResponseWindow = async () => {
  const settings = await getOrCreatePartnerPlanSettings();
  const fallback = Math.max(1, Number(process.env.PARTNER_RESPONSE_HOURS || 24) || 24);
  const hours = Number(settings.responseExpiryHours) || fallback;
  return { hours, dueAt: new Date(Date.now() + hours * 60 * 60 * 1000) };
};

const quoteResponseWindow = async () => {
  const settings = await getOrCreatePartnerPlanSettings();
  const hours = Math.max(1, Number(settings.quoteResponseExpiryHours) || 24);
  return { hours, dueAt: new Date(Date.now() + hours * 60 * 60 * 1000) };
};

// A lead only counts against a partner's monthly allowance once the client
// has actually paid for it — not at selection or acceptance, since a lead
// that never converts shouldn't burn their quota. Computed on demand from
// the timeline rather than a separate counter, so there's nothing to reset
// each month and nothing that can drift out of sync with the real cases.
const startOfCurrentMonth = () => {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
};

export const leadsUsedThisMonth = (partnerId: mongoose.Types.ObjectId | string) =>
  PartnerServiceCase.countDocuments({
    selectedPartnerId: partnerId,
    timeline: { $elemMatch: { event: "payment_confirmed", createdAt: { $gte: startOfCurrentMonth() } } },
  });

export const partnerLeadAllowance = async (plan: string) => {
  const settings = await getOrCreatePartnerPlanSettings();
  const tier = settings.plans[plan as "free" | "starter" | "growth"];
  return Number(tier?.leadAllowance) || 0;
};

const hasReachedLeadAllowance = async (partner: { _id: unknown; plan: string }) => {
  const allowance = await partnerLeadAllowance(partner.plan);
  if (allowance <= 0) return false; // 0 means no cap configured for this plan
  const used = await leadsUsedThisMonth(partner._id as mongoose.Types.ObjectId);
  return used >= allowance;
};

const caseRef = () => `VAS-${new Date().getUTCFullYear()}-${crypto.randomBytes(4).toString("hex").toUpperCase()}`;

const destinationParts = (body: any) => {
  const explicitCountry = clean(body?.requestDetails?.destinationCountry || body?.destinationCountry, 120);
  const explicitState = clean(body?.requestDetails?.destinationState || body?.destinationState, 120);
  const travelling = clean(body?.requestDetails?.travellingCountry || body?.travellingCountry, 240);
  if (explicitCountry || explicitState) return { destinationCountry: explicitCountry, destinationState: explicitState };
  const [country = "", state = ""] = travelling.split(/\s+-\s+/, 2);
  return { destinationCountry: clean(country, 120), destinationState: clean(state, 120) };
};

const timeline = (
  event: string,
  actor: "client" | "partner" | "master" | "system",
  actorId: string,
  message: string,
  metadata: Record<string, unknown> = {},
) => ({ event, actor, actorId, message, metadata, createdAt: new Date() });

const applicationTimeline = (
  event: string,
  actor: "client" | "partner" | "master" | "system",
  actorId: string,
  message: string,
  metadata: Record<string, unknown> = {},
) => ({ event, actor, actorId, message, metadata, createdAt: new Date() });

const VISA_APPLICATION_TRANSITIONS: Record<VisaApplicationStatus, VisaApplicationStatus[]> = {
  intake_pending: ["documents_pending", "ready_to_submit", "withdrawn"],
  documents_pending: ["documents_under_review", "ready_to_submit", "additional_documents_required", "withdrawn"],
  documents_under_review: ["documents_pending", "ready_to_submit", "additional_documents_required", "withdrawn"],
  ready_to_submit: ["appointment_scheduled", "submitted", "withdrawn"],
  appointment_scheduled: ["ready_to_submit", "submitted", "withdrawn"],
  submitted: ["under_review", "additional_documents_required", "approved", "rejected"],
  under_review: ["additional_documents_required", "approved", "rejected"],
  additional_documents_required: ["documents_pending", "documents_under_review", "submitted", "under_review"],
  approved: ["completed"],
  rejected: ["completed"],
  withdrawn: [],
  completed: [],
};

const isVisaApplicationStatus = (value: string): value is VisaApplicationStatus =>
  VISA_APPLICATION_STATUSES.includes(value as VisaApplicationStatus);

const applicationRef = (caseReference: string, applicantIndex: number) =>
  `${caseReference}-A${String(applicantIndex).padStart(2, "0")}`;

const applicationsForCase = (caseReference: string) =>
  VisaApplication.find({ caseRef: caseReference.toUpperCase() }).sort({ applicantIndex: 1 }).lean();

const DEFAULT_VISA_DOCUMENTS = [
  { key: "passport_bio_page", name: "Passport bio page", category: "Identity", required: true },
  { key: "photograph", name: "Visa photograph", category: "Identity", required: true },
  { key: "application_form", name: "Completed application form", category: "Application", required: true },
  { key: "travel_itinerary", name: "Travel itinerary", category: "Travel", required: true },
  { key: "accommodation", name: "Accommodation evidence", category: "Travel", required: true },
  { key: "financial_evidence", name: "Financial evidence", category: "Funds", required: true },
  { key: "employment_business", name: "Employment or business evidence", category: "Background", required: false },
  { key: "insurance", name: "Travel insurance", category: "Travel", required: false },
  { key: "invitation_sponsor", name: "Invitation or sponsor evidence", category: "Sponsor", required: false },
  { key: "residence_status", name: "Residence status evidence", category: "Identity", required: false },
  { key: "previous_visas", name: "Previous visas and travel history", category: "Travel history", required: false },
] as const;

type QuestionnaireDefinition = {
  key: string;
  section: string;
  label: string;
  helpText?: string;
  type: VisaQuestionType;
  required: boolean;
  options?: string[];
  source?: "system" | "destination" | "partner";
};

const question = (definition: QuestionnaireDefinition) => ({
  ...definition,
  helpText: definition.helpText || "",
  options: definition.options || [],
  source: definition.source || "system",
  answer: null,
});

const visaQuestionnaireFor = (visaTypeValue: string, destinationCountryValue: string) => {
  const visaType = normalize(visaTypeValue);
  const destination = clean(destinationCountryValue, 120) || "the destination country";
  const common = [
    question({ key: "marital_status", section: "Personal background", label: "Marital status", type: "select", required: true, options: ["Single", "Married", "Divorced", "Widowed", "Separated", "Other"] }),
    question({ key: "current_occupation", section: "Personal background", label: "Current occupation", type: "text", required: true }),
    question({ key: "residential_address", section: "Personal background", label: "Current residential address", type: "textarea", required: true }),
    question({ key: "previous_refusals", section: "Travel and compliance", label: "Have you ever had a visa refused, cancelled or revoked?", type: "boolean", required: true }),
    question({ key: "refusal_details", section: "Travel and compliance", label: "Previous refusal details, if applicable", helpText: "Include the country, year and stated reason.", type: "textarea", required: false }),
    question({ key: "criminal_declaration", section: "Travel and compliance", label: "Do you have any criminal convictions or pending charges?", type: "boolean", required: true }),
    question({ key: "medical_declaration", section: "Travel and compliance", label: "Do you have a medical condition that may affect this application?", type: "boolean", required: true }),
    question({ key: "previous_destination_visit", section: "Destination history", label: `Have you previously visited ${destination}?`, type: "boolean", required: true, source: "destination" }),
    question({ key: "previous_destination_visa", section: "Destination history", label: `Previous ${destination} visa or visit details, if applicable`, type: "textarea", required: false, source: "destination" }),
  ];

  let specific: ReturnType<typeof question>[];
  if (/study|student|education/.test(visaType)) {
    specific = [
      question({ key: "institution_name", section: "Study details", label: "Education institution", type: "text", required: true }),
      question({ key: "course_name", section: "Study details", label: "Course or programme", type: "text", required: true }),
      question({ key: "course_start_date", section: "Study details", label: "Course start date", type: "date", required: true }),
      question({ key: "study_funding", section: "Study details", label: "How will tuition and living costs be funded?", type: "textarea", required: true }),
    ];
  } else if (/work|employment|job/.test(visaType)) {
    specific = [
      question({ key: "employer_name", section: "Employment details", label: "Employer or sponsoring company", type: "text", required: true }),
      question({ key: "job_title", section: "Employment details", label: "Job title", type: "text", required: true }),
      question({ key: "contract_start", section: "Employment details", label: "Expected employment start date", type: "date", required: true }),
      question({ key: "work_authorization_reference", section: "Employment details", label: "Work permit or sponsorship reference, if available", type: "text", required: false }),
    ];
  } else if (/business|conference|commercial/.test(visaType)) {
    specific = [
      question({ key: "company_name", section: "Business visit", label: "Your employer or business", type: "text", required: true }),
      question({ key: "host_organization", section: "Business visit", label: `Host organization in ${destination}`, type: "text", required: true }),
      question({ key: "business_purpose", section: "Business visit", label: "Purpose and planned business activities", type: "textarea", required: true }),
      question({ key: "business_expense_payer", section: "Business visit", label: "Who will pay for this trip?", type: "select", required: true, options: ["Applicant", "Employer", "Host organization", "Other sponsor"] }),
    ];
  } else if (/family|friend|visit/.test(visaType)) {
    specific = [
      question({ key: "host_name", section: "Host details", label: "Host's full name", type: "text", required: true }),
      question({ key: "host_relationship", section: "Host details", label: "Relationship to the host", type: "text", required: true }),
      question({ key: "host_status", section: "Host details", label: `Host's immigration status in ${destination}`, type: "text", required: true }),
      question({ key: "host_address", section: "Host details", label: "Host's residential address", type: "textarea", required: true }),
    ];
  } else if (/transit/.test(visaType)) {
    specific = [
      question({ key: "onward_destination", section: "Transit details", label: "Final onward destination", type: "text", required: true }),
      question({ key: "onward_booking", section: "Transit details", label: "Onward travel booking reference", type: "text", required: true }),
      question({ key: "onward_entry_permission", section: "Transit details", label: "Do you hold permission to enter the onward destination?", type: "boolean", required: true }),
    ];
  } else if (/medical|treatment/.test(visaType)) {
    specific = [
      question({ key: "medical_provider", section: "Medical visit", label: "Hospital or medical provider", type: "text", required: true }),
      question({ key: "treatment_summary", section: "Medical visit", label: "Treatment or consultation summary", type: "textarea", required: true }),
      question({ key: "medical_appointment_date", section: "Medical visit", label: "Appointment or treatment start date", type: "date", required: true }),
      question({ key: "medical_expense_payer", section: "Medical visit", label: "Who will pay the medical and travel costs?", type: "text", required: true }),
    ];
  } else {
    specific = [
      question({ key: "employment_details", section: "Visit details", label: "Employment or business details", type: "textarea", required: true }),
      question({ key: "accommodation_plan", section: "Visit details", label: `Accommodation plan in ${destination}`, type: "textarea", required: true }),
      question({ key: "daily_itinerary", section: "Visit details", label: "Planned activities or itinerary", type: "textarea", required: true }),
    ];
  }
  return [...common, ...specific];
};

const ensureVisaApplicationsForCase = async (
  record: any,
  actor: "client" | "partner" | "system",
  actorId: string,
) => {
  const applicantCount = Math.min(20, Math.max(1, Number(record.requestDetails.travellers) || 1));
  const existingCount = await VisaApplication.countDocuments({ caseRef: record.caseRef });
  const startedAt = new Date();
  const operations = Array.from({ length: applicantCount }, (_, index) => {
    const applicantIndex = index + 1;
    const reference = applicationRef(record.caseRef, applicantIndex);
    const applicantName = applicantIndex === 1 ? record.clientSnapshot.fullName : `Applicant ${applicantIndex}`;
    return {
      updateOne: {
        filter: { caseRef: record.caseRef, applicantIndex },
        update: {
          $setOnInsert: {
            applicationRef: reference,
            caseId: record._id,
            caseRef: record.caseRef,
            partnerId: record.selectedPartnerId,
            nomadUserId: record.nomadUserId,
            applicantIndex,
            applicantSnapshot: {
              fullName: applicantName,
              nationality: record.clientSnapshot.nationality || "",
              countryOfResidence: record.requestDetails.originCountry || "",
            },
            travelPlan: { intendedArrival: record.requestDetails.travelDate || null },
            visaType: record.requestDetails.visaType || "",
            destinationCountry: record.requestDetails.destinationCountry || "",
            destinationState: record.requestDetails.destinationState || "",
            status: "intake_pending",
            clientIntake: {
              status: "draft",
              informationConfirmed: false,
              consentToProcess: false,
              representationAuthorized: false,
              submittedAt: null,
            },
            startedAt,
            lastUpdate: "Client application details are awaiting completion.",
            documentChecklist: DEFAULT_VISA_DOCUMENTS.map((document) => ({
              ...document,
              status: "not_requested",
              note: "",
              fileUrl: "",
              fileName: "",
              requestedAt: null,
              submittedAt: null,
            })),
            questionnaire: visaQuestionnaireFor(record.requestDetails.visaType || "", record.requestDetails.destinationCountry || ""),
            timeline: [applicationTimeline("application_started", actor, actorId, `${reference} created for ${applicantName}.`)],
          },
        },
        upsert: true,
      },
    };
  });

  await VisaApplication.bulkWrite(operations);
  await VisaApplication.updateMany(
    {
      caseRef: record.caseRef,
      $or: [
        { questionnaire: { $exists: false } },
        { questionnaire: { $size: 0 } },
      ],
    },
    {
      $set: {
        questionnaire: visaQuestionnaireFor(
          record.requestDetails.visaType || "",
          record.requestDetails.destinationCountry || "",
        ),
      },
    },
  );
  record.status = "in_progress";
  record.waitingOn = "client";
  if (existingCount === 0) {
    record.timeline.push(timeline(
      "visa_applications_started",
      actor,
      actorId,
      `${applicantCount} Visa application intake${applicantCount === 1 ? "" : "s"} opened for the client.`,
      { applicantCount },
    ));
  }
  await record.save();
  const visaApplications = await VisaApplication.find({ caseRef: record.caseRef, partnerId: record.selectedPartnerId })
    .sort({ applicantIndex: 1 })
    .lean();
  return { existingCount, visaApplications };
};

const optionalDate = (value: unknown, label: string) => {
  if (value === null || value === undefined || value === "") return null;
  const parsed = new Date(String(value));
  if (Number.isNaN(parsed.getTime())) throw new Error(`Enter a valid ${label}.`);
  return parsed;
};

const questionHasAnswer = (question: any) => question.type === "boolean"
  ? typeof question.answer === "boolean"
  : clean(question.answer, 4000).length > 0;

const normalizedQuestionAnswer = (question: any, value: unknown) => {
  if (value === null || value === undefined || value === "") return null;
  if (question.type === "boolean") {
    if (value !== true && value !== false) throw new Error(`Answer ${question.label} with Yes or No.`);
    return value;
  }
  const answer = clean(value, question.type === "textarea" ? 4000 : 500);
  if (question.type === "select" && answer && !(question.options || []).includes(answer)) {
    throw new Error(`Choose a valid answer for ${question.label}.`);
  }
  if (question.type === "date" && answer && Number.isNaN(new Date(answer).getTime())) {
    throw new Error(`Enter a valid date for ${question.label}.`);
  }
  return answer || null;
};

const safeVisaApplicationForClient = (application: any) => {
  const value = typeof application?.toObject === "function" ? application.toObject() : { ...application };
  delete value.internalNotes;
  return value;
};

const serviceDetailsFor = (partner: any, service: PartnerService) =>
  (partner.services || []).find((entry: any) => entry.service === service);

const coversDestination = (partner: any, service: PartnerService, country: string, state: string) => {
  const details = serviceDetailsFor(partner, service);
  if (!details) return false;
  const requested = [country, state].map(normalize).filter(Boolean);
  const markets = (details.marketsServed || []).map(normalize).filter(Boolean);
  if (!requested.length || !markets.length) return true;
  return markets.some((market: string) =>
    requested.some((place) => market === place || market.includes(place) || place.includes(market)),
  );
};

const partnerCard = (partner: any, service: PartnerService, assignment?: any) => {
  const details = serviceDetailsFor(partner, service);
  return {
    id: String(partner._id),
    fullName: partner.fullName,
    companyName: details?.companyName || partner.fullName,
    country: details?.countryOfOrigin || partner.currentCountry || "",
    state: details?.state || "",
    city: details?.city || "",
    website: details?.website || "",
    companyLogo: details?.companyLogo || null,
    servicesOffered: details?.servicesOffered || [],
    marketsServed: details?.marketsServed || [],
    rating: partner.rating,
    responseTimeMinutes: partner.responseTimeMinutes,
    leadsClosed: partner.leadsClosed || 0,
    unavailable: assignment && ["declined", "expired"].includes(assignment.outcome) ? assignment.outcome : null,
    unavailableReason: assignment?.reason || "",
  };
};

const findOwnedCase = (caseRefValue: string, nomadUserId: string) =>
  PartnerServiceCase.findOne({ caseRef: caseRefValue.toUpperCase(), nomadUserId });

const documentKeyFromRequest = (documentRequest: any) => {
  if (documentRequest?.documentKey) return clean(documentRequest.documentKey, 100);
  const name = normalize(documentRequest?.name);
  if (name.includes("passport") && (name.includes("bio") || name.includes("copy"))) return "passport_bio_page";
  if (name.includes("photo")) return "photograph";
  if (name.includes("application") && name.includes("form")) return "application_form";
  if (name.includes("itinerary")) return "travel_itinerary";
  if (name.includes("accommodation")) return "accommodation";
  if (name.includes("financial") || name.includes("bank statement")) return "financial_evidence";
  if (name.includes("employment") || name.includes("business proof")) return "employment_business";
  if (name.includes("insurance")) return "insurance";
  if (name.includes("invitation") || name.includes("sponsor")) return "invitation_sponsor";
  if (name.includes("residence")) return "residence_status";
  if (name.includes("previous visa") || name.includes("travel history")) return "previous_visas";
  return "";
};

const syncApplicationDocument = async (documentRequest: any, update: Record<string, unknown>, caseRefValue = "") => {
  const documentKey = documentKeyFromRequest(documentRequest);
  if (!documentKey) return;
  const set = Object.fromEntries(Object.entries(update).map(([key, value]) => [`documentChecklist.$.${key}`, value]));
  const applicationFilter = documentRequest?.applicationRef
    ? { applicationRef: documentRequest.applicationRef }
    : caseRefValue ? { caseRef: caseRefValue.toUpperCase(), applicantIndex: 1 } : null;
  if (!applicationFilter) return;
  await VisaApplication.updateOne(
    { ...applicationFilter, "documentChecklist.key": documentKey },
    { $set: set },
  );
};

const reconcileApprovedCaseDocuments = (application: any, record: any) => {
  let changed = false;
  (record?.documentRequests || []).forEach((documentRequest: any) => {
    if (documentRequest.status !== "approved") return;
    if (documentRequest.applicationRef && documentRequest.applicationRef !== application.applicationRef) return;
    if (!documentRequest.applicationRef && application.applicantIndex !== 1) return;
    const documentKey = documentKeyFromRequest(documentRequest);
    const checklistDocument = (application.documentChecklist || []).find((document: any) => (
      documentKey ? document.key === documentKey : normalize(document.name) === normalize(documentRequest.name)
    ));
    if (!checklistDocument) return;
    checklistDocument.status = "accepted";
    checklistDocument.fileUrl = documentRequest.fileUrl || checklistDocument.fileUrl || "";
    checklistDocument.fileName = documentRequest.fileName || checklistDocument.fileName || "";
    checklistDocument.requestedAt = documentRequest.requestedAt || checklistDocument.requestedAt || new Date();
    checklistDocument.submittedAt = documentRequest.submittedAt || checklistDocument.submittedAt || null;
    changed = true;
  });
  if (changed) application.markModified("documentChecklist");
};

const partnerSafeCase = (record: any) => {
  const value = typeof record?.toObject === "function" ? record.toObject() : { ...record };
  const contactUnlocked = ["payment_confirmed", "in_progress", "completed"].includes(value?.status);
  if (value?.clientSnapshot && !contactUnlocked) {
    delete value.clientSnapshot.email;
    delete value.clientSnapshot.contactCode;
    delete value.clientSnapshot.contactNumber;
  }
  return value;
};

const clientSafeCase = (record: any) => {
  const value = typeof record?.toObject === "function" ? record.toObject() : { ...record };
  const contactUnlocked = ["payment_confirmed", "in_progress", "completed"].includes(value?.status);
  if (value?.partnerSnapshot && !contactUnlocked) {
    delete value.partnerSnapshot.email;
    delete value.partnerSnapshot.contactCode;
    delete value.partnerSnapshot.contactNumber;
  }
  return value;
};

const syncPartnerContactSnapshot = async (record: any) => {
  if (!["payment_confirmed", "in_progress", "completed"].includes(record?.status) || !record?.selectedPartnerId || !record?.partnerSnapshot) return;
  if (record.partnerSnapshot.email && record.partnerSnapshot.contactNumber) return;
  const partner = await Partner.findById(record.selectedPartnerId).select("email contactCode contactNumber");
  if (!partner) return;
  record.set("partnerSnapshot.email", partner.email || "");
  record.set("partnerSnapshot.contactCode", partner.contactCode || "");
  record.set("partnerSnapshot.contactNumber", partner.contactNumber || "");
  await record.save();
};

const money = (value: number) => Number(value.toFixed(2));

const quoteTotalsForServiceFee = (quote: any, serviceFeeValue: number) => {
  const serviceFee = money(serviceFeeValue);
  const governmentFee = Math.max(0, Number(quote?.governmentFee || 0));
  const otherCharges = Math.max(0, Number(quote?.otherCharges || 0));
  const discount = Math.max(0, Number(quote?.discount || 0));
  const taxRate = Math.max(0, Number(quote?.taxRate || 0));
  const subtotal = money(serviceFee + governmentFee + otherCharges - discount);
  if (subtotal <= 0) return null;
  const taxAmount = money(subtotal * (taxRate / 100));
  const totalAmount = money(subtotal + taxAmount);
  const platformFeePercent = Math.max(0, Number(quote?.platformFeePercent || 0));
  const platformFeeAmount = money(totalAmount * (platformFeePercent / 100));
  return {
    serviceFee,
    governmentFee,
    otherCharges,
    discount,
    taxRate,
    taxAmount,
    subtotal,
    totalAmount,
    platformFeePercent,
    platformFeeAmount,
    clientTotalAmount: money(totalAmount + platformFeeAmount),
    partnerPayoutAmount: totalAmount,
  };
};

const acceptNegotiatedOffer = (record: any, offer: any) => {
  const sourceQuote = record.quoteVersions.at(-1);
  if (!sourceQuote) return null;
  const totals = quoteTotalsForServiceFee(sourceQuote, Number(offer.amount));
  if (!totals) return null;

  record.quoteVersions.forEach((quote: any) => {
    if (quote.status === "submitted") quote.status = "superseded";
  });
  record.quoteVersions.push({
    version: record.quoteVersions.length + 1,
    amount: totals.totalAmount,
    ...totals,
    currency: sourceQuote.currency,
    inclusions: [...(sourceQuote.inclusions || [])],
    exclusions: [...(sourceQuote.exclusions || [])],
    validUntil: sourceQuote.validUntil,
    notes: sourceQuote.notes || "",
    expectedTimeline: sourceQuote.expectedTimeline,
    paymentTerms: sourceQuote.paymentTerms || "",
    status: "accepted",
    createdBy: offer.proposedBy,
    createdById: offer.proposedById,
    createdAt: new Date(),
  });
  const acceptedQuote = record.quoteVersions.at(-1);
  offer.status = "accepted";
  offer.resolvedAt = new Date();
  record.acceptedQuoteVersionId = acceptedQuote._id;
  record.status = "quote_accepted";
  record.waitingOn = "payment";
  record.quoteDueAt = null;
  return acceptedQuote;
};

const expireCaseAssignment = async (record: any) => {
  if (
    record?.status !== "awaiting_partner" ||
    !record.partnerResponseDueAt ||
    new Date(record.partnerResponseDueAt).getTime() > Date.now()
  ) return false;

  const expiredAt = new Date();
  record.status = "partner_response_expired";
  record.waitingOn = "client";
  record.partnerDecision = { status: "expired", reason: "Partner response time expired.", decidedAt: expiredAt };
  record.partnerResponseDueAt = null;
  const assignment = record.partnerAssignments?.at(-1);
  if (assignment?.outcome === "pending") {
    assignment.outcome = "expired";
    assignment.decidedAt = expiredAt;
    assignment.reason = "Partner response time expired.";
  }
  record.timeline.push(
    timeline("partner_response_expired", "system", "", "Partner response time expired. The client can choose another partner."),
  );
  await record.save();
  return true;
};

const expireStaleAssignments = async (query: Record<string, unknown> = {}) => {
  const records = await PartnerServiceCase.find({
    ...query,
    status: "awaiting_partner",
    partnerResponseDueAt: { $lte: new Date() },
  });
  await Promise.all(records.map((record) => expireCaseAssignment(record)));
};

const expireQuoteDeadline = async (record: any) => {
  if (
    !["accepted_awaiting_quote", "negotiating"].includes(record?.status) ||
    !record.quoteDueAt ||
    new Date(record.quoteDueAt).getTime() > Date.now()
  ) return false;

  record.status = "quote_response_expired";
  record.waitingOn = "client";
  record.quoteDueAt = null;
  const assignment = record.partnerAssignments?.at(-1);
  if (assignment?.outcome === "accepted") {
    assignment.outcome = "expired";
    assignment.decidedAt = new Date();
    assignment.reason = "Partner did not send a quote in time.";
  }
  record.timeline.push(
    timeline("quote_response_expired", "system", "", "Partner did not send a quote in time. The client can choose another partner."),
  );
  await record.save();
  return true;
};

const expireStaleQuoteDeadlines = async (query: Record<string, unknown> = {}) => {
  const records = await PartnerServiceCase.find({
    ...query,
    status: { $in: ["accepted_awaiting_quote", "negotiating"] },
    quoteDueAt: { $lte: new Date() },
  });
  await Promise.all(records.map((record) => expireQuoteDeadline(record)));
};

export const createNomadsCase = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const service = clean(req.body?.service || "visaPartner", 60);
    const nomadUserId = clean(req.body?.nomadUserId, 120);
    const clientRequestId = clean(req.body?.clientRequestId, 160);
    const fullName = clean(req.body?.clientSnapshot?.fullName || req.body?.fullName, 160);
    const email = clean(req.body?.clientSnapshot?.email || req.body?.email, 240).toLowerCase();
    if (!isService(service)) return res.status(400).json({ message: "Unknown partner service." });
    if (!nomadUserId || !clientRequestId) {
      return res.status(400).json({ message: "Nomads user and client request identifiers are required." });
    }
    if (!fullName || !validEmail(email)) {
      return res.status(400).json({ message: "A valid client name and email are required." });
    }

    const existing = await PartnerServiceCase.findOne({ clientRequestId }).lean();
    if (existing) {
      if (existing.nomadUserId !== nomadUserId) {
        return res.status(409).json({ message: "This request identifier is already in use." });
      }
      return res.status(200).json({ message: "Partner case already exists.", data: existing, idempotent: true });
    }

    const destination = destinationParts(req.body);
    const requestDetails = req.body?.requestDetails || {};
    const created = await PartnerServiceCase.create({
      caseRef: caseRef(),
      clientRequestId,
      service,
      nomadUserId,
      legacyNomadsRequestId: clean(req.body?.legacyNomadsRequestId, 120),
      clientSnapshot: {
        fullName,
        email,
        contactCode: clean(req.body?.clientSnapshot?.contactCode || req.body?.contactCode, 20),
        contactNumber: clean(req.body?.clientSnapshot?.contactNumber || req.body?.contactNumber, 30),
        nationality: clean(req.body?.clientSnapshot?.nationality || req.body?.nationality, 120),
      },
      requestDetails: {
        visaType: clean(requestDetails.visaType || req.body?.visaType, 160),
        originCountry: clean(requestDetails.originCountry || req.body?.nationality, 120),
        ...destination,
        travelDate: requestDetails.travelDate || null,
        travellers: Math.max(1, Number(requestDetails.travellers || 1) || 1),
        comments: clean(requestDetails.comments || req.body?.comments, 2000),
      },
      status: "partner_selection",
      waitingOn: "client",
      timeline: [timeline("case_created", "client", nomadUserId, "Visa Support request submitted.")],
    });

    return res.status(201).json({ message: "Partner service case created.", data: created });
  } catch (error: any) {
    if (error?.code === 11000) {
      const existing = await PartnerServiceCase.findOne({ clientRequestId: clean(req.body?.clientRequestId, 160) }).lean();
      if (existing) return res.status(200).json({ message: "Partner case already exists.", data: existing, idempotent: true });
    }
    next(error);
  }
};

export const getNomadsCase = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const nomadUserId = clean(req.query.nomadUserId, 120);
    if (!nomadUserId) return res.status(400).json({ message: "Nomads user is required." });
    const record = await findOwnedCase(routeParam(req.params.caseRef), nomadUserId);
    if (!record) return res.status(404).json({ message: "Partner case not found." });
    await expireCaseAssignment(record);
    await expireQuoteDeadline(record);
    if (record.service === "visaPartner" && ["payment_confirmed", "in_progress"].includes(record.status) && record.selectedPartnerId) {
      await ensureVisaApplicationsForCase(record, "system", "");
    }
    await syncPartnerContactSnapshot(record);
    const visaApplications = record.service === "visaPartner"
      ? (await applicationsForCase(record.caseRef)).map(safeVisaApplicationForClient)
      : [];
    return res.status(200).json({ data: { ...clientSafeCase(record), visaApplications } });
  } catch (error) {
    next(error);
  }
};

export const listNomadsCases = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const nomadUserId = clean(req.query.nomadUserId, 120);
    const service = clean(req.query.service, 60);
    if (!nomadUserId) return res.status(400).json({ message: "Nomads user is required." });

    const query: Record<string, unknown> = { nomadUserId };
    if (service) {
      if (!isService(service)) return res.status(400).json({ message: "Unknown partner service." });
      query.service = service;
    }

    await expireStaleAssignments(query);
    await expireStaleQuoteDeadlines(query);
    const records = await PartnerServiceCase.find(query).sort({ updatedAt: -1 }).lean();
    return res.status(200).json({ data: records.map(clientSafeCase) });
  } catch (error) {
    next(error);
  }
};

export const listEligiblePartners = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const nomadUserId = clean(req.query.nomadUserId, 120);
    const record = await findOwnedCase(routeParam(req.params.caseRef), nomadUserId);
    if (!record) return res.status(404).json({ message: "Partner case not found." });
    await expireCaseAssignment(record);
    await expireQuoteDeadline(record);

    const assignmentByPartnerId = new Map<string, any>();
    (record.partnerAssignments || []).forEach((assignment) => {
      assignmentByPartnerId.set(String(assignment.partnerId), assignment);
    });

    const partners = await Partner.find({
      isActive: true,
      services: { $elemMatch: { service: record.service } },
    })
      .select("fullName currentCountry services rating responseTimeMinutes leadsClosed plan")
      .sort({ rating: -1, responseTimeMinutes: 1, createdAt: 1 })
      .lean();

    const eligible = await Promise.all(
      partners
        .filter((partner) =>
          coversDestination(
            partner,
            record.service,
            record.requestDetails.destinationCountry,
            record.requestDetails.destinationState,
          ),
        )
        .map(async (partner) => {
          const card = partnerCard(partner, record.service, assignmentByPartnerId.get(String(partner._id)));
          if (!card.unavailable && (await hasReachedLeadAllowance(partner))) {
            card.unavailable = "plan_limit";
            card.unavailableReason = "This partner has reached their monthly lead limit.";
          }
          return card;
        }),
    );
    eligible
      // Choosable partners first (already sorted by rating/response time above);
      // declined/expired ones sink to the bottom instead of outranking real
      // options just because they happen to have a better rating.
      .sort((a, b) => Number(Boolean(a.unavailable)) - Number(Boolean(b.unavailable)));

    return res.status(200).json({ data: eligible, case: clientSafeCase(record) });
  } catch (error) {
    next(error);
  }
};

export const selectPartnerForNomadsCase = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const nomadUserId = clean(req.body?.nomadUserId, 120);
    const partnerId = clean(req.body?.partnerId, 80);
    if (!mongoose.isValidObjectId(partnerId)) return res.status(400).json({ message: "Choose a valid partner." });
    const record = await findOwnedCase(routeParam(req.params.caseRef), nomadUserId);
    if (!record) return res.status(404).json({ message: "Partner case not found." });
    await expireCaseAssignment(record);
    await expireQuoteDeadline(record);
    if (record.selectedPartnerId?.toString() === partnerId && record.status === "awaiting_partner") {
      return res.status(200).json({ message: "Partner already selected.", data: clientSafeCase(record), idempotent: true });
    }
    if (!["partner_selection", "partner_declined", "partner_response_expired", "quote_response_expired"].includes(record.status)) {
      return res.status(409).json({ message: "The partner can no longer be changed for this case." });
    }

    const priorAssignment = (record.partnerAssignments || [])
      .filter((assignment) => String(assignment.partnerId) === partnerId)
      .at(-1);
    if (priorAssignment && ["declined", "expired"].includes(priorAssignment.outcome)) {
      return res.status(409).json({ message: "This partner already declined or missed the window on this case and cannot be chosen again." });
    }

    const partner = await Partner.findOne({ _id: partnerId, isActive: true });
    if (!partner || !coversDestination(
      partner,
      record.service,
      record.requestDetails.destinationCountry,
      record.requestDetails.destinationState,
    )) {
      return res.status(409).json({ message: "This partner is not available for the requested destination." });
    }
    if (await hasReachedLeadAllowance(partner)) {
      return res.status(409).json({ message: "This partner has reached their monthly lead limit." });
    }
    const details = serviceDetailsFor(partner, record.service);
    const responseWindow = await partnerResponseWindow();
    const responseDueAt = responseWindow.dueAt;
    record.selectedPartnerId = partner._id;
    record.partnerSnapshot = {
      fullName: partner.fullName,
      companyName: details?.companyName || partner.fullName,
      email: partner.email,
      contactCode: partner.contactCode || "",
      contactNumber: partner.contactNumber || "",
    };
    record.status = "awaiting_partner";
    record.waitingOn = "client";
    record.partnerDecision = { status: "pending", reason: "", decidedAt: null };
    record.partnerResponseDueAt = responseDueAt;
    record.partnerAssignments.push({
      partnerId: partner._id,
      companyName: details?.companyName || partner.fullName,
      selectedAt: new Date(),
      responseDueAt,
      outcome: "pending",
      decidedAt: null,
      reason: "",
    });
    record.timeline.push(
      timeline("partner_selected", "client", nomadUserId, `${record.partnerSnapshot.companyName} selected.`, {
        partnerId,
        responseDueAt,
        responseHours: responseWindow.hours,
      }),
    );
    partner.notifications.push({
      title: "New Visa Support lead",
      description: `${record.clientSnapshot.fullName} selected you for case ${record.caseRef}. Respond within ${responseWindow.hours} hours.`,
      category: "visa-lead",
      isActionRequired: true,
      readAt: null,
      targetUrl: "/services/visaPartner#leads",
      createdAt: new Date(),
    });
    await Promise.all([record.save(), partner.save()]);
    emitNotificationForPartner(partner);
    if (partner.email) {
      const email = buildNewLeadEmail({
        companyName: record.partnerSnapshot.companyName,
        caseRef: record.caseRef,
        visaType: record.requestDetails.visaType,
        destination: [record.requestDetails.destinationCountry, record.requestDetails.destinationState].filter(Boolean).join(", "),
        responseHours: responseWindow.hours,
        caseUrl: partnerCaseUrl(record.caseRef),
      });
      sendMail({ to: partner.email, ...email }).catch((error) => console.error("Failed to send new-lead email:", error));
    }
    return res.status(200).json({ message: "Partner selected successfully.", data: clientSafeCase(record) });
  } catch (error) {
    next(error);
  }
};

export const decideNomadsCaseQuote = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const nomadUserId = clean(req.body?.nomadUserId, 120);
    const decision = clean(req.body?.decision, 20).toLowerCase();
    const reason = clean(req.body?.reason, 1000);
    const counterAmount = Number(req.body?.counterAmount);
    if (!["accepted", "declined", "countered", "cancelled"].includes(decision)) {
      return res.status(400).json({ message: "Choose to accept, negotiate, request a revision, or decline the quote." });
    }
    if (decision === "declined" && !reason) {
      return res.status(400).json({ message: "Add the changes you need before requesting a revised quote." });
    }

    const record = await findOwnedCase(routeParam(req.params.caseRef), nomadUserId);
    if (!record) return res.status(404).json({ message: "Partner case not found." });
    if (!["quote_received", "negotiating"].includes(record.status) || record.waitingOn !== "client") {
      return res.status(409).json({ message: "This quote is no longer awaiting your review." });
    }
    const quote = record.quoteVersions.at(-1);
    if (!quote || !["submitted", "superseded"].includes(quote.status)) {
      return res.status(409).json({ message: "No active quote is available for review." });
    }

    const negotiations = record.negotiationOffers || [];
    const activePartnerOffer = [...negotiations]
      .reverse()
      .find((offer: any) => offer.proposedBy === "partner" && offer.status === "pending");

    if (decision === "countered") {
      const currentServiceFee = Number(activePartnerOffer?.amount || quote.serviceFee || quote.amount);
      if (!Number.isFinite(counterAmount) || counterAmount <= 0) {
        return res.status(400).json({ message: "Enter a valid counter-offer amount." });
      }
      if (counterAmount >= currentServiceFee) {
        return res.status(400).json({
          message: `Your counter-offer must be lower than ${quote.currency} ${currentServiceFee.toLocaleString()}.`,
        });
      }
      if (!quoteTotalsForServiceFee(quote, counterAmount)) {
        return res.status(400).json({ message: "This counter-offer is too low for the fixed fees in the quote." });
      }

      if (activePartnerOffer) {
        activePartnerOffer.status = "superseded";
        activePartnerOffer.resolvedAt = new Date();
      }
      const round = negotiations.length + 1;
      record.negotiationOffers.push({
        round,
        amount: money(counterAmount),
        currency: quote.currency,
        proposedBy: "client",
        proposedById: nomadUserId,
        respondingToAmount: currentServiceFee,
        message: reason,
        status: "pending",
        createdAt: new Date(),
        resolvedAt: null,
      });
      const responseWindow = await quoteResponseWindow();
      record.status = "negotiating";
      record.waitingOn = "partner";
      record.quoteDueAt = responseWindow.dueAt;
      record.timeline.push(
        timeline(
          "client_counter_offer",
          "client",
          nomadUserId,
          `Client proposed ${quote.currency} ${money(counterAmount).toLocaleString()} as the professional service fee.`,
          { round, counterAmount: money(counterAmount), previousAmount: currentServiceFee, reason },
        ),
      );

      const partner = record.selectedPartnerId ? await Partner.findById(record.selectedPartnerId) : null;
      if (partner) {
        partner.notifications.push({
          title: "Client sent a counter-offer",
          description: `${record.clientSnapshot.fullName} proposed ${quote.currency} ${money(counterAmount).toLocaleString()} for case ${record.caseRef}.`,
          category: "visa-lead",
          isActionRequired: true,
          readAt: null,
          targetUrl: `/services/visaPartner/leads/${record.caseRef}`,
          createdAt: new Date(),
        });
      }
      await Promise.all([record.save(), partner?.save()]);
      if (partner) emitNotificationForPartner(partner);
      sendPartnerCaseEmail(
        record,
        "Client sent a counter-offer",
        "Action required",
        `${record.clientSnapshot.fullName} proposed ${quote.currency} ${money(counterAmount).toLocaleString()} as the professional service fee.`,
      );
      return res.status(200).json({
        message: "Your counter-offer was sent to the partner.",
        data: clientSafeCase(record),
      });
    }

    if (decision === "cancelled") {
      negotiations.forEach((offer: any) => {
        if (offer.status === "pending") {
          offer.status = "declined";
          offer.resolvedAt = new Date();
        }
      });
      record.quoteVersions.forEach((item: any) => {
        if (item.status === "submitted") item.status = "declined";
      });
      record.status = "quote_declined";
      record.waitingOn = "closed";
      record.quoteDueAt = null;
      record.timeline.push(
        timeline("quote_declined", "client", nomadUserId, reason || "Client declined the quote.", { reason }),
      );
      await record.save();
      sendPartnerCaseEmail(record, "Client declined the quote", "Quote declined", reason || "The client declined your quote. No payment is due.");
      return res.status(200).json({ message: "Quote declined. No payment is due.", data: clientSafeCase(record) });
    }

    const accepted = decision === "accepted";
    if (accepted && activePartnerOffer) {
      const negotiatedQuote = acceptNegotiatedOffer(record, activePartnerOffer);
      if (!negotiatedQuote) {
        return res.status(409).json({ message: "The negotiated amount cannot be applied to this quote." });
      }
    } else {
      quote.status = accepted ? "accepted" : "declined";
      record.status = accepted ? "quote_accepted" : "negotiating";
      record.waitingOn = accepted ? "payment" : "partner";
      if (accepted) record.acceptedQuoteVersionId = (quote as any)._id;
      if (!accepted) record.quoteDueAt = (await quoteResponseWindow()).dueAt;
    }
    record.timeline.push(
      timeline(
        accepted ? "quote_accepted" : "quote_revision_requested",
        "client",
        nomadUserId,
        accepted ? `Quote version ${quote.version} accepted.` : `Quote revision requested: ${reason}`,
        {
          version: record.quoteVersions.at(-1)?.version || quote.version,
          reason,
          negotiatedAmount: activePartnerOffer?.amount,
        },
      ),
    );
    await record.save();
    sendPartnerCaseEmail(
      record,
      accepted ? "Client accepted your quote" : "Client requested a quote revision",
      accepted ? "Awaiting payment" : "Action required",
      accepted ? "The client accepted your quote and can now complete payment." : `The client requested changes: ${reason}`,
    );
    return res.status(200).json({
      message: accepted ? "Quote accepted. Payment instructions will follow." : "Your revision request was sent to the partner.",
      data: clientSafeCase(record),
    });
  } catch (error) {
    next(error);
  }
};

const masterPanelBaseUrl = () =>
  String(process.env.MASTER_PANEL_BASE_URL || "http://localhost:5007").replace(/\/+$/, "");
const masterPanelServiceKey = () => String(process.env.PARTNERS_PANEL_SERVICE_API_KEY || "");

const nomadsCaseUrl = (caseRef: string) =>
  `${String(process.env.NOMADS_CLIENT_URL || "https://www.wono.co").replace(/\/+$/, "")}/visa-support/case/${caseRef}`;

const partnerCaseUrl = (caseRef: string) =>
  `${String(process.env.PARTNERS_PANEL_CLIENT_URL || process.env.CORS_ORIGIN || "http://localhost:5173").split(",")[0].trim().replace(/\/+$/, "")}/services/visaPartner/leads/${caseRef}`;

const partnerApplicationUrl = (caseRef: string) =>
  `${String(process.env.PARTNERS_PANEL_CLIENT_URL || process.env.CORS_ORIGIN || "http://localhost:5173").split(",")[0].trim().replace(/\/+$/, "")}/services/visaPartner/applications/${caseRef}`;

const sendClientCaseEmail = (record: any, headline: string, statusLabel: string, message: string) => {
  if (!record?.clientSnapshot?.email) return;
  const email = buildPartnerCaseStatusEmail({
    recipientName: record.clientSnapshot.fullName,
    headline,
    preview: message,
    message,
    caseRef: record.caseRef,
    statusLabel,
    caseUrl: nomadsCaseUrl(record.caseRef),
  });
  sendMail({ to: record.clientSnapshot.email, ...email }).catch((error) => console.error("Failed to send client case email:", error));
};

const sendPartnerCaseEmail = (record: any, headline: string, statusLabel: string, message: string, application = false) => {
  if (!record?.partnerSnapshot?.email) return;
  const email = buildPartnerCaseStatusEmail({
    recipientName: record.partnerSnapshot.fullName || record.partnerSnapshot.companyName,
    headline,
    preview: message,
    message,
    caseRef: record.caseRef,
    statusLabel,
    caseUrl: application ? partnerApplicationUrl(record.caseRef) : partnerCaseUrl(record.caseRef),
  });
  sendMail({ to: record.partnerSnapshot.email, ...email }).catch((error) => console.error("Failed to send partner case email:", error));
};

export const createNomadsCasePaymentLink = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const nomadUserId = clean(req.body?.nomadUserId, 120);
    const record = await findOwnedCase(routeParam(req.params.caseRef), nomadUserId);
    if (!record) return res.status(404).json({ message: "Partner case not found." });
    if (!["quote_accepted", "payment_pending"].includes(record.status)) {
      return res.status(409).json({ message: "Payment can only be started after the quote is accepted." });
    }
    const quote = record.quoteVersions.find((item) => String((item as any)._id) === String(record.acceptedQuoteVersionId));
    if (!quote) return res.status(409).json({ message: "No accepted quote is available for payment." });

    const serviceKey = masterPanelServiceKey();
    if (!serviceKey) return res.status(503).json({ message: "Payment collection is not configured." });

    const masterResponse = await fetch(`${masterPanelBaseUrl()}/api/internal/visa-quote-payments/${record.caseRef}/create-link`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-partnerspanel-service-key": serviceKey },
      body: JSON.stringify({
        nomadUserId,
        clientName: record.clientSnapshot.fullName,
        clientEmail: record.clientSnapshot.email,
        partnerCompanyName: record.partnerSnapshot?.companyName || "",
        partnerEmail: record.partnerSnapshot?.email || "",
        quoteVersion: quote.version,
        amount: quote.clientTotalAmount || quote.totalAmount || quote.amount,
        currency: quote.currency,
        platformFeePercent: quote.platformFeePercent || 0,
        partnerPayoutAmount: quote.partnerPayoutAmount || quote.totalAmount || quote.amount,
        returnBaseUrl: clean(req.body?.returnBaseUrl, 500),
      }),
    });
    const masterPayload = (await masterResponse.json().catch(() => ({}))) as { message?: string; paymentLinkUrl?: string };
    if (!masterResponse.ok || !masterPayload.paymentLinkUrl) {
      return res.status(masterResponse.ok ? 502 : masterResponse.status).json({
        message: masterPayload.message || "Could not create a payment link.",
      });
    }

    record.status = "payment_pending";
    record.waitingOn = "payment";
    record.timeline.push(
      timeline("payment_link_created", "client", nomadUserId, "Payment link created for the accepted quote.", {
        version: quote.version,
        amount: quote.clientTotalAmount || quote.totalAmount || quote.amount,
        currency: quote.currency,
      }),
    );
    await record.save();
    return res.status(200).json({ message: "Payment link created.", paymentLinkUrl: masterPayload.paymentLinkUrl, data: clientSafeCase(record) });
  } catch (error) {
    next(error);
  }
};

export const confirmNomadsCasePayment = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const amount = Number(req.body?.amount) || 0;
    const currency = clean(req.body?.currency, 3).toUpperCase();
    const stripePaymentLinkId = clean(req.body?.stripePaymentLinkId, 200);
    const stripeInvoiceId = clean(req.body?.stripeInvoiceId, 200);
    const invoiceUrl = clean(req.body?.invoiceUrl, 1000);
    const invoicePdfUrl = clean(req.body?.invoicePdfUrl, 1000);

    const record = await PartnerServiceCase.findOne({ caseRef: routeParam(req.params.caseRef).toUpperCase() });
    if (!record) return res.status(404).json({ message: "Partner case not found." });
    const paymentAlreadyConfirmed = record.timeline.some((entry: any) => entry.event === "payment_confirmed");
    if (paymentAlreadyConfirmed) {
      let visaApplications = await applicationsForCase(record.caseRef);
      if (!visaApplications.length && !["completed", "cancelled"].includes(record.status)) {
        ({ visaApplications } = await ensureVisaApplicationsForCase(record, "system", ""));
      }
      await syncCommissionForCase(record);
      return res.status(200).json({
        message: "Payment already confirmed. Visa applications are active.",
        data: { ...clientSafeCase(record), visaApplications },
        idempotent: true,
      });
    }
    if (!["quote_accepted", "payment_pending"].includes(record.status)) {
      return res.status(409).json({ message: "This case is not awaiting payment." });
    }

    record.status = "payment_confirmed";
    record.waitingOn = "partner";
    record.timeline.push(
      timeline("payment_confirmed", "system", "", `Payment of ${currency} ${amount.toLocaleString()} confirmed.`, {
        stripePaymentLinkId,
        stripeInvoiceId,
        invoiceUrl,
        invoicePdfUrl,
        amount,
        currency,
      }),
    );

    if (record.selectedPartnerId) {
      const partner = await Partner.findById(record.selectedPartnerId);
      if (partner) {
        partner.notifications.push({
          title: "Payment received",
          description: `${record.clientSnapshot.fullName} paid the quote for case ${record.caseRef}. The client is now completing the traveller application details.`,
          category: "visa-lead",
          isActionRequired: false,
          readAt: null,
          targetUrl: `/services/visaPartner/applications/${record.caseRef}`,
          createdAt: new Date(),
        });
        await partner.save();
        emitNotificationForPartner(partner);
      }
    }

    await record.save();
    const { visaApplications } = await ensureVisaApplicationsForCase(record, "system", "");
    await syncCommissionForCase(record);
    return res.status(200).json({
      message: "Payment confirmed. Visa applications are ready.",
      data: { ...clientSafeCase(record), visaApplications },
    });
  } catch (error) {
    next(error);
  }
};

export const uploadNomadsCaseDocument = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const nomadUserId = clean(req.body?.nomadUserId, 120);
    const requestId = routeParam(req.params.requestId);
    const fileUrl = clean(req.body?.fileUrl, 1000);
    const fileName = clean(req.body?.fileName, 200);
    if (!nomadUserId || !requestId || !fileUrl) {
      return res.status(400).json({ message: "A document file is required." });
    }

    const record = await findOwnedCase(routeParam(req.params.caseRef), nomadUserId);
    if (!record) return res.status(404).json({ message: "Partner case not found." });

    const documentRequest = record.documentRequests.find((item) => String((item as any)._id) === requestId);
    if (!documentRequest) return res.status(404).json({ message: "Document request not found." });
    if (!["requested", "reupload_requested", "uploaded"].includes(documentRequest.status)) {
      return res.status(409).json({ message: "This document is already locked for partner review." });
    }

    const replacedFileUrl = documentRequest.fileUrl || "";
    documentRequest.fileUrl = fileUrl;
    documentRequest.fileName = fileName;
    documentRequest.status = "uploaded";
    documentRequest.submittedAt = null;
    record.timeline.push(
      timeline("document_draft_uploaded", "client", nomadUserId, `${documentRequest.name} saved as a client draft.`, {
        requestId,
        name: documentRequest.name,
      }),
    );
    await record.save();
    const visaApplications = (await applicationsForCase(record.caseRef)).map(safeVisaApplicationForClient);
    return res.status(200).json({
      message: "Document saved as a draft.",
      data: { ...clientSafeCase(record), visaApplications },
      replacedFileUrl,
    });
  } catch (error) {
    next(error);
  }
};

export const removeNomadsCaseDocumentDraft = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const nomadUserId = clean(req.body?.nomadUserId, 120);
    const requestId = routeParam(req.params.requestId);
    if (!nomadUserId || !requestId) return res.status(400).json({ message: "Nomads user and document request are required." });
    const record = await findOwnedCase(routeParam(req.params.caseRef), nomadUserId);
    if (!record) return res.status(404).json({ message: "Partner case not found." });
    const documentRequest = record.documentRequests.find((item) => String((item as any)._id) === requestId);
    if (!documentRequest) return res.status(404).json({ message: "Document request not found." });
    if (documentRequest.status !== "uploaded") return res.status(409).json({ message: "Only a draft upload can be removed." });

    const removedFileUrl = documentRequest.fileUrl || "";
    documentRequest.fileUrl = "";
    documentRequest.fileName = "";
    documentRequest.status = documentRequest.reviewNote ? "reupload_requested" : "requested";
    documentRequest.submittedAt = null;
    record.timeline.push(timeline("document_draft_removed", "client", nomadUserId, `${documentRequest.name} draft removed.`, { requestId, name: documentRequest.name }));
    await record.save();
    const visaApplications = (await applicationsForCase(record.caseRef)).map(safeVisaApplicationForClient);
    return res.status(200).json({
      message: "Draft document removed.",
      data: { ...clientSafeCase(record), visaApplications },
      removedFileUrl,
    });
  } catch (error) {
    next(error);
  }
};

export const submitNomadsCaseDocument = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const nomadUserId = clean(req.body?.nomadUserId, 120);
    const requestId = routeParam(req.params.requestId);
    if (!nomadUserId || !requestId) return res.status(400).json({ message: "Nomads user and document request are required." });
    const record = await findOwnedCase(routeParam(req.params.caseRef), nomadUserId);
    if (!record) return res.status(404).json({ message: "Partner case not found." });
    const documentRequest = record.documentRequests.find((item) => String((item as any)._id) === requestId);
    if (!documentRequest) return res.status(404).json({ message: "Document request not found." });
    if (documentRequest.status !== "uploaded" || !documentRequest.fileUrl) {
      return res.status(409).json({ message: "Upload and review the document before submitting it." });
    }

    documentRequest.status = "submitted";
    documentRequest.submittedAt = new Date();
    documentRequest.reviewedAt = null;
    documentRequest.reviewNote = "";
    record.timeline.push(timeline("document_submitted", "client", nomadUserId, `${documentRequest.name} submitted by the client.`, { requestId, name: documentRequest.name }));
    const partner = record.selectedPartnerId ? await Partner.findById(record.selectedPartnerId) : null;
    if (partner) {
      partner.notifications.push({
        title: "Client uploaded a document",
        description: `${documentRequest.name} is ready for review in case ${record.caseRef}.`,
        category: "visa-lead",
        isActionRequired: true,
        readAt: null,
        targetUrl: `/services/visaPartner/applications/${record.caseRef}`,
        createdAt: new Date(),
      });
    }
    await Promise.all([
      record.save(),
      partner?.save(),
      syncApplicationDocument(documentRequest, {
        status: "received",
        fileUrl: documentRequest.fileUrl,
        fileName: documentRequest.fileName,
        submittedAt: documentRequest.submittedAt,
      }, record.caseRef),
    ]);
    if (partner) emitNotificationForPartner(partner);
    sendPartnerCaseEmail(record, "Client uploaded a document", "Document review", `${documentRequest.name} is ready for your review.`, true);
    const visaApplications = (await applicationsForCase(record.caseRef)).map(safeVisaApplicationForClient);
    return res.status(200).json({
      message: "Document submitted to your partner.",
      data: { ...clientSafeCase(record), visaApplications },
    });
  } catch (error) {
    next(error);
  }
};

export const listMyCases = async (req: AuthedRequest, res: Response, next: NextFunction) => {
  try {
    // baseQuery (partner + service only) scopes the status-bucket counts used
    // by the leads pages' summary cards, which stay totals across every
    // status regardless of the status/search filters applied to the list below.
    const baseQuery: Record<string, unknown> = { selectedPartnerId: req.partnerId };
    await expireStaleAssignments(baseQuery);
    await expireStaleQuoteDeadlines(baseQuery);
    const service = clean(req.query.service, 60);
    if (service && isService(service)) baseQuery.service = service;

    const listQuery: Record<string, unknown> = { ...baseQuery };
    // Comma-separated so a page's "status" filter can map one display bucket
    // (e.g. Visa Support's "Completed" also covers payment_confirmed/in_progress)
    // to several real statuses at once.
    const statuses = clean(req.query.status, 200).split(",").map((value) => value.trim()).filter(isStatus);
    if (statuses.length === 1) listQuery.status = statuses[0];
    else if (statuses.length > 1) listQuery.status = { $in: statuses };
    const search = clean(req.query.search, 160);
    if (search) {
      const regex = new RegExp(escapeRegExp(search), "i");
      listQuery.$or = [
        { caseRef: regex },
        { "clientSnapshot.fullName": regex },
        { "clientSnapshot.nationality": regex },
        { "requestDetails.visaType": regex },
        { "requestDetails.destinationCountry": regex },
        { "requestDetails.destinationState": regex },
      ];
    }

    const cursor = PartnerServiceCase.find(listQuery).sort({ updatedAt: -1 });

    // page/limit are opt-in: dashboards and analytics on this same endpoint
    // need the full set for their counts/charts, so omitting them keeps the
    // old unpaginated response untouched.
    const page = Math.max(1, Number(req.query.page) || 0);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 0));
    if (page && limit) {
      const [records, total, statusCounts] = await Promise.all([
        cursor.skip((page - 1) * limit).limit(limit).lean(),
        PartnerServiceCase.countDocuments(listQuery),
        PartnerServiceCase.aggregate([{ $match: baseQuery }, { $group: { _id: "$status", count: { $sum: 1 } } }]),
      ]);
      const counts: Record<string, number> = {};
      statusCounts.forEach((entry: { _id: string; count: number }) => { counts[entry._id] = entry.count; });
      return res.status(200).json({ data: records.map(partnerSafeCase), total, page, limit, counts });
    }

    const records = await cursor.lean();
    return res.status(200).json({ data: records.map(partnerSafeCase) });
  } catch (error) {
    next(error);
  }
};

export const getMyCase = async (req: AuthedRequest, res: Response, next: NextFunction) => {
  try {
    const record = await PartnerServiceCase.findOne({
      caseRef: routeParam(req.params.caseRef).toUpperCase(),
      selectedPartnerId: req.partnerId,
    });
    if (!record) return res.status(404).json({ message: "Partner case not found." });
    await expireCaseAssignment(record);
    await expireQuoteDeadline(record);
    if (record.service === "visaPartner" && ["payment_confirmed", "in_progress"].includes(record.status) && record.selectedPartnerId) {
      await ensureVisaApplicationsForCase(record, "system", "");
    }
    const visaApplications = record.service === "visaPartner"
      ? await VisaApplication.find({ caseRef: record.caseRef, partnerId: req.partnerId }).sort({ applicantIndex: 1 }).lean()
      : [];
    return res.status(200).json({ data: { ...partnerSafeCase(record), visaApplications } });
  } catch (error) {
    next(error);
  }
};

export const decideMyCase = async (req: AuthedRequest, res: Response, next: NextFunction) => {
  try {
    const decision = clean(req.body?.decision, 20).toLowerCase();
    const reason = clean(req.body?.reason, 800);
    if (!(["accepted", "declined"] as const).includes(decision as "accepted" | "declined")) {
      return res.status(400).json({ message: "Decision must be accepted or declined." });
    }
    if (decision === "declined" && !reason) {
      return res.status(400).json({ message: "Add a reason before declining the lead." });
    }
    const record = await PartnerServiceCase.findOne({
      caseRef: routeParam(req.params.caseRef).toUpperCase(),
      selectedPartnerId: req.partnerId,
    });
    if (!record) return res.status(404).json({ message: "Partner case not found." });
    await expireCaseAssignment(record);
    if (record.status !== "awaiting_partner") {
      return res.status(409).json({ message: record.status === "partner_response_expired" ? "The response time expired. The client can now choose another partner." : "This lead has already been reviewed." });
    }

    const accepted = decision === "accepted";
    record.partnerDecision = { status: accepted ? "accepted" : "declined", reason, decidedAt: new Date() };
    record.status = accepted ? "accepted_awaiting_quote" : "partner_declined";
    record.waitingOn = accepted ? "partner" : "client";
    record.partnerResponseDueAt = null;
    if (accepted) record.quoteDueAt = (await quoteResponseWindow()).dueAt;
    const assignment = record.partnerAssignments.at(-1);
    if (assignment?.outcome === "pending") {
      assignment.outcome = accepted ? "accepted" : "declined";
      assignment.decidedAt = new Date();
      assignment.reason = reason;
    }
    record.timeline.push(
      timeline(
        accepted ? "partner_accepted" : "partner_declined",
        "partner",
        String(req.partnerId || ""),
        accepted ? "Partner accepted the Visa Support lead." : `Partner declined the lead: ${reason}`,
      ),
    );
    await record.save();
    sendClientCaseEmail(
      record,
      accepted ? "Your Visa Support partner accepted the request" : "Your selected partner declined the request",
      accepted ? "Quote preparation" : "Choose another partner",
      accepted ? "Your partner accepted the case and is preparing the service quote." : `Your partner could not take this request: ${reason}`,
    );
    return res.status(200).json({
      message: accepted ? "Lead accepted." : "Lead declined.",
      data: partnerSafeCase(record),
    });
  } catch (error) {
    next(error);
  }
};

const CANCELLABLE_BY_PARTNER: PartnerCaseStatus[] = ["accepted_awaiting_quote", "quote_received", "negotiating", "quote_declined"];

export const cancelMyCase = async (req: AuthedRequest, res: Response, next: NextFunction) => {
  try {
    const reason = clean(req.body?.reason, 800);
    if (!reason) return res.status(400).json({ message: "Add a reason before cancelling this case." });

    const record = await PartnerServiceCase.findOne({
      caseRef: routeParam(req.params.caseRef).toUpperCase(),
      selectedPartnerId: req.partnerId,
    });
    if (!record) return res.status(404).json({ message: "Partner case not found." });
    if (!CANCELLABLE_BY_PARTNER.includes(record.status)) {
      return res.status(409).json({ message: "This case can no longer be cancelled from here." });
    }

    record.status = "cancelled";
    record.waitingOn = "closed";
    record.timeline.push(
      timeline("case_cancelled", "partner", String(req.partnerId || ""), `Partner cancelled the case: ${reason}`, { reason }),
    );
    await record.save();
    sendClientCaseEmail(record, "Your Visa Support case was cancelled", "Cancelled", `Your partner cancelled the case: ${reason}`);
    return res.status(200).json({ message: "Case cancelled.", data: partnerSafeCase(record) });
  } catch (error) {
    next(error);
  }
};

export const startNomadsVisaApplications = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const nomadUserId = clean(req.body?.nomadUserId, 120);
    if (!nomadUserId) return res.status(400).json({ message: "Nomads user is required." });
    const record = await findOwnedCase(routeParam(req.params.caseRef), nomadUserId);
    if (!record) return res.status(404).json({ message: "Partner case not found." });
    if (record.service !== "visaPartner") return res.status(409).json({ message: "This is not a Visa Support case." });
    if (!record.selectedPartnerId) return res.status(409).json({ message: "Choose a partner before starting the application." });
    if (!["payment_confirmed", "in_progress"].includes(record.status)) {
      return res.status(409).json({ message: "Application details open after payment is confirmed." });
    }

    const { existingCount, visaApplications } = await ensureVisaApplicationsForCase(record, "client", nomadUserId);
    return res.status(existingCount ? 200 : 201).json({
      message: existingCount ? "Visa application details are already available." : "Visa application details are ready.",
      data: { ...clientSafeCase(record), visaApplications: visaApplications.map(safeVisaApplicationForClient) },
      idempotent: existingCount > 0,
    });
  } catch (error) {
    next(error);
  }
};

export const updateNomadsVisaApplicationIntake = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const nomadUserId = clean(req.body?.nomadUserId, 120);
    const reference = routeParam(req.params.applicationRef).toUpperCase();
    const application = await VisaApplication.findOne({ applicationRef: reference, nomadUserId });
    if (!application) return res.status(404).json({ message: "Visa application not found." });
    if (application.clientIntake?.status === "submitted") {
      return res.status(409).json({ message: "This application was submitted and can no longer be edited unless the partner requests changes." });
    }
    if (["submitted", "under_review", "approved", "rejected", "withdrawn", "completed"].includes(application.status)) {
      return res.status(409).json({ message: "This application has already been submitted to the authority and can no longer be edited here." });
    }

    const applicant = req.body?.applicantSnapshot || {};
    const passport = req.body?.passport || {};
    const travelPlan = req.body?.travelPlan || {};
    const consent = req.body?.clientIntake || {};

    application.set("applicantSnapshot.fullName", clean(applicant.fullName ?? application.applicantSnapshot.fullName, 200));
    application.set("applicantSnapshot.nationality", clean(applicant.nationality ?? application.applicantSnapshot.nationality, 120));
    application.set("applicantSnapshot.gender", clean(applicant.gender ?? application.applicantSnapshot.gender, 80));
    application.set("applicantSnapshot.countryOfResidence", clean(applicant.countryOfResidence ?? application.applicantSnapshot.countryOfResidence, 120));
    if (Object.hasOwn(applicant, "dateOfBirth")) application.set("applicantSnapshot.dateOfBirth", optionalDate(applicant.dateOfBirth, "date of birth"));

    application.set("passport.number", clean(passport.number ?? application.passport?.number, 80));
    application.set("passport.issuingCountry", clean(passport.issuingCountry ?? application.passport?.issuingCountry, 120));
    application.set("passport.placeOfIssue", clean(passport.placeOfIssue ?? application.passport?.placeOfIssue, 160));
    if (Object.hasOwn(passport, "issueDate")) application.set("passport.issueDate", optionalDate(passport.issueDate, "passport issue date"));
    if (Object.hasOwn(passport, "expiryDate")) application.set("passport.expiryDate", optionalDate(passport.expiryDate, "passport expiry date"));

    application.set("travelPlan.purposeOfTravel", clean(travelPlan.purposeOfTravel ?? application.travelPlan?.purposeOfTravel, 300));
    application.set("travelPlan.destinationAddress", clean(travelPlan.destinationAddress ?? application.travelPlan?.destinationAddress, 500));
    application.set("travelPlan.fundingSource", clean(travelPlan.fundingSource ?? application.travelPlan?.fundingSource, 200));
    application.set("travelPlan.sponsorName", clean(travelPlan.sponsorName ?? application.travelPlan?.sponsorName, 200));
    if (Object.hasOwn(travelPlan, "intendedArrival")) application.set("travelPlan.intendedArrival", optionalDate(travelPlan.intendedArrival, "intended arrival date"));
    if (Object.hasOwn(travelPlan, "intendedDeparture")) application.set("travelPlan.intendedDeparture", optionalDate(travelPlan.intendedDeparture, "intended departure date"));
    if (Object.hasOwn(travelPlan, "entriesRequested")) {
      const entriesRequested = clean(travelPlan.entriesRequested, 30);
      if (!["not_set", "single", "multiple", "transit"].includes(entriesRequested)) return res.status(400).json({ message: "Choose a valid entry type." });
      application.set("travelPlan.entriesRequested", entriesRequested);
    }

    const birthDate = application.applicantSnapshot?.dateOfBirth;
    if (birthDate && birthDate.getTime() > Date.now()) return res.status(400).json({ message: "Date of birth cannot be in the future." });
    if (application.passport?.issueDate && application.passport?.expiryDate && application.passport.expiryDate <= application.passport.issueDate) {
      return res.status(400).json({ message: "Passport expiry date must be after its issue date." });
    }
    if (application.travelPlan?.intendedArrival && application.travelPlan?.intendedDeparture && application.travelPlan.intendedDeparture < application.travelPlan.intendedArrival) {
      return res.status(400).json({ message: "Intended departure must be after intended arrival." });
    }

    if (Array.isArray(req.body?.questionnaireAnswers)) {
      const answers = new Map(req.body.questionnaireAnswers.slice(0, 100).map((entry: any) => [clean(entry?.key, 120), entry?.answer]));
      application.questionnaire.forEach((questionItem: any) => {
        if (!answers.has(questionItem.key)) return;
        questionItem.answer = normalizedQuestionAnswer(questionItem, answers.get(questionItem.key));
      });
    }

    application.set("clientIntake.informationConfirmed", Boolean(consent.informationConfirmed));
    application.set("clientIntake.consentToProcess", Boolean(consent.consentToProcess));
    application.set("clientIntake.representationAuthorized", Boolean(consent.representationAuthorized));
    if (application.clientIntake?.status === "changes_requested") application.set("clientIntake.status", "draft");
    application.lastUpdate = "Client saved the application details as a draft.";
    application.timeline.push(applicationTimeline("client_intake_saved", "client", nomadUserId, "Client saved application details."));
    await application.save();

    const record = await findOwnedCase(application.caseRef, nomadUserId);
    if (!record) return res.status(404).json({ message: "Partner case not found." });
    const visaApplications = (await applicationsForCase(record.caseRef)).map(safeVisaApplicationForClient);
    return res.status(200).json({ message: "Application draft saved.", data: { ...clientSafeCase(record), visaApplications } });
  } catch (error) {
    if (error instanceof Error && /^(Enter|Choose|Answer)/.test(error.message)) return res.status(400).json({ message: error.message });
    next(error);
  }
};

export const submitNomadsVisaApplicationIntake = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const nomadUserId = clean(req.body?.nomadUserId, 120);
    const reference = routeParam(req.params.applicationRef).toUpperCase();
    const application = await VisaApplication.findOne({ applicationRef: reference, nomadUserId });
    if (!application) return res.status(404).json({ message: "Visa application not found." });
    if (application.clientIntake?.status === "submitted") {
      return res.status(409).json({ message: "This application has already been submitted." });
    }
    if (!["intake_pending", "documents_pending", "documents_under_review", "additional_documents_required"].includes(application.status)) {
      return res.status(409).json({ message: "This application intake can no longer be submitted." });
    }

    const missing = [
      (!application.applicantSnapshot?.fullName || /^Applicant\s+\d+$/i.test(application.applicantSnapshot.fullName)) && "full name",
      !application.applicantSnapshot?.dateOfBirth && "date of birth",
      !application.applicantSnapshot?.nationality && "nationality",
      !application.applicantSnapshot?.countryOfResidence && "country of residence",
      !application.passport?.number && "passport number",
      !application.passport?.issuingCountry && "passport issuing country",
      !application.passport?.issueDate && "passport issue date",
      !application.passport?.expiryDate && "passport expiry date",
      !application.travelPlan?.purposeOfTravel && "purpose of travel",
      !application.travelPlan?.intendedArrival && "intended arrival",
      !application.travelPlan?.intendedDeparture && "intended departure",
      application.travelPlan?.entriesRequested === "not_set" && "entry type",
      !application.travelPlan?.fundingSource && "funding source",
      ...(application.questionnaire || []).filter((questionItem: any) => questionItem.required && !questionHasAnswer(questionItem)).map((questionItem: any) => questionItem.label),
    ].filter(Boolean);
    if (missing.length) return res.status(409).json({ message: `Complete these details first: ${missing.join(", ")}.` });
    if (!application.clientIntake?.informationConfirmed || !application.clientIntake?.consentToProcess) {
      return res.status(409).json({ message: "Confirm the information and consent to secure document processing before submitting." });
    }

    const submittedAt = new Date();
    application.set("clientIntake.status", "submitted");
    application.set("clientIntake.submittedAt", submittedAt);
    application.status = "documents_pending";
    application.lastUpdate = "Application details submitted. The partner will confirm the final document requirements.";
    application.timeline.push(applicationTimeline("client_intake_submitted", "client", nomadUserId, application.lastUpdate));

    const record = await findOwnedCase(application.caseRef, nomadUserId);
    if (!record) return res.status(404).json({ message: "Partner case not found." });
    record.status = "in_progress";
    const anotherClientFormIsPending = await VisaApplication.exists({
      caseRef: application.caseRef,
      _id: { $ne: application._id },
      "clientIntake.status": { $ne: "submitted" },
    });
    record.waitingOn = anotherClientFormIsPending ? "client" : "partner";
    record.timeline.push(timeline("visa_application_intake_submitted", "client", nomadUserId, `${application.applicationRef}: client intake submitted for review.`, { applicationRef: application.applicationRef }));
    const partner = record.selectedPartnerId ? await Partner.findById(record.selectedPartnerId) : null;
    if (partner) {
      partner.notifications.push({
        title: "Client application submitted",
        description: `${record.clientSnapshot.fullName} submitted ${application.applicationRef} for review.`,
        category: "visa-lead",
        isActionRequired: true,
        readAt: null,
        targetUrl: `/services/visaPartner/applications/${record.caseRef}`,
        createdAt: new Date(),
      });
    }
    await Promise.all([application.save(), record.save(), partner?.save()]);
    if (partner) emitNotificationForPartner(partner);
    sendPartnerCaseEmail(record, "Client application submitted", "Action required", `${application.applicationRef} is ready for your review and document requirements.`, true);
    const visaApplications = (await applicationsForCase(record.caseRef)).map(safeVisaApplicationForClient);
    return res.status(200).json({ message: "Application sent to your Visa Support partner.", data: { ...clientSafeCase(record), visaApplications } });
  } catch (error) {
    next(error);
  }
};

export const startMyVisaApplications = async (req: AuthedRequest, res: Response, next: NextFunction) => {
  try {
    const record = await PartnerServiceCase.findOne({
      caseRef: routeParam(req.params.caseRef).toUpperCase(),
      selectedPartnerId: req.partnerId,
    });
    if (!record) return res.status(404).json({ message: "Partner case not found." });
    if (record.service !== "visaPartner") {
      return res.status(409).json({ message: "Visa applications can only be created for Visa Support cases." });
    }
    if (!["payment_confirmed", "in_progress"].includes(record.status)) {
      return res.status(409).json({ message: "Applications can only start after payment is confirmed." });
    }
    if (!record.selectedPartnerId) {
      return res.status(409).json({ message: "This case does not have an assigned partner." });
    }

    const visaApplications = await VisaApplication.find({ caseRef: record.caseRef, partnerId: req.partnerId })
      .sort({ applicantIndex: 1 });
    if (!visaApplications.length) {
      return res.status(409).json({ message: "The client has not opened their Visa application forms yet." });
    }
    return res.status(200).json({
      message: "Visa applications are available for review.",
      data: { ...partnerSafeCase(record), visaApplications },
      idempotent: true,
    });
  } catch (error) {
    next(error);
  }
};

export const updateMyVisaApplication = async (req: AuthedRequest, res: Response, next: NextFunction) => {
  try {
    const reference = routeParam(req.params.applicationRef).toUpperCase();
    const nextStatus = clean(req.body?.status, 80).toLowerCase();
    const sendDocumentRequests = Boolean(req.body?.sendDocumentRequests);
    const sendQuestionRequests = Boolean(req.body?.sendQuestionRequests);
    const note = clean(req.body?.note, 1000);
    if (!sendDocumentRequests && !sendQuestionRequests && !isVisaApplicationStatus(nextStatus)) {
      return res.status(400).json({ message: "Choose a valid Visa application status." });
    }
    if (["applicantSnapshot", "passport", "travelPlan", "clientIntake"].some((field) => Object.hasOwn(req.body || {}, field))) {
      return res.status(403).json({ message: "Client identity, passport, travel and consent details are read-only for partners." });
    }

    const application = await VisaApplication.findOne({ applicationRef: reference, partnerId: req.partnerId });
    if (!application) return res.status(404).json({ message: "Visa application not found." });
    const record = await PartnerServiceCase.findOne({ caseRef: application.caseRef, selectedPartnerId: req.partnerId });
    if (!record) return res.status(404).json({ message: "Partner case not found." });
    if (sendDocumentRequests && !["submitted", "changes_requested"].includes(application.clientIntake?.status || "draft")) {
      return res.status(409).json({ message: "The client must submit the application intake before eligibility documents can be requested." });
    }
    const targetStatus: VisaApplicationStatus = sendDocumentRequests
      ? ["submitted", "under_review"].includes(application.status) ? "additional_documents_required" : "documents_pending"
      : sendQuestionRequests ? application.status
      : nextStatus as VisaApplicationStatus;
    if (application.status !== targetStatus && !VISA_APPLICATION_TRANSITIONS[application.status].includes(targetStatus)) {
      return res.status(409).json({
        message: `Application cannot move from ${application.status.replaceAll("_", " ")} to ${targetStatus.replaceAll("_", " ")}.`,
      });
    }

    const previousStatus = application.status;
    const applicant = req.body?.applicantSnapshot || {};
    const passport = req.body?.passport || {};
    const travelPlan = req.body?.travelPlan || {};
    const governmentFee = req.body?.governmentFee || {};
    const biometrics = req.body?.biometrics || {};
    const interview = req.body?.interview || {};

    if (Object.hasOwn(applicant, "fullName")) application.set("applicantSnapshot.fullName", clean(applicant.fullName, 200));
    if (Object.hasOwn(applicant, "nationality")) application.set("applicantSnapshot.nationality", clean(applicant.nationality, 120));
    if (Object.hasOwn(applicant, "gender")) application.set("applicantSnapshot.gender", clean(applicant.gender, 80));
    if (Object.hasOwn(applicant, "countryOfResidence")) application.set("applicantSnapshot.countryOfResidence", clean(applicant.countryOfResidence, 120));
    if (Object.hasOwn(applicant, "dateOfBirth")) application.set("applicantSnapshot.dateOfBirth", optionalDate(applicant.dateOfBirth, "date of birth"));

    if (Object.hasOwn(passport, "number")) application.set("passport.number", clean(passport.number, 80));
    if (Object.hasOwn(passport, "issuingCountry")) application.set("passport.issuingCountry", clean(passport.issuingCountry, 120));
    if (Object.hasOwn(passport, "placeOfIssue")) application.set("passport.placeOfIssue", clean(passport.placeOfIssue, 160));
    if (Object.hasOwn(passport, "issueDate")) application.set("passport.issueDate", optionalDate(passport.issueDate, "passport issue date"));
    if (Object.hasOwn(passport, "expiryDate")) application.set("passport.expiryDate", optionalDate(passport.expiryDate, "passport expiry date"));

    if (Object.hasOwn(travelPlan, "purposeOfTravel")) application.set("travelPlan.purposeOfTravel", clean(travelPlan.purposeOfTravel, 300));
    if (Object.hasOwn(travelPlan, "destinationAddress")) application.set("travelPlan.destinationAddress", clean(travelPlan.destinationAddress, 500));
    if (Object.hasOwn(travelPlan, "fundingSource")) application.set("travelPlan.fundingSource", clean(travelPlan.fundingSource, 200));
    if (Object.hasOwn(travelPlan, "sponsorName")) application.set("travelPlan.sponsorName", clean(travelPlan.sponsorName, 200));
    if (Object.hasOwn(travelPlan, "intendedArrival")) application.set("travelPlan.intendedArrival", optionalDate(travelPlan.intendedArrival, "intended arrival date"));
    if (Object.hasOwn(travelPlan, "intendedDeparture")) application.set("travelPlan.intendedDeparture", optionalDate(travelPlan.intendedDeparture, "intended departure date"));
    if (Object.hasOwn(travelPlan, "entriesRequested")) {
      const entriesRequested = clean(travelPlan.entriesRequested, 30);
      if (!["not_set", "single", "multiple", "transit"].includes(entriesRequested)) {
        return res.status(400).json({ message: "Choose a valid entry type." });
      }
      application.set("travelPlan.entriesRequested", entriesRequested);
    }

    application.externalReference = clean(req.body?.externalReference ?? application.externalReference, 200);
    application.embassyName = clean(req.body?.embassyName ?? application.embassyName, 200);
    application.appointmentLocation = clean(req.body?.appointmentLocation ?? application.appointmentLocation, 300);
    if (Object.hasOwn(req.body || {}, "appointmentAt")) application.appointmentAt = optionalDate(req.body.appointmentAt, "appointment date");
    if (Object.hasOwn(req.body || {}, "applicationMethod")) {
      const applicationMethod = clean(req.body.applicationMethod, 40);
      if (!["not_set", "online", "paper", "visa_application_centre", "embassy"].includes(applicationMethod)) {
        return res.status(400).json({ message: "Choose a valid application method." });
      }
      application.applicationMethod = applicationMethod as typeof application.applicationMethod;
    }
    if (Object.hasOwn(req.body || {}, "formStatus")) {
      const formStatus = clean(req.body.formStatus, 30);
      if (!["not_started", "in_progress", "completed"].includes(formStatus)) {
        return res.status(400).json({ message: "Choose a valid application form status." });
      }
      application.formStatus = formStatus as typeof application.formStatus;
    }
    if (Object.hasOwn(req.body || {}, "passportReturnStatus")) {
      const passportReturnStatus = clean(req.body.passportReturnStatus, 40);
      if (!["not_applicable", "with_applicant", "submitted", "ready_for_collection", "dispatched", "returned"].includes(passportReturnStatus)) {
        return res.status(400).json({ message: "Choose a valid passport return status." });
      }
      application.passportReturnStatus = passportReturnStatus as typeof application.passportReturnStatus;
    }

    if (Object.keys(governmentFee).length) {
      const feeStatus = clean(governmentFee.status ?? application.governmentFee?.status, 30);
      if (!["not_recorded", "pending", "paid", "waived"].includes(feeStatus)) {
        return res.status(400).json({ message: "Choose a valid government fee status." });
      }
      application.set("governmentFee", {
        amount: Math.max(0, Number(governmentFee.amount ?? application.governmentFee?.amount) || 0),
        currency: clean(governmentFee.currency ?? application.governmentFee?.currency ?? "USD", 10).toUpperCase(),
        status: feeStatus,
        paidAt: Object.hasOwn(governmentFee, "paidAt")
          ? optionalDate(governmentFee.paidAt, "government fee payment date")
          : application.governmentFee?.paidAt || (feeStatus === "paid" ? new Date() : null),
      });
    }

    const setAttendance = (key: "biometrics" | "interview", value: any) => {
      if (!Object.keys(value).length) return;
      const current = application.get(key) || {};
      const status = clean(value.status ?? current.status, 30);
      if (!["not_confirmed", "not_required", "required", "scheduled", "completed"].includes(status)) {
        throw new Error(`Choose a valid ${key} status.`);
      }
      application.set(key, {
        status,
        appointmentAt: Object.hasOwn(value, "appointmentAt") ? optionalDate(value.appointmentAt, `${key} appointment date`) : current.appointmentAt || null,
        location: clean(value.location ?? current.location, 300),
        completedAt: Object.hasOwn(value, "completedAt")
          ? optionalDate(value.completedAt, `${key} completion date`)
          : current.completedAt || (status === "completed" ? new Date() : null),
      });
    };
    setAttendance("biometrics", biometrics);
    setAttendance("interview", interview);

    if (Array.isArray(req.body?.documentChecklist)) {
      const incomingChecklist = req.body.documentChecklist.slice(0, 50);
      const missingLockedDocument = application.documentChecklist.find(
        (entry: any) => (entry.requestedAt || entry.status !== "not_requested") && !incomingChecklist.some((document: any) => clean(document.key, 100) === entry.key),
      );
      if (missingLockedDocument) {
        return res.status(409).json({ message: `${missingLockedDocument.name} has already been requested and cannot be removed.` });
      }
      const checklist = incomingChecklist.map((document: any, index: number) => {
        const incomingStatus = clean(document.status, 40) as VisaDocumentStatus;
        if (!VISA_DOCUMENT_STATUSES.includes(incomingStatus)) throw new Error(`Choose a valid status for document ${index + 1}.`);
        const existingDocument = application.documentChecklist.find((entry: any) => entry.key === clean(document.key, 100));
        const requestStarted = Boolean(existingDocument?.requestedAt) || (existingDocument && existingDocument.status !== "not_requested");
        const name = clean(requestStarted ? existingDocument?.name : document.name, 200);
        if (!name) throw new Error(`Document ${index + 1} needs a name.`);
        return {
          key: clean(document.key || `custom_${index + 1}`, 100),
          name,
          category: clean(requestStarted ? existingDocument?.category : document.category || "Supporting evidence", 100),
          required: requestStarted ? Boolean(existingDocument?.required) : Boolean(document.required),
          status: requestStarted && incomingStatus === "not_requested" ? existingDocument?.status || "requested" : requestStarted ? incomingStatus : "not_requested",
          note: clean(document.note, 500),
          fileUrl: existingDocument?.fileUrl || "",
          fileName: existingDocument?.fileName || "",
          requestedAt: existingDocument?.requestedAt || null,
          submittedAt: existingDocument?.submittedAt || null,
        };
      });
      application.set("documentChecklist", checklist);
    }
    reconcileApprovedCaseDocuments(application, record);
    if (Array.isArray(req.body?.questionnaire)) {
      const incomingQuestions = req.body.questionnaire.slice(0, 80);
      const existingQuestions = application.questionnaire || [];
      const questionnaire = incomingQuestions.map((incoming: any, index: number) => {
        const incomingKey = clean(incoming.key || `partner_${Date.now()}_${index}`, 120);
        const existing = existingQuestions.find((entry: any) => entry.key === incomingKey);
        if (existing && existing.source !== "partner") {
          const existingDocument = existing as any;
          return existingDocument.toObject ? existingDocument.toObject() : existingDocument;
        }
        const type = clean(incoming.type || existing?.type || "text", 30) as VisaQuestionType;
        if (!["text", "textarea", "select", "date", "boolean"].includes(type)) throw new Error(`Choose a valid type for question ${index + 1}.`);
        const label = clean(incoming.label || existing?.label, 300);
        if (!label) throw new Error(`Question ${index + 1} needs a label.`);
        const options = type === "select" ? stringList(incoming.options || existing?.options, 20) : [];
        if (type === "select" && options.length < 2) throw new Error(`Question ${index + 1} needs at least two options.`);
        return {
          key: incomingKey.startsWith("partner_") ? incomingKey : `partner_${incomingKey}`,
          section: clean(incoming.section || existing?.section || "Partner questions", 120),
          label,
          helpText: clean(incoming.helpText || existing?.helpText, 500),
          type,
          required: Boolean(incoming.required),
          options,
          source: "partner",
          answer: existing?.answer ?? null,
        };
      });
      existingQuestions.forEach((existing: any) => {
        if (questionnaire.some((entry: any) => entry.key === existing.key || entry.key === `partner_${existing.key}`)) return;
        if (existing.source !== "partner" || questionHasAnswer(existing)) questionnaire.push(existing.toObject ? existing.toObject() : existing);
      });
      application.set("questionnaire", questionnaire);
    }
    if (Object.hasOwn(req.body || {}, "internalNotes")) application.internalNotes = clean(req.body.internalNotes, 4000);

    const birthDate = application.applicantSnapshot?.dateOfBirth;
    if (birthDate && birthDate.getTime() > Date.now()) return res.status(400).json({ message: "Date of birth cannot be in the future." });
    const issueDate = application.passport?.issueDate;
    const expiryDate = application.passport?.expiryDate;
    if (issueDate && expiryDate && expiryDate <= issueDate) {
      return res.status(400).json({ message: "Passport expiry date must be after its issue date." });
    }
    const arrival = application.travelPlan?.intendedArrival;
    const departure = application.travelPlan?.intendedDeparture;
    if (arrival && departure && departure < arrival) {
      return res.status(400).json({ message: "Intended departure must be after intended arrival." });
    }

    const submissionStages: VisaApplicationStatus[] = ["ready_to_submit", "appointment_scheduled", "submitted", "under_review", "approved", "rejected", "completed"];
    if (submissionStages.includes(targetStatus)) {
      if (application.clientIntake?.status !== "submitted") {
        return res.status(409).json({ message: "The client must submit their application details and documents first." });
      }
      const missing = [
        !application.applicantSnapshot?.fullName && "applicant name",
        !application.applicantSnapshot?.dateOfBirth && "date of birth",
        !application.applicantSnapshot?.nationality && "nationality",
        !application.passport?.number && "passport number",
        !application.passport?.issuingCountry && "passport issuing country",
        !application.passport?.expiryDate && "passport expiry date",
        !application.visaType && "visa type",
        !application.destinationCountry && "destination country",
      ].filter(Boolean);
      if (missing.length) return res.status(409).json({ message: `Complete these required fields first: ${missing.join(", ")}.` });
      const incompleteDocuments = (application.documentChecklist || []).filter(
        (document) => (
          document.required
          && (Boolean(document.requestedAt) || document.status !== "not_requested")
          && !["accepted", "not_applicable"].includes(document.status)
        ),
      );
      if (incompleteDocuments.length) {
        return res.status(409).json({ message: `Resolve required documents first: ${incompleteDocuments.map((document) => document.name).join(", ")}.` });
      }
      if (application.formStatus !== "completed") return res.status(409).json({ message: "Mark the official application form as completed first." });
    }
    if (targetStatus === "appointment_scheduled" && !application.appointmentAt && application.biometrics?.status !== "scheduled" && application.interview?.status !== "scheduled") {
      return res.status(409).json({ message: "Add the appointment, biometric, or interview date before marking it scheduled." });
    }
    if (["submitted", "under_review", "approved", "rejected", "completed"].includes(targetStatus) && !application.externalReference) {
      return res.status(409).json({ message: "Add the authority application reference before marking the application submitted." });
    }

    const newlyRequestedDocuments = sendDocumentRequests
      ? (application.documentChecklist || []).filter(
        (document) => document.required && document.status === "not_requested" && !document.requestedAt,
      )
      : [];
    if (sendDocumentRequests && !newlyRequestedDocuments.length) {
      return res.status(409).json({ message: "Select at least one new document requirement before sending." });
    }
    if (sendDocumentRequests) {
      const requestedAt = new Date();
      newlyRequestedDocuments.forEach((document) => {
        document.status = "requested";
        document.requestedAt = requestedAt;
      });
    }

    const unansweredPartnerQuestions = (application.questionnaire || []).filter((questionItem: any) => questionItem.source === "partner" && questionItem.required && !questionHasAnswer(questionItem));
    if (sendQuestionRequests && !unansweredPartnerQuestions.length) {
      return res.status(409).json({ message: "Add at least one unanswered required partner question before sending." });
    }
    if (sendQuestionRequests) application.set("clientIntake.status", "changes_requested");

    application.status = targetStatus;
    const statusChanged = previousStatus !== targetStatus;
    application.lastUpdate = sendDocumentRequests
      ? `Document requirements sent: ${newlyRequestedDocuments.map((document) => document.name).join(", ")}.`
      : sendQuestionRequests ? `Additional questions sent: ${unansweredPartnerQuestions.map((questionItem: any) => questionItem.label).join(", ")}.`
      : note || (statusChanged
      ? `Application moved to ${targetStatus.replaceAll("_", " ")}.`
      : application.lastUpdate || "Application details saved.");
    if (targetStatus === "submitted" && !application.submittedAt) application.submittedAt = new Date();
    if (["approved", "rejected", "withdrawn"].includes(targetStatus)) {
      application.decision = {
        outcome: targetStatus as "approved" | "rejected" | "withdrawn",
        decidedAt: new Date(),
        reason: note,
      };
    }
    if (targetStatus === "completed") application.completedAt = new Date();
    application.timeline.push(applicationTimeline(
      sendDocumentRequests ? "document_requirements_sent" : sendQuestionRequests ? "additional_questions_sent" : statusChanged ? "application_status_changed" : "application_saved",
      "partner",
      String(req.partnerId || ""),
      sendDocumentRequests || sendQuestionRequests ? application.lastUpdate : note || (statusChanged ? application.lastUpdate : "Application workspace updated."),
      { previousStatus, status: targetStatus, documentKeys: newlyRequestedDocuments.map((document) => document.key) },
    ));

    record.status = "in_progress";
    if (sendDocumentRequests) {
      const existingKeys = new Set(record.documentRequests.map((document: any) => `${document.applicationRef}:${document.documentKey}`));
      newlyRequestedDocuments.forEach((document: any) => {
        const requestKey = `${application.applicationRef}:${document.key}`;
        if (existingKeys.has(requestKey)) return;
        record.documentRequests.push({
          applicationRef: application.applicationRef,
          documentKey: document.key,
          name: document.name,
          category: document.category || "Supporting evidence",
          instructions: document.note || "",
          required: document.required !== false,
          deadline: null,
          status: "requested",
          requestedById: String(req.partnerId || ""),
          requestedAt: document.requestedAt || new Date(),
          fileUrl: "",
          fileName: "",
          submittedAt: null,
          reviewedAt: null,
          reviewNote: "",
        });
      });
    }
    const clientChangesRequested = application.clientIntake?.status === "changes_requested";
    record.waitingOn = sendDocumentRequests || sendQuestionRequests || clientChangesRequested || ["documents_pending", "additional_documents_required"].includes(targetStatus) ? "client" : "partner";
    if (statusChanged || note || sendDocumentRequests || sendQuestionRequests) {
      record.timeline.push(timeline(
        sendDocumentRequests ? "document_requirements_sent" : sendQuestionRequests ? "additional_questions_sent" : statusChanged ? "visa_application_status_changed" : "visa_application_update",
        "partner",
        String(req.partnerId || ""),
        `${application.applicationRef}: ${application.lastUpdate}`,
        { applicationRef: application.applicationRef, previousStatus, status: targetStatus, documentKeys: newlyRequestedDocuments.map((document) => document.key) },
      ));
    }

    await Promise.all([application.save(), record.save()]);
    if ((statusChanged || note || sendDocumentRequests || sendQuestionRequests) && record.clientSnapshot.email) {
      const email = buildVisaApplicationUpdateEmail({
        clientName: record.clientSnapshot.fullName,
        caseRef: record.caseRef,
        applicationRef: application.applicationRef,
        statusLabel: targetStatus.replaceAll("_", " "),
        message: application.lastUpdate,
        caseUrl: nomadsCaseUrl(record.caseRef),
      });
      sendMail({ to: record.clientSnapshot.email, ...email }).catch((error) => console.error("Failed to send visa application update email:", error));
    }
    const visaApplications = await VisaApplication.find({ caseRef: record.caseRef, partnerId: req.partnerId })
      .sort({ applicantIndex: 1 })
      .lean();
    return res.status(200).json({
      message: "Visa application updated.",
      data: { ...partnerSafeCase(record), visaApplications },
    });
  } catch (error) {
    if (error instanceof Error && /^(Enter|Choose|Document|Question)/.test(error.message)) {
      return res.status(400).json({ message: error.message });
    }
    next(error);
  }
};

export const postMyCaseProgress = async (req: AuthedRequest, res: Response, next: NextFunction) => {
  try {
    const message = clean(req.body?.message, 1000);
    if (!message) return res.status(400).json({ message: "Add an update before posting." });

    const record = await PartnerServiceCase.findOne({
      caseRef: routeParam(req.params.caseRef).toUpperCase(),
      selectedPartnerId: req.partnerId,
    });
    if (!record) return res.status(404).json({ message: "Partner case not found." });
    if (!["payment_confirmed", "in_progress"].includes(record.status)) {
      return res.status(409).json({ message: "Progress updates can only be posted once payment is confirmed." });
    }

    record.status = "in_progress";
    record.timeline.push(timeline("progress_update", "partner", String(req.partnerId || ""), message));
    await record.save();
    sendClientCaseEmail(record, "New Visa application update", "In progress", message);
    return res.status(200).json({ message: "Update posted.", data: partnerSafeCase(record) });
  } catch (error) {
    next(error);
  }
};

export const completeMyCase = async (req: AuthedRequest, res: Response, next: NextFunction) => {
  try {
    const message = clean(req.body?.message, 1000);
    const record = await PartnerServiceCase.findOne({
      caseRef: routeParam(req.params.caseRef).toUpperCase(),
      selectedPartnerId: req.partnerId,
    });
    if (!record) return res.status(404).json({ message: "Partner case not found." });
    if (!["payment_confirmed", "in_progress"].includes(record.status)) {
      return res.status(409).json({ message: "This case cannot be marked completed from its current stage." });
    }

    if (record.service === "visaPartner") {
      const visaApplications = await VisaApplication.find({ caseRef: record.caseRef, partnerId: req.partnerId })
        .select("applicationRef status")
        .lean();
      const unfinished = visaApplications.filter((application) => !["completed", "withdrawn"].includes(application.status));
      if (visaApplications.length && unfinished.length) {
        return res.status(409).json({
          message: `Complete or withdraw all Visa applications first. ${unfinished.length} application${unfinished.length === 1 ? " is" : "s are"} still active.`,
        });
      }
    }

    record.status = "completed";
    record.waitingOn = "closed";
    record.timeline.push(
      timeline("case_completed", "partner", String(req.partnerId || ""), message || "Visa Support service completed.", { message }),
    );
    await record.save();
    sendClientCaseEmail(record, "Visa Support service completed", "Completed", message || "Your partner marked the Visa Support service as completed.");
    return res.status(200).json({ message: "Case marked completed.", data: partnerSafeCase(record) });
  } catch (error) {
    next(error);
  }
};

export const submitMyCaseQuote = async (req: AuthedRequest, res: Response, next: NextFunction) => {
  try {
    const serviceFee = Number(req.body?.serviceFee ?? req.body?.amount);
    const governmentFee = Math.max(0, Number(req.body?.governmentFee || 0));
    const otherCharges = Math.max(0, Number(req.body?.otherCharges || 0));
    const discount = Math.max(0, Number(req.body?.discount || 0));
    const taxRate = Math.max(0, Number(req.body?.taxRate || 0));
    const currency = clean(req.body?.currency, 3).toUpperCase();
    const inclusions = stringList(req.body?.inclusions);
    const exclusions = stringList(req.body?.exclusions);
    const expectedTimeline = clean(req.body?.expectedTimeline, 300);
    const paymentTerms = clean(req.body?.paymentTerms, 1000);
    const notes = clean(req.body?.notes, 2000);
    const validUntil = new Date(String(req.body?.validUntil || ""));
    const grossAmount = serviceFee + governmentFee + otherCharges;
    const subtotal = grossAmount - discount;
    const taxAmount = Number(((subtotal * taxRate) / 100).toFixed(2));
    const totalAmount = Number((subtotal + taxAmount).toFixed(2));
    const amount = totalAmount;

    if (!Number.isFinite(serviceFee) || serviceFee <= 0) {
      return res.status(400).json({ message: "Enter a valid professional service fee." });
    }
    if (![governmentFee, otherCharges, discount, taxRate].every(Number.isFinite)) {
      return res.status(400).json({ message: "Enter valid quote breakdown values." });
    }
    if (taxRate > 100) {
      return res.status(400).json({ message: "Tax rate cannot be more than 100%." });
    }
    if (discount > grossAmount) {
      return res.status(400).json({ message: "Discount cannot exceed the quote subtotal." });
    }
    if (!Number.isFinite(totalAmount) || totalAmount <= 0) {
      return res.status(400).json({ message: "The final quote total must be greater than zero." });
    }
    if (!/^[A-Z]{3}$/.test(currency)) {
      return res.status(400).json({ message: "Choose a valid three-letter currency." });
    }
    if (!inclusions.length) {
      return res.status(400).json({ message: "Add at least one item included in the quote." });
    }
    if (!expectedTimeline) {
      return res.status(400).json({ message: "Add the expected service timeline." });
    }
    if (Number.isNaN(validUntil.getTime()) || validUntil <= new Date()) {
      return res.status(400).json({ message: "Quote validity must be a future date." });
    }

    const record = await PartnerServiceCase.findOne({
      caseRef: routeParam(req.params.caseRef).toUpperCase(),
      selectedPartnerId: req.partnerId,
    });
    if (!record) return res.status(404).json({ message: "Partner case not found." });
    await expireQuoteDeadline(record);
    if (!["accepted_awaiting_quote", "negotiating"].includes(record.status)) {
      return res.status(409).json({ message: record.status === "quote_response_expired" ? "The quote submission window expired. The client can now choose another partner." : "A quote cannot be submitted at this case stage." });
    }

    const planSettings = await getOrCreatePartnerPlanSettings();
    const platformFeePercent = planSettings.visaServiceCommissionPercent;
    // The fee is charged on top of what the partner asked for, not deducted
    // from it — the client pays totalAmount + platformFeeAmount, and the
    // partner is paid exactly totalAmount, the full amount they requested.
    const platformFeeAmount = Number((totalAmount * (platformFeePercent / 100)).toFixed(2));
    const clientTotalAmount = Number((totalAmount + platformFeeAmount).toFixed(2));
    const partnerPayoutAmount = totalAmount;

    record.quoteVersions.forEach((quote) => {
      if (quote.status === "submitted") quote.status = "superseded";
    });
    const version = record.quoteVersions.length + 1;
    record.quoteVersions.push({
      version,
      amount,
      serviceFee,
      governmentFee,
      otherCharges,
      discount,
      taxRate,
      taxAmount,
      subtotal,
      totalAmount,
      platformFeePercent,
      platformFeeAmount,
      clientTotalAmount,
      partnerPayoutAmount,
      currency,
      inclusions,
      exclusions,
      validUntil,
      notes,
      expectedTimeline,
      paymentTerms,
      status: "submitted",
      createdBy: "partner",
      createdById: String(req.partnerId || ""),
      createdAt: new Date(),
    });
    record.status = "quote_received";
    record.waitingOn = "client";
    record.quoteDueAt = null;
    record.timeline.push(
      timeline("quote_submitted", "partner", String(req.partnerId || ""), `Quote version ${version} submitted.`, {
        version,
        amount,
        totalAmount,
        currency,
      }),
    );
    await record.save();
    sendClientCaseEmail(
      record,
      "Your Visa Support quote is ready",
      "Review quote",
      `Your partner submitted quote version ${version} for ${currency} ${clientTotalAmount.toLocaleString()}. Review, negotiate, or accept and pay from your case page.`,
    );
    return res.status(201).json({ message: "Quote sent to the client for review.", data: partnerSafeCase(record) });
  } catch (error) {
    next(error);
  }
};

export const decideMyCaseNegotiation = async (req: AuthedRequest, res: Response, next: NextFunction) => {
  try {
    const decision = clean(req.body?.decision, 20).toLowerCase();
    const amount = Number(req.body?.amount);
    const message = clean(req.body?.message, 1000);
    if (!["accepted", "countered", "declined"].includes(decision)) {
      return res.status(400).json({ message: "Choose to accept, negotiate, or decline the client's counter-offer." });
    }

    const record = await PartnerServiceCase.findOne({
      caseRef: routeParam(req.params.caseRef).toUpperCase(),
      selectedPartnerId: req.partnerId,
    });
    if (!record) return res.status(404).json({ message: "Partner case not found." });
    if (record.status !== "negotiating" || record.waitingOn !== "partner") {
      return res.status(409).json({ message: "This case is not waiting for your negotiation response." });
    }

    const clientOffer = [...(record.negotiationOffers || [])]
      .reverse()
      .find((offer: any) => offer.proposedBy === "client" && offer.status === "pending");
    const quote = record.quoteVersions.at(-1);
    if (!clientOffer || !quote) {
      return res.status(409).json({ message: "No active client counter-offer is available." });
    }

    if (decision === "accepted") {
      const acceptedQuote = acceptNegotiatedOffer(record, clientOffer);
      if (!acceptedQuote) {
        return res.status(409).json({ message: "The counter-offer cannot be applied to this quote." });
      }
      record.timeline.push(
        timeline(
          "client_counter_accepted",
          "partner",
          String(req.partnerId || ""),
          `Partner accepted the client's ${quote.currency} ${clientOffer.amount.toLocaleString()} counter-offer.`,
          { round: clientOffer.round, amount: clientOffer.amount, version: acceptedQuote.version },
        ),
      );
      await record.save();
      sendClientCaseEmail(record, "Your counter-offer was accepted", "Ready for payment", `Your partner accepted the ${quote.currency} ${clientOffer.amount.toLocaleString()} professional service fee. You can now complete payment.`);
      return res.status(200).json({
        message: "Counter-offer accepted. The client can now pay the agreed amount.",
        data: partnerSafeCase(record),
      });
    }

    if (decision === "countered") {
      const lowerBound = Number(clientOffer.amount);
      const upperBound = Number(clientOffer.respondingToAmount);
      if (!Number.isFinite(amount) || amount <= lowerBound || amount >= upperBound) {
        return res.status(400).json({
          message: `Your revised offer must be more than ${quote.currency} ${lowerBound.toLocaleString()} and less than ${quote.currency} ${upperBound.toLocaleString()}.`,
        });
      }
      if (!quoteTotalsForServiceFee(quote, amount)) {
        return res.status(400).json({ message: "This revised amount cannot cover the fixed fees in the quote." });
      }

      clientOffer.status = "superseded";
      clientOffer.resolvedAt = new Date();
      const round = record.negotiationOffers.length + 1;
      record.negotiationOffers.push({
        round,
        amount: money(amount),
        currency: quote.currency,
        proposedBy: "partner",
        proposedById: String(req.partnerId || ""),
        respondingToAmount: lowerBound,
        message,
        status: "pending",
        createdAt: new Date(),
        resolvedAt: null,
      });
      record.status = "negotiating";
      record.waitingOn = "client";
      record.quoteDueAt = null;
      record.timeline.push(
        timeline(
          "partner_counter_offer",
          "partner",
          String(req.partnerId || ""),
          `Partner proposed ${quote.currency} ${money(amount).toLocaleString()} as the professional service fee.`,
          { round, amount: money(amount), clientAmount: lowerBound, message },
        ),
      );
      await record.save();
      sendClientCaseEmail(record, "Partner sent a revised offer", "Review revised offer", `Your partner proposed ${quote.currency} ${money(amount).toLocaleString()} as the professional service fee.`);
      return res.status(200).json({
        message: "Your revised offer was sent to the client.",
        data: partnerSafeCase(record),
      });
    }

    clientOffer.status = "declined";
    clientOffer.resolvedAt = new Date();
    const round = record.negotiationOffers.length + 1;
    record.negotiationOffers.push({
      round,
      amount: Number(clientOffer.respondingToAmount),
      currency: quote.currency,
      proposedBy: "partner",
      proposedById: String(req.partnerId || ""),
      respondingToAmount: Number(clientOffer.amount),
      message: message || "The partner could not accept the counter-offer.",
      status: "pending",
      createdAt: new Date(),
      resolvedAt: null,
    });
    record.status = "quote_received";
    record.waitingOn = "client";
    record.quoteDueAt = null;
    record.timeline.push(
      timeline(
        "client_counter_declined",
        "partner",
        String(req.partnerId || ""),
        `Partner declined the client's counter-offer. ${quote.currency} ${Number(clientOffer.respondingToAmount).toLocaleString()} remains available for the client to accept.`,
        { round, declinedAmount: clientOffer.amount, availableAmount: clientOffer.respondingToAmount, message },
      ),
    );
    await record.save();
    sendClientCaseEmail(record, "Partner declined your counter-offer", "Review previous quote", `Your partner could not accept the counter-offer. Their previous ${quote.currency} ${Number(clientOffer.respondingToAmount).toLocaleString()} service fee remains available.`);
    return res.status(200).json({
      message: "Counter-offer declined. The client can still accept your previous amount or decline the quote.",
      data: partnerSafeCase(record),
    });
  } catch (error) {
    next(error);
  }
};

export const requestMyCaseDocuments = async (req: AuthedRequest, res: Response, next: NextFunction) => {
  try {
    const requests = Array.isArray(req.body?.documents) ? req.body.documents.slice(0, 20) : [];
    if (!requests.length) {
      return res.status(400).json({ message: "Select at least one document to request." });
    }

    const record = await PartnerServiceCase.findOne({
      caseRef: routeParam(req.params.caseRef).toUpperCase(),
      selectedPartnerId: req.partnerId,
    });
    if (!record) return res.status(404).json({ message: "Partner case not found." });
    if (record.status !== "in_progress") {
      return res.status(409).json({
        message: "Document requirements can only be managed after payment from the Visa Applications workspace.",
      });
    }

    const existingNames = new Set(record.documentRequests.map((item) => normalize(item.name)));
    const additions = requests
      .map((item: any) => {
        const deadlineValue = item?.deadline ? new Date(String(item.deadline)) : null;
        return {
          name: clean(item?.name, 180),
          category: clean(item?.category || "Other", 80),
          instructions: clean(item?.instructions, 800),
          required: item?.required !== false,
          deadline: deadlineValue && !Number.isNaN(deadlineValue.getTime()) ? deadlineValue : null,
        };
      })
      .filter((item: any) => item.name && !existingNames.has(normalize(item.name)));

    if (!additions.length) {
      return res.status(409).json({ message: "Those documents have already been requested." });
    }

    const requestedAt = new Date();
    additions.forEach((item: any) => {
      record.documentRequests.push({
        ...item,
        status: "requested",
        requestedById: String(req.partnerId || ""),
        requestedAt,
        reviewedAt: null,
        reviewNote: "",
      });
    });
    record.timeline.push(
      timeline("documents_requested", "partner", String(req.partnerId || ""), `${additions.length} document${additions.length === 1 ? "" : "s"} requested from the client.`, {
        documents: additions.map((item: any) => item.name),
      }),
    );
    await record.save();
    sendClientCaseEmail(record, "Your partner requested documents", "Action required", `Please upload: ${additions.map((item: any) => item.name).join(", ")}.`);
    return res.status(201).json({ message: "Document request sent to the client.", data: partnerSafeCase(record) });
  } catch (error) {
    next(error);
  }
};

export const reviewMyCaseDocument = async (req: AuthedRequest, res: Response, next: NextFunction) => {
  try {
    const action = clean(req.body?.action, 20).toLowerCase();
    const reviewNote = clean(req.body?.reviewNote, 800);
    if (!["approve", "reupload"].includes(action)) {
      return res.status(400).json({ message: "Action must be approve or reupload." });
    }
    if (action === "reupload" && !reviewNote) {
      return res.status(400).json({ message: "Tell the client what needs to be fixed before requesting a re-upload." });
    }

    const record = await PartnerServiceCase.findOne({
      caseRef: routeParam(req.params.caseRef).toUpperCase(),
      selectedPartnerId: req.partnerId,
    });
    if (!record) return res.status(404).json({ message: "Partner case not found." });

    const documentRequest = record.documentRequests.find(
      (item) => String((item as any)._id) === routeParam(req.params.requestId),
    );
    if (!documentRequest) return res.status(404).json({ message: "Document request not found." });
    if (documentRequest.status !== "submitted") {
      return res.status(409).json({ message: "Only a submitted document can be reviewed." });
    }

    documentRequest.status = action === "approve" ? "approved" : "reupload_requested";
    documentRequest.reviewedAt = new Date();
    documentRequest.reviewNote = reviewNote;
    record.timeline.push(
      timeline(
        action === "approve" ? "document_approved" : "document_reupload_requested",
        "partner",
        String(req.partnerId || ""),
        action === "approve"
          ? `${documentRequest.name} approved.`
          : `Re-upload requested for ${documentRequest.name}: ${reviewNote}`,
        { requestId: String((documentRequest as any)._id), name: documentRequest.name },
      ),
    );
    await Promise.all([
      record.save(),
      syncApplicationDocument(documentRequest, {
        status: action === "approve" ? "accepted" : "revision_required",
        fileUrl: documentRequest.fileUrl,
        fileName: documentRequest.fileName,
        submittedAt: documentRequest.submittedAt,
      }, record.caseRef),
    ]);
    const reviewedApplication = documentRequest.applicationRef
      ? await VisaApplication.findOne({ applicationRef: documentRequest.applicationRef })
      : null;
    if (action === "approve" && reviewedApplication?.clientIntake?.status === "changes_requested") {
      const hasDocumentRevision = (reviewedApplication.documentChecklist || []).some(
        (document) => document.status === "revision_required",
      );
      const hasUnansweredPartnerQuestion = (reviewedApplication.questionnaire || []).some(
        (questionItem: any) => questionItem.source === "partner" && questionItem.required && !questionHasAnswer(questionItem),
      );
      if (!hasDocumentRevision && !hasUnansweredPartnerQuestion) {
        reviewedApplication.set("clientIntake.status", "submitted");
        await reviewedApplication.save();
      }
    }
    sendClientCaseEmail(
      record,
      action === "approve" ? "Document approved" : "Document needs to be uploaded again",
      action === "approve" ? "Approved" : "Action required",
      action === "approve" ? `${documentRequest.name} was approved.` : `${documentRequest.name} needs another upload: ${reviewNote}`,
    );
    const visaApplications = await VisaApplication.find({ caseRef: record.caseRef, partnerId: req.partnerId })
      .sort({ applicantIndex: 1 })
      .lean();
    return res.status(200).json({
      message: action === "approve" ? "Document approved." : "Re-upload requested.",
      data: { ...partnerSafeCase(record), visaApplications },
    });
  } catch (error) {
    next(error);
  }
};

const refreshPartnerRating = async (partnerId: mongoose.Types.ObjectId) => {
  const [summary] = await PartnerServiceCase.aggregate([
    { $match: { selectedPartnerId: partnerId, "serviceReview.rating": { $gte: 1, $lte: 5 } } },
    { $group: { _id: "$selectedPartnerId", average: { $avg: "$serviceReview.rating" }, count: { $sum: 1 } } },
  ]);
  await Partner.findByIdAndUpdate(partnerId, {
    rating: summary ? Number(Number(summary.average).toFixed(2)) : null,
    ratingCount: Number(summary?.count || 0),
  });
};

export const submitNomadsCaseReview = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const nomadUserId = clean(req.body?.nomadUserId, 120);
    const rating = Number(req.body?.rating);
    const review = clean(req.body?.review, 1500);
    if (!nomadUserId) return res.status(400).json({ message: "Nomads user is required." });
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      return res.status(400).json({ message: "Choose a rating from 1 to 5 stars." });
    }
    if (review.length < 10) {
      return res.status(400).json({ message: "Share at least 10 characters about your experience." });
    }

    const record = await findOwnedCase(routeParam(req.params.caseRef), nomadUserId);
    if (!record) return res.status(404).json({ message: "Partner case not found." });
    if (record.status !== "completed" || !record.selectedPartnerId) {
      return res.status(409).json({ message: "A review can be submitted after the service is completed." });
    }
    if (record.serviceReview) {
      return res.status(409).json({ message: "This review has already been submitted and cannot be changed." });
    }

    const now = new Date();
    record.serviceReview = {
      rating,
      review,
      submittedByUserId: nomadUserId,
      submittedAt: now,
      updatedAt: now,
    };
    record.timeline.push(
      timeline(
        "service_review_submitted",
        "client",
        nomadUserId,
        `${rating}-star service review submitted.`,
        { rating },
      ),
    );
    await record.save();
    await refreshPartnerRating(record.selectedPartnerId);

    const partner = await Partner.findById(record.selectedPartnerId);
    if (partner) {
      partner.notifications.push({
        title: "New client review",
        description: `${record.clientSnapshot.fullName} rated case ${record.caseRef} ${rating} out of 5 stars.`,
        category: "review",
        isActionRequired: false,
        readAt: null,
        targetUrl: "/reviews-ratings",
        createdAt: now,
      });
      await partner.save();
      emitNotificationForPartner(partner);
    }
    sendPartnerCaseEmail(
      record,
      "You received a new WONO review",
      `${rating} out of 5 stars`,
      review,
      false,
    );
    sendClientCaseEmail(
      record,
      "Thanks for reviewing your partner",
      `${rating} out of 5 stars`,
      "Your feedback is now attached to this completed case and visible to the partner and WONO team.",
    );

    return res.status(201).json({
      message: "Thank you. Your review was shared with the partner.",
      data: clientSafeCase(record),
    });
  } catch (error) {
    next(error);
  }
};

const reviewRow = (record: any) => ({
  id: String(record._id),
  caseRef: record.caseRef,
  service: record.service,
  partnerId: String(record.selectedPartnerId?._id || record.selectedPartnerId || ""),
  partnerName: record.partnerSnapshot?.companyName || record.partnerSnapshot?.fullName || "Partner",
  clientName: record.clientSnapshot?.fullName || "Client",
  destination: [record.requestDetails?.destinationCountry, record.requestDetails?.destinationState].filter(Boolean).join(", "),
  rating: record.serviceReview?.rating,
  review: record.serviceReview?.review || "",
  submittedAt: record.serviceReview?.submittedAt,
  updatedAt: record.serviceReview?.updatedAt,
});

export const listMyReviews = async (req: AuthedRequest, res: Response, next: NextFunction) => {
  try {
    const records = await PartnerServiceCase.find({
      selectedPartnerId: req.partnerId,
      "serviceReview.rating": { $exists: true },
    }).sort({ "serviceReview.updatedAt": -1 }).lean();
    const rows = records.map(reviewRow);
    const averageRating = rows.length
      ? Number((rows.reduce((total, row) => total + Number(row.rating || 0), 0) / rows.length).toFixed(2))
      : null;
    return res.status(200).json({ data: { averageRating, totalReviews: rows.length, reviews: rows } });
  } catch (error) {
    next(error);
  }
};

export const listReviewsAdmin = async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const records = await PartnerServiceCase.find({ "serviceReview.rating": { $exists: true } })
      .populate("selectedPartnerId", "fullName email rating ratingCount isActive")
      .sort({ "serviceReview.updatedAt": -1 })
      .lean();
    return res.status(200).json({ data: records.map(reviewRow) });
  } catch (error) {
    next(error);
  }
};

export const listCasesAdmin = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const query: Record<string, unknown> = {};
    const service = clean(req.query.service, 60);
    const status = clean(req.query.status, 60);
    if (service && isService(service)) query.service = service;
    if (status && isStatus(status)) query.status = status;
    await expireStaleAssignments(query);
    await expireStaleQuoteDeadlines(query);
    const records = await PartnerServiceCase.find(query)
      .populate("selectedPartnerId", "fullName email isActive")
      .sort({ updatedAt: -1 })
      .lean();
    return res.status(200).json({ data: records });
  } catch (error) {
    next(error);
  }
};

export const getCaseAdmin = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const pendingRecord = await PartnerServiceCase.findOne({ caseRef: routeParam(req.params.caseRef).toUpperCase() });
    if (!pendingRecord) return res.status(404).json({ message: "Partner case not found." });
    await expireCaseAssignment(pendingRecord);
    await expireQuoteDeadline(pendingRecord);
    const record = await PartnerServiceCase.findOne({ caseRef: routeParam(req.params.caseRef).toUpperCase() })
      .populate("selectedPartnerId", "fullName email isActive services")
      .lean();
    const visaApplications = record?.service === "visaPartner" ? await applicationsForCase(record.caseRef) : [];
    return res.status(200).json({ data: record ? { ...record, visaApplications } : record });
  } catch (error) {
    next(error);
  }
};

