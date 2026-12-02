import crypto from "crypto";
import type { NextFunction, Request, Response } from "express";
import mongoose from "mongoose";
import Partner from "../models/Partner.js";
import PartnerServiceCase, {
  PARTNER_CASE_STATUSES,
  type PartnerCaseStatus,
} from "../models/PartnerServiceCase.js";
import { getOrCreatePartnerPlanSettings } from "../models/PartnerPlanSettings.js";
import { PARTNER_SERVICES, type PartnerService } from "../constants/partnerServices.js";
import type { AuthedRequest } from "../middlewares/verifyJwt.js";

const clean = (value: unknown, max = 500) => String(value ?? "").trim().slice(0, max);
const routeParam = (value: string | string[] | undefined) => clean(Array.isArray(value) ? value[0] : value, 120);
const normalize = (value: unknown) => clean(value, 200).toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const validEmail = (value: string) => /^\S+@\S+\.\S+$/.test(value);
const stringList = (value: unknown, maxItems = 30) => {
  const values = Array.isArray(value) ? value : String(value ?? "").split(/[\n,]+/);
  return values.map((entry) => clean(entry, 300)).filter(Boolean).slice(0, maxItems);
};
const isService = (value: string): value is PartnerService => PARTNER_SERVICES.includes(value as PartnerService);
const isStatus = (value: string): value is PartnerCaseStatus =>
  PARTNER_CASE_STATUSES.includes(value as PartnerCaseStatus);
const partnerResponseWindow = async () => {
  const settings = await getOrCreatePartnerPlanSettings();
  const fallback = Math.max(1, Number(process.env.PARTNER_RESPONSE_HOURS || 24) || 24);
  const hours = Number(settings.responseExpiryHours) || fallback;
  return { hours, dueAt: new Date(Date.now() + hours * 60 * 60 * 1000) };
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

const partnerCard = (partner: any, service: PartnerService) => {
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
  };
};

const findOwnedCase = (caseRefValue: string, nomadUserId: string) =>
  PartnerServiceCase.findOne({ caseRef: caseRefValue.toUpperCase(), nomadUserId });

const PARTNER_PRIVATE_CLIENT_FIELDS =
  "-clientSnapshot.email -clientSnapshot.contactCode -clientSnapshot.contactNumber";

const partnerSafeCase = (record: any) => {
  const value = typeof record?.toObject === "function" ? record.toObject() : { ...record };
  if (value?.clientSnapshot) {
    delete value.clientSnapshot.email;
    delete value.clientSnapshot.contactCode;
    delete value.clientSnapshot.contactNumber;
  }
  return value;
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
    return res.status(200).json({ data: record.toObject() });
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
    const records = await PartnerServiceCase.find(query).sort({ updatedAt: -1 }).lean();
    return res.status(200).json({ data: records });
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

    const unavailablePartnerIds = new Set(
      (record.partnerAssignments || [])
        .filter((assignment) => ["declined", "expired"].includes(assignment.outcome))
        .map((assignment) => String(assignment.partnerId)),
    );

    const partners = await Partner.find({
      isActive: true,
      services: { $elemMatch: { service: record.service } },
    })
      .select("fullName currentCountry services rating responseTimeMinutes leadsClosed")
      .sort({ rating: -1, responseTimeMinutes: 1, createdAt: 1 })
      .lean();

    const eligible = partners
      .filter((partner) => !unavailablePartnerIds.has(String(partner._id)))
      .filter((partner) =>
        coversDestination(
          partner,
          record.service,
          record.requestDetails.destinationCountry,
          record.requestDetails.destinationState,
        ),
      )
      .map((partner) => partnerCard(partner, record.service));

    return res.status(200).json({ data: eligible, case: record.toObject() });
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
    if (record.selectedPartnerId?.toString() === partnerId && record.status === "awaiting_partner") {
      return res.status(200).json({ message: "Partner already selected.", data: record, idempotent: true });
    }
    if (!["partner_selection", "partner_declined", "partner_response_expired"].includes(record.status)) {
      return res.status(409).json({ message: "The partner can no longer be changed for this case." });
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
    const details = serviceDetailsFor(partner, record.service);
    const responseWindow = await partnerResponseWindow();
    const responseDueAt = responseWindow.dueAt;
    record.selectedPartnerId = partner._id;
    record.partnerSnapshot = {
      fullName: partner.fullName,
      companyName: details?.companyName || partner.fullName,
      email: partner.email,
    };
    record.status = "awaiting_partner";
    record.waitingOn = "partner";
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
    return res.status(200).json({ message: "Partner selected successfully.", data: record });
  } catch (error) {
    next(error);
  }
};

