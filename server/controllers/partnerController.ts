import type { Request, Response, NextFunction } from "express";
import type { Types } from "mongoose";
import jwt from "jsonwebtoken";
import Partner from "../models/Partner.js";
import PartnerServiceAccessRequest from "../models/PartnerServiceAccessRequest.js";
import Commission from "../models/Commission.js";
import FollowUp from "../models/FollowUp.js";
import PartnerServiceCase from "../models/PartnerServiceCase.js";
import { PARTNER_SERVICES, isPartnerService, type PartnerService } from "../constants/partnerServices.js";
import { deleteFileFromS3, uploadFileToS3 } from "../config/s3config.js";
import { validateStrongPassword } from "../utils/password.js";
import { reconcilePartnerVisaCommissions } from "../utils/commissionLedger.js";
import { notificationBus } from "../lib/notificationBus.js";

interface AuthedRequest extends Request {
  partnerId?: string;
  file?: Express.Multer.File;
}

const SETUP_DOCUMENT_KINDS = ["signedAgreement", "businessDocument"];
const MAX_BUSINESS_DOCUMENTS = 5;
const PROFILE_IMAGE_KINDS = ["profilePicture", "companyLogo"] as const;
const TOUR_KEY_PATTERN = /^[a-z0-9][a-z0-9_-]{0,119}$/;
const TOUR_STATUSES = new Set(["completed", "skipped"]);

// Mirrors authController's token settings so a password change can rotate the
// refresh cookie without sending the partner through the login flow again.
const ACCESS_TOKEN_EXPIRY = "15m";
const REFRESH_TOKEN_EXPIRY = "7d";
const accessSecret = () => process.env.JWT_SECRET as string;
const refreshSecret = () => (process.env.REFRESH_TOKEN_SECRET || process.env.JWT_SECRET) as string;
const refreshCookieOptions = {
  httpOnly: true,
  secure: true,
  sameSite: "none" as const,
  maxAge: 7 * 24 * 60 * 60 * 1000,
};

const issuePartnerTokens = (partnerId: Types.ObjectId, email: string) => ({
  accessToken: jwt.sign({ partnerId, email }, accessSecret(), { expiresIn: ACCESS_TOKEN_EXPIRY }),
  refreshToken: jwt.sign({ partnerId }, refreshSecret(), { expiresIn: REFRESH_TOKEN_EXPIRY }),
});

const toSafeFileName = (name: unknown) =>
  String(name || "document")
    .replace(/[^A-Za-z0-9._-]+/g, "_")
    .replace(/^_+|_+$/g, "") || "document";

// GET /api/partners/me
export const getMe = async (req: AuthedRequest, res: Response, next: NextFunction) => {
  try {
    const partner = await Partner.findById(req.partnerId).select("-password -refreshToken -previousRefreshToken -previousRefreshTokenExpires -tourProgress").lean();
    if (!partner) return res.status(404).json({ message: "Partner not found." });
    const notifications = [...(partner.notifications || [])].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    );
    return res.status(200).json({ data: { ...partner, notifications } });
  } catch (error) {
    next(error);
  }
};

// GET /api/partners/me/tour-progress
export const getMyTourProgress = async (req: AuthedRequest, res: Response, next: NextFunction) => {
  try {
    const partner = await Partner.findById(req.partnerId).select("tourProgress");
    if (!partner) return res.status(404).json({ message: "Partner not found." });
    return res.status(200).json({
      message: "Tour progress fetched successfully.",
      data: { progress: Object.fromEntries(partner.tourProgress?.entries?.() || []) },
    });
  } catch (error) {
    next(error);
  }
};

// PATCH /api/partners/me/tour-progress/:tourKey
export const saveMyTourProgress = async (req: AuthedRequest, res: Response, next: NextFunction) => {
  try {
    const tourKey = String(req.params.tourKey || "").trim().toLowerCase();
    const version = Number(req.body?.version);
    const status = String(req.body?.status || "").trim().toLowerCase();
    if (!TOUR_KEY_PATTERN.test(tourKey)) return res.status(400).json({ message: "Invalid tour key." });
    if (!Number.isInteger(version) || version < 1) return res.status(400).json({ message: "Tour version must be a positive integer." });
    if (!TOUR_STATUSES.has(status)) return res.status(400).json({ message: "Tour status must be completed or skipped." });

    const progress = { version, status, updatedAt: new Date() };
    const partner = await Partner.findByIdAndUpdate(
      req.partnerId,
      { $set: { [`tourProgress.${tourKey}`]: progress } },
      { new: true, runValidators: true },
    ).select("_id");
    if (!partner) return res.status(404).json({ message: "Partner not found." });
    return res.status(200).json({ message: "Tour progress saved successfully.", data: { tourKey, progress } });
  } catch (error) {
    next(error);
  }
};

