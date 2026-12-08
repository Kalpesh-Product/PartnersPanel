import type { Request, Response, NextFunction } from "express";
import Partner from "../models/Partner.js";
import { emitNotificationForPartner } from "../lib/notificationBus.js";
import PartnerPlanPayment from "../models/PartnerPlanPayment.js";
import { getOrCreatePartnerPlanSettings } from "../models/PartnerPlanSettings.js";
import { leadsUsedThisMonth, partnerLeadAllowance } from "./partnerCaseController.js";

interface AuthedRequest extends Request {
  partnerId?: string;
}

const masterPanelBaseUrl = () =>
  String(process.env.MASTER_PANEL_BASE_URL || "http://localhost:5007").replace(/\/+$/, "");

const masterPanelServiceKey = () => String(process.env.PARTNERS_PANEL_SERVICE_API_KEY || "");

const clientBaseUrl = () =>
  String(process.env.PARTNERS_PANEL_CLIENT_URL || process.env.CORS_ORIGIN || "http://localhost:5173")
    .split(",")[0]
    .trim()
    .replace(/\/$/, "");

// Shared with the read-time backfill below so a record whose period dates
// never arrived from Master Panel's webhook call still gets the same
// one-month/one-year window the normal confirm path would have computed.
const computePlanPeriodEnd = (start: Date, billingCycle: "monthly" | "annual") =>
  new Date(
    start.getFullYear() + (billingCycle === "annual" ? 1 : 0),
    start.getMonth() + (billingCycle === "monthly" ? 1 : 0),
    start.getDate(),
    start.getHours(),
    start.getMinutes(),
    start.getSeconds(),
    start.getMilliseconds(),
  );

const safeSettings = (settings: Awaited<ReturnType<typeof getOrCreatePartnerPlanSettings>>) => ({
  currency: settings.currency,
  responseExpiryHours: settings.responseExpiryHours,
  quoteResponseExpiryHours: settings.quoteResponseExpiryHours,
  visaServiceCommissionPercent: settings.visaServiceCommissionPercent,
  plans: settings.plans,
});

export const getPartnerPlanSettings = async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const settings = await getOrCreatePartnerPlanSettings();
    return res.status(200).json({ data: safeSettings(settings) });
  } catch (error) {
    next(error);
  }
};

export const updatePartnerPlanSettingsAdmin = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const settings = await getOrCreatePartnerPlanSettings();
    const currency = String(req.body?.currency || settings.currency).trim().toUpperCase();
    const responseExpiryHours = Number(req.body?.responseExpiryHours);
    const quoteResponseExpiryHours = Number(req.body?.quoteResponseExpiryHours ?? settings.quoteResponseExpiryHours);
    const visaServiceCommissionPercent = Number(req.body?.visaServiceCommissionPercent ?? settings.visaServiceCommissionPercent);
    if (!/^[A-Z]{3}$/.test(currency)) return res.status(400).json({ message: "Use a valid three-letter currency." });
    if (!Number.isFinite(responseExpiryHours) || responseExpiryHours < 1 || responseExpiryHours > 168) {
      return res.status(400).json({ message: "Partner response expiry must be between 1 and 168 hours." });
    }
    if (!Number.isFinite(quoteResponseExpiryHours) || quoteResponseExpiryHours < 1 || quoteResponseExpiryHours > 168) {
      return res.status(400).json({ message: "Quote submission expiry must be between 1 and 168 hours." });
    }
    if (!Number.isFinite(visaServiceCommissionPercent) || visaServiceCommissionPercent < 0 || visaServiceCommissionPercent > 100) {
      return res.status(400).json({ message: "Commission percentage must be between 0 and 100." });
    }

    settings.currency = currency;
    settings.responseExpiryHours = responseExpiryHours;
    settings.quoteResponseExpiryHours = quoteResponseExpiryHours;
    settings.visaServiceCommissionPercent = visaServiceCommissionPercent;
    for (const plan of ["free", "starter", "growth"] as const) {
      const source = req.body?.plans?.[plan];
      if (!source) continue;
      const monthlyPrice = Number(source.monthlyPrice);
      const annualPrice = Number(source.annualPrice);
      const leadAllowance = Number(source.leadAllowance);
      if (![monthlyPrice, annualPrice, leadAllowance].every(Number.isFinite) || monthlyPrice < 0 || annualPrice < 0 || leadAllowance < 0) {
        return res.status(400).json({ message: "Enter valid non-negative values for the " + plan + " plan." });
      }
      settings.plans[plan].monthlyPrice = plan === "free" ? 0 : monthlyPrice;
      settings.plans[plan].annualPrice = plan === "free" ? 0 : annualPrice;
      settings.plans[plan].leadAllowance = leadAllowance;
      settings.plans[plan].isActive = plan === "free" ? true : source.isActive !== false;
    }
    await settings.save();
    return res.status(200).json({ message: "Partner plan pricing and response expiry updated.", data: safeSettings(settings) });
  } catch (error) {
    next(error);
  }
};