export const decideNomadsCaseQuote = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const nomadUserId = clean(req.body?.nomadUserId, 120);
    const decision = clean(req.body?.decision, 20).toLowerCase();
    const reason = clean(req.body?.reason, 1000);
    if (!["accepted", "declined"].includes(decision)) {
      return res.status(400).json({ message: "Quote decision must be accepted or declined." });
    }
    if (decision === "declined" && !reason) {
      return res.status(400).json({ message: "Add the changes you need before requesting a revised quote." });
    }

    const record = await findOwnedCase(routeParam(req.params.caseRef), nomadUserId);
    if (!record) return res.status(404).json({ message: "Partner case not found." });
    if (record.status !== "quote_received") {
      return res.status(409).json({ message: "This quote is no longer awaiting your review." });
    }
    const quote = record.quoteVersions.at(-1);
    if (!quote || quote.status !== "submitted") {
      return res.status(409).json({ message: "No active quote is available for review." });
    }

    const accepted = decision === "accepted";
    quote.status = accepted ? "accepted" : "declined";
    record.status = accepted ? "quote_accepted" : "negotiating";
    record.waitingOn = accepted ? "payment" : "partner";
    if (accepted) record.acceptedQuoteVersionId = (quote as any)._id;
    record.timeline.push(
      timeline(
        accepted ? "quote_accepted" : "quote_revision_requested",
        "client",
        nomadUserId,
        accepted ? `Quote version ${quote.version} accepted.` : `Quote revision requested: ${reason}`,
        { version: quote.version, reason },
      ),
    );
    await record.save();
    return res.status(200).json({
      message: accepted ? "Quote accepted. Payment instructions will follow." : "Your revision request was sent to the partner.",
      data: record.toObject(),
    });
  } catch (error) {
    next(error);
  }
};

export const submitNomadsCaseDocument = async (req: Request, res: Response, next: NextFunction) => {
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
    if (!["requested", "reupload_requested"].includes(documentRequest.status)) {
      return res.status(409).json({ message: "This document has already been submitted." });
    }

    documentRequest.fileUrl = fileUrl;
    documentRequest.fileName = fileName;
    documentRequest.status = "submitted";
    documentRequest.submittedAt = new Date();
    documentRequest.reviewedAt = null;
    documentRequest.reviewNote = "";
    record.timeline.push(
      timeline("document_submitted", "client", nomadUserId, `${documentRequest.name} uploaded by the client.`, {
        requestId,
        name: documentRequest.name,
      }),
    );
    await record.save();
    return res.status(200).json({ message: "Document uploaded successfully.", data: record.toObject() });
  } catch (error) {
    next(error);
  }
};

export const listMyCases = async (req: AuthedRequest, res: Response, next: NextFunction) => {
  try {
    const query: Record<string, unknown> = { selectedPartnerId: req.partnerId };
    await expireStaleAssignments(query);
    const service = clean(req.query.service, 60);
    const status = clean(req.query.status, 60);
    if (service && isService(service)) query.service = service;
    if (status && isStatus(status)) query.status = status;
    const records = await PartnerServiceCase.find(query)
      .select(PARTNER_PRIVATE_CLIENT_FIELDS)
      .sort({ updatedAt: -1 })
      .lean();
    return res.status(200).json({ data: records });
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
    return res.status(200).json({ data: partnerSafeCase(record) });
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
    return res.status(200).json({
      message: accepted ? "Lead accepted." : "Lead declined.",
      data: partnerSafeCase(record),
    });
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
    if (!["accepted_awaiting_quote", "negotiating"].includes(record.status)) {
      return res.status(409).json({ message: "A quote cannot be submitted at this case stage." });
    }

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
    record.timeline.push(
      timeline("quote_submitted", "partner", String(req.partnerId || ""), `Quote version ${version} submitted.`, {
        version,
        amount,
        totalAmount,
        currency,
      }),
    );
    await record.save();
    return res.status(201).json({ message: "Quote sent to the client for review.", data: partnerSafeCase(record) });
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
    if (["awaiting_partner", "partner_declined", "partner_response_expired", "cancelled", "completed"].includes(record.status)) {
      return res.status(409).json({ message: "Documents cannot be requested at this case stage." });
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
    await record.save();
    return res.status(200).json({ message: action === "approve" ? "Document approved." : "Re-upload requested.", data: partnerSafeCase(record) });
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
    const record = await PartnerServiceCase.findOne({ caseRef: routeParam(req.params.caseRef).toUpperCase() })
      .populate("selectedPartnerId", "fullName email isActive services")
      .lean();
    return res.status(200).json({ data: record });
  } catch (error) {
    next(error);
  }
};