// GET /api/partners/me/dashboard-analytics
// Uses only persisted partner operations. Counts are intentionally kept as
// counts because commission ledger entries can use different currencies.
// `performance` buckets the same records into weekly / monthly / yearly windows,
// per service and across the whole account, for the dashboard charts.
type AnalyticsRow = { service: string; status: string; createdAt: Date };
type CaseAnalyticsRow = AnalyticsRow & {
  _id?: unknown;
  caseRef?: string;
  updatedAt?: Date;
  partnerResponseDueAt?: Date | null;
  clientSnapshot?: { fullName?: string };
  requestDetails?: { visaType?: string; destinationCountry?: string; destinationState?: string };
};
type FollowUpAnalyticsRow = AnalyticsRow & {
  _id?: unknown;
  leadRefCode?: string;
  clientName?: string;
  waitingOn?: string;
  reason?: string;
  dueAt?: Date;
  lastResponseAt?: Date;
};
type PeriodStats = {
  commissions: number[];
  followUps: number[];
  cases: number[];
  paid: number;
  pending: number;
  open: number;
  resolved: number;
};

// Case status buckets reused by both the all-time service scorecard and the
// per-period trend so the client can compare services on identical terms.
const AWAITING_CASE_STATUSES = ["partner_selection", "awaiting_partner"];
const ACTIVE_CASE_STATUSES = [
  "accepted_awaiting_quote",
  "quote_received",
  "negotiating",
  "quote_accepted",
  "payment_pending",
  "payment_confirmed",
  "in_progress",
];
const CLOSED_CASE_STATUSES = ["partner_declined", "partner_response_expired", "quote_declined", "cancelled"];
type PeriodBucket = { key: string; label: string };

