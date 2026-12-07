import type { Request, Response, NextFunction } from "express";
import Partner from "../models/Partner.js";
import { notificationBus } from "../lib/notificationBus.js";
import PartnerServiceAccessRequest from "../models/PartnerServiceAccessRequest.js";
import { PARTNER_SERVICE_LABELS } from "../constants/partnerServices.js";

// GET /api/admin/service-access-requests?status=pending|approved|rejected
export const listServiceAccessRequests = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const statusValue = String(req.query.status || "").toLowerCase();
    const status = statusValue === "pending" || statusValue === "approved" || statusValue === "rejected" ? statusValue : null;
    const requests = status
      ? await PartnerServiceAccessRequest.find({ status }).sort({ requestedAt: -1 }).lean()
      : await PartnerServiceAccessRequest.find().sort({ requestedAt: -1 }).lean();
    return res.status(200).json({ data: requests });
  } catch (error) {
    next(error);
  }
};

// PATCH /api/admin/service-access-requests/:id
// body: { status: "approved" | "rejected", rejectionReason?, reviewedBy? }
export const reviewServiceAccessRequest = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const status = String(req.body?.status || "").toLowerCase();
    if (!["approved", "rejected"].includes(status)) {
      return res.status(400).json({ message: "Choose approve or reject." });
    }

    const request = await PartnerServiceAccessRequest.findById(req.params.id);
    if (!request) return res.status(404).json({ message: "Request not found." });
    if (request.status !== "pending") {
      return res.status(409).json({ message: "This request has already been reviewed." });
    }

    const partner = await Partner.findById(request.partnerId);
    if (!partner) return res.status(404).json({ message: "Partner not found." });

    const rejectionReason = status === "rejected" ? String(req.body?.rejectionReason || "").trim() : "";
    const serviceLabel = PARTNER_SERVICE_LABELS[request.service];

    if (status === "approved") {
      // Adding the service to the partner's active services is the activation
      // step — the dashboard derives available modules from this array.
      if (!partner.services.some((entry) => entry.service === request.service)) {
        partner.services.push({
          service: request.service,
          companyName: request.companyName,
          countryOfOrigin: request.countryOfOrigin,
          state: request.state,
          city: request.city,
          address: request.address,
          website: request.website,
          servicesOffered: request.servicesOffered,
          marketsServed: request.marketsServed,
          addedAt: new Date(),
        });
      }
      // Do not flip account-level isActive here: a master deactivation must
      // not be silently undone by approving a pending service request.
    }

    // The partner sees this in the bell on their next dashboard load.
    partner.notifications.unshift({
      title: status === "approved" ? "Service access approved" : "Service access update",
      description:
        status === "approved"
          ? `${serviceLabel} is now active on your account. You can use it from your dashboard.`
          : `${serviceLabel} was not approved.${rejectionReason ? ` Reason: ${rejectionReason}` : ""}`,
      category: status === "approved" ? "task" : "system",
      isActionRequired: false,
      readAt: null,
      targetUrl: "/dashboard",
      createdAt: new Date(),
    });
    partner.notifications = partner.notifications.slice(0, 50);
    await partner.save();
    notificationBus.emitNotification(String(partner._id));

    request.status = status as "approved" | "rejected";
    request.reviewedAt = new Date();
    request.reviewedBy = String(req.body?.reviewedBy || "").trim();
    request.rejectionReason = rejectionReason;
    await request.save();

    return res.status(200).json({
      message: status === "approved" ? "Service access approved and activated." : "Service access request rejected.",
      data: request,
    });
  } catch (error) {
    next(error);
  }
};