export const getMyPlanBilling = async (req: AuthedRequest, res: Response, next: NextFunction) => {
  try {
    const [partner, settings] = await Promise.all([
      Partner.findById(req.partnerId),
      getOrCreatePartnerPlanSettings(),
    ]);
    if (!partner) return res.status(404).json({ message: "Partner not found." });
    const leadAllowance = await partnerLeadAllowance(partner.plan);
    const leadsUsed = await leadsUsedThisMonth(partner._id);
    return res.status(200).json({
      data: {
        plan: partner.plan,
        billingCycle: partner.billingCycle,
        planRequest: partner.planRequest,
        currency: settings.currency,
        leadAllowance,
        leadsUsed,
      },
    });
  } catch (error) {
    next(error);
  }
};

export const listMyPlanPayments = async (req: AuthedRequest, res: Response, next: NextFunction) => {
  try {
    const data = await PartnerPlanPayment.find({ partnerId: req.partnerId }).sort({ createdAt: -1 }).lean();

    // Backfill: a paid record with no period dates means whatever marked it
    // paid didn't go through confirmPartnerPlanPaymentAdmin above (e.g. a
    // record from before this field existed, or a caller that bypassed it).
    // Compute the same one-month/one-year window from its paid date so the
    // plan-billing page always has something to show, and persist it so this
    // only has to run once per record.
    await Promise.all(
      data
        .filter((payment) => payment.status === "paid" && (!payment.periodStart || !payment.periodEnd))
        .map(async (payment) => {
          const start = payment.paidAt ? new Date(payment.paidAt) : new Date(payment.createdAt);
          const end = computePlanPeriodEnd(start, payment.billingCycle);
          payment.periodStart = start;
          payment.periodEnd = end;
          await PartnerPlanPayment.updateOne({ _id: payment._id }, { $set: { periodStart: start, periodEnd: end } });
        }),
    );

    return res.status(200).json({ data });
  } catch (error) {
    next(error);
  }
};

export const createPartnerPlanCheckout = async (req: AuthedRequest, res: Response, next: NextFunction) => {
  try {
    const plan = String(req.body?.plan || "").toLowerCase() as "starter" | "growth";
    const billingCycle = String(req.body?.billingCycle || "monthly").toLowerCase() as "monthly" | "annual";
    if (!["starter", "growth"].includes(plan)) return res.status(400).json({ message: "Choose the Starter or Growth plan." });
    if (!["monthly", "annual"].includes(billingCycle)) return res.status(400).json({ message: "Choose monthly or annual billing." });

    const [partner, settings] = await Promise.all([
      Partner.findById(req.partnerId),
      getOrCreatePartnerPlanSettings(),
    ]);
    if (!partner) return res.status(404).json({ message: "Partner not found." });
    const order = { free: 0, starter: 1, growth: 2 };
    if (order[plan] <= order[partner.plan]) return res.status(409).json({ message: "Choose a plan above your current plan." });

    const tier = settings.plans[plan];
    if (!tier.isActive) return res.status(409).json({ message: "This plan is not currently available." });
    const amount = billingCycle === "annual" ? tier.annualPrice : tier.monthlyPrice;
    if (amount <= 0) {
      partner.planRequest = { plan, billingCycle, requestedAt: new Date(), status: "pending" };
      await partner.save();
      return res.status(202).json({
        message: "Your " + plan + " plan request was sent to the WONO team for personalised pricing.",
        requiresReview: true,
        data: partner.planRequest,
      });
    }

    const baseUrl = clientBaseUrl();
    const serviceKey = masterPanelServiceKey();
    if (!serviceKey) {
      return res.status(503).json({ message: "Partner billing is not configured." });
    }

    const masterResponse = await fetch(masterPanelBaseUrl() + "/api/internal/partner-billing/checkout", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-partnerspanel-service-key": serviceKey,
      },
      body: JSON.stringify({
        partnerId: String(partner._id),
        email: partner.email,
        name: partner.fullName,
        plan,
        billingCycle,
        amount,
        currency: settings.currency,
        stripeCustomerId: partner.stripeCustomerId || "",
        previousSubscriptionId: partner.stripeSubscriptionId || "",
        successUrl: baseUrl + "/dashboard?upgrade=success&session_id={CHECKOUT_SESSION_ID}",
        cancelUrl: baseUrl + "/dashboard?upgrade=cancelled",
      }),
    });
    const masterPayload = await masterResponse.json().catch(() => ({})) as {
      message?: string;
      checkoutUrl?: string;
      checkoutSessionId?: string;
      stripeCustomerId?: string;
    };
    if (!masterResponse.ok) {
      return res.status(masterResponse.status).json({
        message: masterPayload.message || "Master Panel could not create Stripe checkout.",
      });
    }
    if (!masterPayload.checkoutUrl || !masterPayload.checkoutSessionId) {
      return res.status(502).json({ message: "Master Panel returned an incomplete checkout response." });
    }

    if (masterPayload.stripeCustomerId && partner.stripeCustomerId !== masterPayload.stripeCustomerId) {
      partner.stripeCustomerId = masterPayload.stripeCustomerId;
      await partner.save();
    }

    await PartnerPlanPayment.create({
      partnerId: partner._id,
      plan,
      billingCycle,
      amount,
      currency: settings.currency,
      status: "pending",
      stripeCheckoutSessionId: masterPayload.checkoutSessionId,
      stripeCustomerId: masterPayload.stripeCustomerId || partner.stripeCustomerId || "",
    });
    return res.status(200).json({
      message: "Stripe checkout created.",
      checkoutUrl: masterPayload.checkoutUrl,
    });
  } catch (error) {
    next(error);
  }
};