export const getDashboardAnalytics = async (req: AuthedRequest, res: Response, next: NextFunction) => {
  try {
    const partner = await Partner.findById(req.partnerId).select("services").lean();
    if (!partner) return res.status(404).json({ message: "Partner not found." });
    await reconcilePartnerVisaCommissions(partner._id);

    const [commissionDocs, followUpDocs, caseDocs] = await Promise.all([
      Commission.find({ partnerId: partner._id }).select("service status createdAt").lean(),
      FollowUp.find({ partnerId: partner._id })
        .select("service status createdAt leadRefCode clientName waitingOn reason dueAt lastResponseAt")
        .lean(),
      PartnerServiceCase.find({ selectedPartnerId: partner._id })
        .select(
          "service status createdAt updatedAt caseRef partnerResponseDueAt clientSnapshot.fullName requestDetails.visaType requestDetails.destinationCountry requestDetails.destinationState",
        )
        .lean(),
    ]);
    const commissionRows = commissionDocs as unknown as AnalyticsRow[];
    const followUpRows = followUpDocs as unknown as FollowUpAnalyticsRow[];
    const caseRows = caseDocs as unknown as CaseAnalyticsRow[];

    const now = new Date();
    const dayKey = (date: Date) => date.toISOString().slice(0, 10);
    const monthKey = (date: Date) => date.toISOString().slice(0, 7);
    const yearKey = (date: Date) => String(date.getUTCFullYear());

    const buildPeriod = (buckets: PeriodBucket[], keyOf: (date: Date) => string) => {
      const positions = new Map(buckets.map((bucket, position) => [bucket.key, position]));
      const createStats = (): PeriodStats => ({
        commissions: buckets.map(() => 0),
        followUps: buckets.map(() => 0),
        cases: buckets.map(() => 0),
        paid: 0,
        pending: 0,
        open: 0,
        resolved: 0,
      });
      const overall = createStats();
      const services: Record<string, PeriodStats> = {};

      const collect = (rows: AnalyticsRow[], kind: "commission" | "followUp" | "case") => {
        rows.forEach((row) => {
          const created = new Date(row.createdAt);
          if (Number.isNaN(created.getTime())) return;
          const position = positions.get(keyOf(created));
          if (position === undefined) return;
          const stats = (services[row.service] ??= createStats());
          if (kind === "commission") {
            overall.commissions[position] += 1;
            stats.commissions[position] += 1;
            if (row.status === "paid") {
              overall.paid += 1;
              stats.paid += 1;
            } else {
              overall.pending += 1;
              stats.pending += 1;
            }
          } else if (kind === "followUp") {
            overall.followUps[position] += 1;
            stats.followUps[position] += 1;
            if (row.status === "resolved") {
              overall.resolved += 1;
              stats.resolved += 1;
            } else {
              overall.open += 1;
              stats.open += 1;
            }
          } else {
            overall.cases[position] += 1;
            stats.cases[position] += 1;
          }
        });
      };

      collect(commissionRows, "commission");
      collect(followUpRows, "followUp");
      collect(caseRows, "case");
      return { labels: buckets.map((bucket) => bucket.label), overall, services };
    };

    const weekdayLabel = new Intl.DateTimeFormat("en-US", { weekday: "short", timeZone: "UTC" });
    const monthLabel = new Intl.DateTimeFormat("en-US", { month: "short", timeZone: "UTC" });

    const dayBuckets = Array.from({ length: 7 }, (_, offset) => {
      const date = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - (6 - offset)));
      return { key: dayKey(date), label: weekdayLabel.format(date) };
    });
    const monthBuckets = Array.from({ length: 6 }, (_, offset) => {
      const date = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (5 - offset), 1));
      return { key: monthKey(date), label: monthLabel.format(date) };
    });
    const yearBuckets = Array.from({ length: 5 }, (_, offset) => {
      const year = now.getUTCFullYear() - (4 - offset);
      return { key: String(year), label: String(year) };
    });

    const weekly = buildPeriod(dayBuckets, dayKey);
    const monthly = buildPeriod(monthBuckets, monthKey);
    const yearly = buildPeriod(yearBuckets, yearKey);

    const countFor = (rows: AnalyticsRow[], service: string, status: string) =>
      rows.filter((row) => row.service === service && row.status === status).length;
    const countCases = (service: string, statuses: string[]) =>
      caseRows.filter((row) => row.service === service && statuses.includes(row.status)).length;

    const services = partner.services.map((entry) => ({
      service: entry.service,
      markets: entry.marketsServed?.length || 0,
      offerings: entry.servicesOffered?.length || 0,
      paidCommissions: countFor(commissionRows, entry.service, "paid"),
      pendingCommissions: countFor(commissionRows, entry.service, "pending"),
      openFollowUps: countFor(followUpRows, entry.service, "open"),
      resolvedFollowUps: countFor(followUpRows, entry.service, "resolved"),
      totalCases: caseRows.filter((row) => row.service === entry.service).length,
      awaitingCases: countCases(entry.service, AWAITING_CASE_STATUSES),
      activeCases: countCases(entry.service, ACTIVE_CASE_STATUSES),
      completedCases: countFor(caseRows, entry.service, "completed"),
      closedCases: countCases(entry.service, CLOSED_CASE_STATUSES),
    }));

    // Latest leads assigned to this partner, so the dashboard's Recent Leads
    // panel shows real records instead of a permanent empty state.
    const timeOf = (value?: Date | null) => {
      if (!value) return 0;
      const date = new Date(value);
      return Number.isNaN(date.getTime()) ? 0 : date.getTime();
    };
    const recentLeads = [...caseRows]
      .sort((left, right) => timeOf(right.createdAt) - timeOf(left.createdAt))
      .slice(0, 5)
      .map((row) => {
        const destination = [row.requestDetails?.destinationCountry, row.requestDetails?.destinationState]
          .filter(Boolean)
          .join(", ");
        return {
          id: String(row._id ?? row.caseRef ?? ""),
          caseRef: row.caseRef || "",
          service: row.service,
          clientName: row.clientSnapshot?.fullName || "Client",
          status: row.status,
          detail: [row.requestDetails?.visaType, destination].filter(Boolean).join(" · "),
          createdAt: row.createdAt,
        };
      });

    // Open Requests combines leads waiting on the partner with staff-logged
    // follow-ups that are still open, ordered by the nearest due date.
    const dueTime = (value?: Date | null) => (value ? timeOf(value) || Number.MAX_SAFE_INTEGER : Number.MAX_SAFE_INTEGER);
    const openRequests = [
      ...caseRows
        .filter((row) => row.status === "awaiting_partner")
        .map((row) => ({
          id: `lead-${String(row._id ?? row.caseRef ?? "")}`,
          kind: "lead" as const,
          service: row.service,
          clientName: row.clientSnapshot?.fullName || "Client",
          reference: row.caseRef || "",
          detail:
            row.requestDetails?.visaType ||
            [row.requestDetails?.destinationCountry, row.requestDetails?.destinationState].filter(Boolean).join(", ") ||
            "Awaiting your response",
          status: row.status,
          dueAt: row.partnerResponseDueAt || null,
          createdAt: row.createdAt,
        })),
      ...followUpRows
        .filter((row) => row.status === "open")
        .map((row) => ({
          id: `follow-up-${String(row._id ?? row.leadRefCode ?? "")}`,
          kind: "followUp" as const,
          service: row.service,
          clientName: row.clientName || "Client",
          reference: row.leadRefCode || "",
          detail: row.reason || (row.waitingOn === "partner" ? "Waiting on your response" : "Waiting on the client"),
          status: row.waitingOn === "partner" ? "partner" : "client",
          dueAt: row.dueAt || null,
          createdAt: row.createdAt,
        })),
    ]
      .sort((left, right) => dueTime(left.dueAt) - dueTime(right.dueAt) || timeOf(right.createdAt) - timeOf(left.createdAt))
      .slice(0, 6);

    return res.status(200).json({
      data: {
        services,
        recentLeads,
        openRequests,
        monthlyActivity: monthBuckets.map((bucket, position) => ({
          month: bucket.key,
          commissions: monthly.overall.commissions[position],
          followUps: monthly.overall.followUps[position],
          cases: monthly.overall.cases[position],
        })),
        performance: { weekly, monthly, yearly },
      },
    });
  } catch (error) {
    next(error);
  }
};

// PATCH /api/partners/me/account — body: partner-panel personal/contact fields.
// Kept separate from /me/profile because that endpoint is the setup form's
// company-details save and requires the full service list + agreement state.
export const updateMyAccountDetails = async (req: AuthedRequest, res: Response, next: NextFunction) => {
  try {
    const { fullName, contactCode, contactNumber, currentCountry, linkedinProfile } = req.body || {};
    const partner = await Partner.findById(req.partnerId);
    if (!partner) return res.status(404).json({ message: "Partner not found." });

    if (typeof fullName === "string") {
      const trimmed = fullName.trim();
      if (!trimmed) return res.status(400).json({ message: "Full name is required." });
      partner.fullName = trimmed;
    }
    if (typeof contactCode === "string") partner.contactCode = contactCode.trim();
    if (typeof contactNumber === "string") {
      const digits = contactNumber.replace(/[\s-]/g, "");
      if (digits && !/^\d{6,15}$/.test(digits)) {
        return res.status(400).json({ message: "Enter a valid contact number with 6 to 15 digits." });
      }
      partner.contactNumber = digits;
    }
    if (typeof currentCountry === "string") partner.currentCountry = currentCountry.trim();
    if (typeof linkedinProfile === "string") partner.linkedinProfile = linkedinProfile.trim();

    await partner.save();
    const updated = await Partner.findById(partner._id).select("-password -refreshToken -previousRefreshToken -previousRefreshTokenExpires").lean();
    return res.status(200).json({ message: "Profile updated.", data: updated });
  } catch (error) {
    next(error);
  }
};

const BANK_DETAIL_FIELDS = [
  "accountHolderName", "bankName", "accountNumber", "ifscCode", "swiftCode", "branchName", "bankCountry", "currency", "upiId",
] as const;

// PATCH /api/partners/me/bank-details — body: payout bank account fields.
// Read-only from master panel's side: this never triggers a payout itself,
// it only tells master panel where to send one once a payout is approved.
export const updateMyBankDetails = async (req: AuthedRequest, res: Response, next: NextFunction) => {
  try {
    const body = req.body || {};
    if (!String(body.accountHolderName || "").trim() || !String(body.bankName || "").trim() || !String(body.accountNumber || "").trim()) {
      return res.status(400).json({ message: "Account holder name, bank name and account number are required." });
    }
    if (!String(body.ifscCode || "").trim() && !String(body.swiftCode || "").trim()) {
      return res.status(400).json({ message: "Provide an IFSC code (domestic) or a SWIFT code (international)." });
    }

    const partner = await Partner.findById(req.partnerId);
    if (!partner) return res.status(404).json({ message: "Partner not found." });

    const wasSubmitted = Boolean(partner.bankDetails?.submittedAt);
    for (const field of BANK_DETAIL_FIELDS) {
      if (typeof body[field] === "string") partner.bankDetails[field] = body[field].trim();
    }
    partner.bankDetails.updatedAt = new Date();
    if (!wasSubmitted) partner.bankDetails.submittedAt = new Date();

    await partner.save();
    const updated = await Partner.findById(partner._id).select("-password -refreshToken -previousRefreshToken -previousRefreshTokenExpires").lean();
    return res.status(200).json({ message: "Bank details saved.", data: updated });
  } catch (error) {
    next(error);
  }
};

// PATCH /api/partners/me/profile-image (multipart: kind, service?, file)
// A company logo belongs to the selected service because one partner account
// can represent different companies across its approved services.
export const uploadPartnerProfileImage = async (req: AuthedRequest, res: Response, next: NextFunction) => {
  try {
    const kind = String(req.body?.kind || "").trim();
    if (!PROFILE_IMAGE_KINDS.includes(kind as (typeof PROFILE_IMAGE_KINDS)[number])) {
      return res.status(400).json({ message: "Unknown profile image type." });
    }
    if (!req.file) return res.status(400).json({ message: "Choose an image to upload." });

    const partner = await Partner.findById(req.partnerId);
    if (!partner) return res.status(404).json({ message: "Partner not found." });

    let serviceProfile: (typeof partner.services)[number] | undefined;
    if (kind === "companyLogo") {
      const service = req.body?.service;
      if (!isPartnerService(service)) {
        return res.status(400).json({ message: "Choose a valid service for the company logo." });
      }
      serviceProfile = partner.services.find((entry) => entry.service === service);
      if (!serviceProfile) return res.status(404).json({ message: "Service profile not found." });
    }

    const safeName = toSafeFileName(req.file.originalname);
    const uploaded = await uploadFileToS3(
      `partner-profile-images/${req.partnerId}/${kind}/${Date.now()}_${safeName}`,
      req.file,
    );
    const image = {
      url: uploaded.url,
      id: uploaded.id,
      name: String(req.file.originalname || "image").slice(0, 200),
    };

    const previousImageId = kind === "profilePicture" ? partner.profilePicture?.id || "" : serviceProfile?.companyLogo?.id || "";
    if (kind === "profilePicture") {
      partner.profilePicture = image;
    } else {
      serviceProfile!.companyLogo = image;
    }

    await partner.save();
    if (previousImageId && previousImageId !== image.id) await deleteFileFromS3(previousImageId);
    return res.status(200).json({ message: "Image updated.", data: image });
  } catch (error) {
    next(error);
  }
};