// Master Panel calls this after its Stripe webhook confirms the checkout.
// Idempotency is anchored on stripeCheckoutSessionId, so Stripe retries do
// not create duplicate notifications or payment records.
export const confirmPartnerPlanPaymentAdmin = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const {
      partnerId,
      plan,
      billingCycle,
      stripeCheckoutSessionId,
      stripeCustomerId,
      stripeSubscriptionId,
      amount,
      currency,
      periodStart,
      periodEnd,
      stripeInvoiceId,
      hostedInvoiceUrl,
      invoicePdfUrl,
    } = req.body || {};
    if (!partnerId || !stripeCheckoutSessionId || !["starter", "growth"].includes(plan)) {
      return res.status(400).json({ message: "Valid partner plan payment details are required." });
    }
    if (!["monthly", "annual"].includes(billingCycle)) {
      return res.status(400).json({ message: "Valid billing cycle is required." });
    }

    const existingPayment = await PartnerPlanPayment.findOne({ stripeCheckoutSessionId });
    const partner = await Partner.findById(partnerId);
    if (!partner) return res.status(404).json({ message: "Partner not found." });

    const wasAlreadyApplied = existingPayment?.status === "paid";
    const paidAt = existingPayment?.paidAt || new Date();
    const resolvedPeriodStart = periodStart ? new Date(periodStart) : paidAt;
    const resolvedPeriodEnd = periodEnd ? new Date(periodEnd) : computePlanPeriodEnd(resolvedPeriodStart, billingCycle);
    partner.plan = plan;
    partner.billingCycle = billingCycle;
    partner.stripeCustomerId = String(stripeCustomerId || partner.stripeCustomerId || "");
    partner.stripeSubscriptionId = String(stripeSubscriptionId || "");
    partner.planRequest = { plan, billingCycle, requestedAt: new Date(), status: "approved" };
    if (!wasAlreadyApplied) {
      partner.notifications.push({
        title: "Partner plan upgraded",
        description: "Your " + (plan === "growth" ? "Customise" : "Starter") + " plan is now active.",
        category: "plan",
        isActionRequired: false,
        readAt: null,
        targetUrl: "/dashboard",
        createdAt: new Date(),
      });
    }
    await partner.save();
    if (!wasAlreadyApplied) emitNotificationForPartner(partner);

    await PartnerPlanPayment.findOneAndUpdate(
      { stripeCheckoutSessionId },
      {
        $set: {
          status: "paid",
          paidAt,
          stripeCustomerId: String(stripeCustomerId || ""),
          stripeSubscriptionId: String(stripeSubscriptionId || ""),
          stripeInvoiceId: String(stripeInvoiceId || ""),
          hostedInvoiceUrl: String(hostedInvoiceUrl || ""),
          invoicePdfUrl: String(invoicePdfUrl || ""),
          periodStart: resolvedPeriodStart,
          periodEnd: resolvedPeriodEnd,
        },
        $setOnInsert: {
          partnerId: partner._id,
          plan,
          billingCycle,
          amount: Number(amount || 0),
          currency: String(currency || "USD"),
          stripeCheckoutSessionId,
        },
      },
      { returnDocument: "after", upsert: true },
    );
    return res.status(200).json({ message: "Partner plan activated." });
  } catch (error) {
    next(error);
  }
};

export const endPartnerPlanSubscriptionAdmin = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const partnerId = String(req.body?.partnerId || "");
    const stripeSubscriptionId = String(req.body?.stripeSubscriptionId || "");
    const partner = await Partner.findOne({
      _id: partnerId,
      stripeSubscriptionId,
    });
    if (!partner) return res.status(200).json({ message: "Subscription was already cleared." });

    partner.plan = "free";
    partner.billingCycle = "monthly";
    partner.stripeSubscriptionId = "";
    partner.notifications.push({
      title: "Partner subscription ended",
      description: "Your paid partner plan has ended and your account is now on the Free plan.",
      category: "plan",
      isActionRequired: false,
      readAt: null,
      targetUrl: "/dashboard",
      createdAt: new Date(),
    });
    await partner.save();
    emitNotificationForPartner(partner);
    return res.status(200).json({ message: "Partner subscription cleared." });
  } catch (error) {
    next(error);
  }
};

export const getPartnerPlanPaymentsAdmin = async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const data = await PartnerPlanPayment.find().populate("partnerId", "fullName email plan").sort({ createdAt: -1 }).lean();
    return res.status(200).json({ data });
  } catch (error) {
    next(error);
  }
};