// DELETE /api/partners/me/profile-image — body: { kind, service? }
export const removePartnerProfileImage = async (req: AuthedRequest, res: Response, next: NextFunction) => {
  try {
    const kind = String(req.body?.kind || "").trim();
    if (!PROFILE_IMAGE_KINDS.includes(kind as (typeof PROFILE_IMAGE_KINDS)[number])) {
      return res.status(400).json({ message: "Unknown profile image type." });
    }
    const partner = await Partner.findById(req.partnerId);
    if (!partner) return res.status(404).json({ message: "Partner not found." });

    let imageId = "";
    if (kind === "profilePicture") {
      imageId = partner.profilePicture?.id || "";
      partner.profilePicture = null;
    } else {
      const service = req.body?.service;
      if (!isPartnerService(service)) return res.status(400).json({ message: "Choose a valid service." });
      const serviceProfile = partner.services.find((entry) => entry.service === service);
      if (!serviceProfile) return res.status(404).json({ message: "Service profile not found." });
      imageId = serviceProfile.companyLogo?.id || "";
      serviceProfile.companyLogo = null;
    }

    await partner.save();
    if (imageId) await deleteFileFromS3(imageId);
    const updated = await Partner.findById(partner._id).select("-password -refreshToken -previousRefreshToken -previousRefreshTokenExpires").lean();
    return res.status(200).json({ message: "Image removed.", data: updated });
  } catch (error) {
    next(error);
  }
};

// PATCH /api/partners/me/verify-password — body: { currentPassword }
export const verifyPartnerPassword = async (req: AuthedRequest, res: Response, next: NextFunction) => {
  try {
    const currentPassword = String(req.body?.currentPassword || "");
    if (!currentPassword) return res.status(400).json({ message: "Current password is required." });

    const partner = await Partner.findById(req.partnerId);
    if (!partner) return res.status(404).json({ message: "Partner not found." });
    if (!(await partner.comparePassword(currentPassword))) {
      return res.status(400).json({ message: "Incorrect current password." });
    }
    return res.status(200).json({ message: "Password verified." });
  } catch (error) {
    next(error);
  }
};

// PATCH /api/partners/me/change-password — body: { currentPassword, newPassword, confirmPassword }
export const changePartnerPassword = async (req: AuthedRequest, res: Response, next: NextFunction) => {
  try {
    const { currentPassword, newPassword, confirmPassword } = req.body || {};
    if (!currentPassword || !newPassword || !confirmPassword) {
      return res.status(400).json({ message: "Current, new and confirm password are required." });
    }
    if (newPassword !== confirmPassword) {
      return res.status(400).json({ message: "New password and confirm password do not match." });
    }
    if (newPassword === currentPassword) {
      return res.status(400).json({ message: "Choose a new password that is different from your current password." });
    }
    const strengthMessage = validateStrongPassword(String(newPassword));
    if (strengthMessage) return res.status(400).json({ message: strengthMessage });

    const partner = await Partner.findById(req.partnerId);
    if (!partner) return res.status(404).json({ message: "Partner not found." });
    if (!(await partner.comparePassword(String(currentPassword)))) {
      return res.status(400).json({ message: "Incorrect current password." });
    }

    partner.password = String(newPassword);
    partner.failedLoginAttempts = 0;
    partner.lockUntil = null;
    const { accessToken, refreshToken } = issuePartnerTokens(partner._id as Types.ObjectId, partner.email);
    partner.refreshToken = refreshToken;
    partner.previousRefreshToken = "";
    partner.previousRefreshTokenExpires = null;
    await partner.save();

    res.cookie("partnerRefreshToken", refreshToken, refreshCookieOptions);
    return res.status(200).json({ message: "Password changed successfully.", accessToken });
  } catch (error) {
    next(error);
  }
};

// PUT /api/partners/me/profile — body: { services: [{ service, companyName, countryOfOrigin, state, city, address, website, servicesOffered, marketsServed }], linkedinProfile? }
export const updateMyProfile = async (req: AuthedRequest, res: Response, next: NextFunction) => {
  try {
    const { services, linkedinProfile, agreementAcceptance } = req.body || {};
    if (!Array.isArray(services) || !services.length) {
      return res.status(400).json({ message: "At least one service's details are required." });
    }

    const partner = await Partner.findById(req.partnerId);
    if (!partner) return res.status(404).json({ message: "Partner not found." });

    // A business-verification document is always required; the signed
    // agreement + "I agree" are only required when WONO attached a default
    // agreement to this partner's invite — same gating as HostPanel's
    // Create Business Location. Once accepted, never re-require it.
    if (!partner.agreementAcceptance?.accepted) {
      const businessDocuments = Array.isArray(agreementAcceptance?.businessDocuments)
        ? agreementAcceptance.businessDocuments
        : [];
      if (businessDocuments.length === 0) {
        return res.status(400).json({ message: "Upload at least one business document." });
      }
      if (partner.agreementDocument?.url) {
        if (!agreementAcceptance?.accepted) {
          return res.status(400).json({ message: "You need to accept the agreement to continue." });
        }
        if (!agreementAcceptance?.signedDocument?.url) {
          return res.status(400).json({ message: "Upload the filled-in agreement." });
        }
      }
    }

    const ownedServices = new Set(partner.services.map((entry) => entry.service));

    for (const entry of services) {
      if (!isPartnerService(entry.service) || !ownedServices.has(entry.service)) {
        return res.status(400).json({ message: `Invalid service: ${entry.service}` });
      }
      if (!entry.companyName || !entry.countryOfOrigin || !entry.state || !entry.city || !entry.address) {
        return res.status(400).json({ message: "Company name, country, state, city and address are required for every service." });
      }
    }

    for (const entry of services) {
      const existing = partner.services.find((s) => s.service === entry.service);
      if (!existing) continue;
      existing.companyName = String(entry.companyName).trim();
      existing.countryOfOrigin = String(entry.countryOfOrigin).trim();
      existing.state = String(entry.state).trim();
      existing.city = String(entry.city).trim();
      existing.address = String(entry.address).trim();
      existing.website = String(entry.website || "").trim();
      existing.servicesOffered = Array.isArray(entry.servicesOffered) ? entry.servicesOffered.map(String) : [];
      existing.marketsServed = Array.isArray(entry.marketsServed) ? entry.marketsServed.map(String) : [];
    }

    if (typeof linkedinProfile === "string") {
      partner.linkedinProfile = linkedinProfile.trim();
    }

    if (!partner.agreementAcceptance?.accepted && agreementAcceptance) {
      partner.agreementAcceptance = {
        accepted: Boolean(agreementAcceptance.accepted),
        acceptedAt: agreementAcceptance.accepted ? new Date() : null,
        signedDocument: agreementAcceptance.signedDocument?.url ? agreementAcceptance.signedDocument : null,
        businessDocuments: Array.isArray(agreementAcceptance.businessDocuments)
          ? agreementAcceptance.businessDocuments.filter((doc: { url?: string }) => doc?.url)
          : [],
      };
    }

    await partner.save();
    const updated = await Partner.findById(partner._id).select("-password -refreshToken -previousRefreshToken -previousRefreshTokenExpires").lean();
    return res.status(200).json({ message: "Profile updated.", data: updated });
  } catch (error) {
    next(error);
  }
};

// POST /api/partners/me/plan-request — body: { plan: "starter" | "growth", billingCycle?: "monthly" | "annual" }
export const requestPlanUpgrade = async (req: AuthedRequest, res: Response, next: NextFunction) => {
  try {
    const plan = String(req.body?.plan || "").toLowerCase();
    const billingCycle = String(req.body?.billingCycle || "monthly").toLowerCase();
    if (!["starter", "growth"].includes(plan)) {
      return res.status(400).json({ message: "Choose the Starter or Growth plan." });
    }
    if (!["monthly", "annual"].includes(billingCycle)) {
      return res.status(400).json({ message: "Choose a monthly or annual billing cycle." });
    }

    const partner = await Partner.findById(req.partnerId);
    if (!partner) return res.status(404).json({ message: "Partner not found." });

    partner.planRequest = {
      plan: plan as "starter" | "growth",
      billingCycle: billingCycle as "monthly" | "annual",
      requestedAt: new Date(),
      status: "pending",
    };
    await partner.save();

    return res.status(200).json({
      message: `Upgrade request for the ${plan} plan sent to the WONO team.`,
      data: partner.planRequest,
    });
  } catch (error) {
    next(error);
  }
};

// GET /api/partners/me/service-access-requests
export const getMyServiceAccessRequests = async (req: AuthedRequest, res: Response, next: NextFunction) => {
  try {
    const requests = await PartnerServiceAccessRequest.find({ partnerId: req.partnerId })
      .sort({ requestedAt: -1 })
      .lean();
    return res.status(200).json({ data: requests });
  } catch (error) {
    next(error);
  }
};

const REQUIRED_SERVICE_DETAIL_FIELDS = ["companyName", "countryOfOrigin", "state", "city", "address"] as const;

const normalizeServiceDetails = (details: unknown) => {
  const source = (details && typeof details === "object" ? details : {}) as Record<string, unknown>;
  return {
    companyName: String(source.companyName || "").trim(),
    countryOfOrigin: String(source.countryOfOrigin || "").trim(),
    state: String(source.state || "").trim(),
    city: String(source.city || "").trim(),
    address: String(source.address || "").trim(),
    website: String(source.website || "").trim(),
    servicesOffered: Array.isArray(source.servicesOffered) ? source.servicesOffered.map(String) : [],
    marketsServed: Array.isArray(source.marketsServed) ? source.marketsServed.map(String) : [],
  };
};

const missingRequiredDetailField = (details: ReturnType<typeof normalizeServiceDetails>) =>
  REQUIRED_SERVICE_DETAIL_FIELDS.find((field) => !details[field]);

const buildRequestData = (partnerId: Types.ObjectId, partnerName: string, partnerEmail: string, service: PartnerService, details: ReturnType<typeof normalizeServiceDetails>) => ({
  partnerId,
  partnerName,
  partnerEmail,
  service,
  ...details,
  status: "pending" as const,
  requestedAt: new Date(),
});

// POST /api/partners/me/service-access-requests
// body: { service, details: { companyName, countryOfOrigin, state, city, address, website, servicesOffered, marketsServed } }
export const requestServiceAccess = async (req: AuthedRequest, res: Response, next: NextFunction) => {
  try {
    const service = req.body?.service;
    if (!isPartnerService(service)) {
      return res.status(400).json({ message: "Choose a valid Value Added Service." });
    }

    const partner = await Partner.findById(req.partnerId);
    if (!partner) return res.status(404).json({ message: "Partner not found." });

    const alreadyActive = partner.services.some((entry) => entry.service === service);
    if (alreadyActive) {
      return res.status(400).json({ message: "That service is already active on your account." });
    }

    const pending = await PartnerServiceAccessRequest.findOne({ partnerId: req.partnerId, service, status: "pending" }).lean();
    if (pending) {
      return res.status(409).json({ message: "A request for this service is already pending review." });
    }

    const details = normalizeServiceDetails(req.body?.details);
    const missing = missingRequiredDetailField(details);
    if (missing) {
      return res.status(400).json({ message: "Complete all required partner details before sending the request." });
    }

    const request = await PartnerServiceAccessRequest.create(
      buildRequestData(partner._id, partner.fullName, partner.email, service, details),
    );

    return res.status(201).json({
      message: `Request for ${service} access sent to the WONO team.`,
      data: request,
    });
  } catch (error) {
    next(error);
  }
};

// POST /api/partners/me/service-access-requests/bulk
// body: { requests: [{ service, details }, ...] }
// Validates every requested service before creating anything, so the partner
// doesn't end up with half of a multi-service submission.
export const requestServiceAccessBulk = async (req: AuthedRequest, res: Response, next: NextFunction) => {
  try {
    const items = Array.isArray(req.body?.requests) ? req.body.requests : [];
    if (items.length === 0) {
      return res.status(400).json({ message: "Choose at least one Value Added Service." });
    }
    if (items.length > PARTNER_SERVICES.length) {
      return res.status(400).json({ message: "You cannot request more services than are available." });
    }

    const partner = await Partner.findById(req.partnerId);
    if (!partner) return res.status(404).json({ message: "Partner not found." });

    const requestedServices = items.map((item: { service?: unknown }) => item?.service).filter(isPartnerService);
    const pendingDocs = requestedServices.length
      ? await PartnerServiceAccessRequest.find({
          partnerId: req.partnerId,
          status: "pending",
          service: { $in: requestedServices },
        })
          .select("service")
          .lean()
      : [];

    const activeServices = new Set(partner.services.map((entry) => entry.service));
    const pendingServices = new Set(pendingDocs.map((doc) => doc.service));
    const seenServices = new Set<string>();
    const validRequests: Array<{ service: PartnerService; details: ReturnType<typeof normalizeServiceDetails> }> = [];

    for (const item of items) {
      const service = item?.service;
      if (!isPartnerService(service)) {
        return res.status(400).json({ message: "Choose only valid Value Added Services." });
      }
      if (seenServices.has(service)) {
        return res.status(400).json({ message: `${service} was selected more than once.` });
      }
      seenServices.add(service);

      if (activeServices.has(service)) {
        return res.status(400).json({ message: `${service} is already active on your account.` });
      }
      if (pendingServices.has(service)) {
        return res.status(409).json({ message: `A request for ${service} is already pending review.` });
      }

      const details = normalizeServiceDetails(item?.details);
      const missing = missingRequiredDetailField(details);
      if (missing) {
        return res.status(400).json({ message: `Complete ${missing} before requesting ${service}.` });
      }

      validRequests.push({ service, details });
    }

    const requests = await PartnerServiceAccessRequest.insertMany(
      validRequests.map(({ service, details }) =>
        buildRequestData(partner._id, partner.fullName, partner.email, service, details),
      ),
    );

    return res.status(201).json({
      message: `Requests for ${requests.length} service${requests.length === 1 ? "" : "s"} sent to the WONO team.`,
      data: requests,
    });
  } catch (error) {
    next(error);
  }
};

// GET /api/partners/me/agreement
export const getSetupAgreement = async (req: AuthedRequest, res: Response, next: NextFunction) => {
  try {
    const partner = await Partner.findById(req.partnerId).select("agreementDocument").lean();
    if (!partner) return res.status(404).json({ message: "Partner not found." });
    return res.status(200).json({ agreement: partner.agreementDocument || null });
  } catch (error) {
    next(error);
  }
};

// POST /api/partners/me/setup-documents (multipart: kind, file)
export const uploadSetupDocument = async (req: AuthedRequest, res: Response, next: NextFunction) => {
  try {
    const kind = String(req.body?.kind || "").trim();
    if (!SETUP_DOCUMENT_KINDS.includes(kind)) {
      return res.status(400).json({ message: "Unknown document type." });
    }
    if (!req.file) return res.status(400).json({ message: "Choose a file to upload." });

    if (kind === "businessDocument") {
      const partner = await Partner.findById(req.partnerId).select("agreementAcceptance").lean();
      const existingCount = partner?.agreementAcceptance?.businessDocuments?.length || 0;
      if (existingCount >= MAX_BUSINESS_DOCUMENTS) {
        return res.status(400).json({ message: `You can add up to ${MAX_BUSINESS_DOCUMENTS} business documents.` });
      }
    }

    const safeName = toSafeFileName(req.file.originalname);
    const uploaded = await uploadFileToS3(
      `partner-setup-documents/${req.partnerId}/${kind}/${Date.now()}_${safeName}`,
      req.file,
    );
    return res.status(201).json({
      document: { url: uploaded.url, id: uploaded.id, name: String(req.file.originalname || "").slice(0, 200) || "document" },
    });
  } catch (error) {
    next(error);
  }
};

// PATCH /api/partners/me/notifications/:id/read
export const markNotificationRead = async (req: AuthedRequest, res: Response, next: NextFunction) => {
  try {
    const partner = await Partner.findById(req.partnerId);
    if (!partner) return res.status(404).json({ message: "Partner not found." });

    const notification = partner.notifications.find((item) => String(item._id) === req.params.id);
    if (!notification) return res.status(404).json({ message: "Notification not found." });

    notification.readAt = new Date();
    await partner.save();
    return res.status(200).json({ message: "Notification marked as read.", data: notification });
  } catch (error) {
    next(error);
  }
};

// PATCH /api/partners/me/notifications/read-all
export const markAllNotificationsRead = async (req: AuthedRequest, res: Response, next: NextFunction) => {
  try {
    const partner = await Partner.findById(req.partnerId);
    if (!partner) return res.status(404).json({ message: "Partner not found." });

    const now = new Date();
    partner.notifications.forEach((notification) => {
      if (!notification.readAt) notification.readAt = now;
    });
    await partner.save();
    return res.status(200).json({ message: "All notifications marked as read." });
  } catch (error) {
    next(error);
  }
};

// GET /api/partners/me/notifications/stream
// Server-Sent Events stream. Pushes a lightweight event when a new notification
// is created for this partner so the client can alert in real time without
// polling (and without extra per-request load).
export const streamNotifications = async (req: AuthedRequest, res: Response) => {
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no"); // disable buffering on nginx/proxies
  res.flushHeaders?.();

  const partnerId = String(req.partnerId || "");
  const send = (event: string, data: unknown) => {
    res.write(`event: ${event}\n`);
    res.write(`data: ${JSON.stringify(data)}\n\n`);
  };

  // Initial hello so the client knows the stream is live.
  send("connected", { ok: true });

  const heartbeat = setInterval(() => {
    res.write(": ping\n\n");
  }, 25000);

  const unsubscribe = notificationBus.onNotification(({ partnerId: targetId, notification }) => {
    if (String(targetId) !== partnerId) return;
    send("notification", { notification });
  });

  req.on("close", () => {
    clearInterval(heartbeat);
    unsubscribe();
    res.end();
  });
};
