import type mongoose from "mongoose";
import Commission from "../models/Commission.js";
import PartnerServiceCase, { type IPartnerServiceCase } from "../models/PartnerServiceCase.js";

const acceptedQuoteFor = (record: IPartnerServiceCase) =>
  record.quoteVersions.find((quote) => String((quote as any)._id) === String(record.acceptedQuoteVersionId)) ||
  record.quoteVersions.find((quote) => quote.status === "accepted") ||
  record.quoteVersions.at(-1);

const paymentEventFor = (record: IPartnerServiceCase) =>
  [...record.timeline].reverse().find((event) => event.event === "payment_confirmed");

const payoutPeriodFor = (value: Date) => {
  const year = value.getUTCFullYear();
  const month = value.getUTCMonth();
  return {
    payoutMonth: `${year}-${String(month + 1).padStart(2, "0")}`,
    dueDate: new Date(Date.UTC(year, month + 1, 0, 23, 59, 59, 999)),
  };
};

export const syncCommissionForCase = async (record: IPartnerServiceCase) => {
  if (!record.selectedPartnerId) return null;
  const quote = acceptedQuoteFor(record);
  if (!quote) return null;

  const paymentEvent = paymentEventFor(record);
  const paymentMetadata = (paymentEvent?.metadata || {}) as Record<string, unknown>;
  const paymentReceivedAt = paymentEvent?.createdAt ? new Date(paymentEvent.createdAt) : new Date();
  const receivedAmount = Number(paymentMetadata.amount || quote.clientTotalAmount || quote.totalAmount || 0);
  const platformFeeAmount = Number(quote.platformFeeAmount || Math.max(0, receivedAmount - Number(quote.partnerPayoutAmount || quote.totalAmount || 0)));
  const partnerPayoutAmount = Number(quote.partnerPayoutAmount || quote.totalAmount || 0);
  const amount = partnerPayoutAmount;
  if (!Number.isFinite(amount) || amount < 0) return null;
  const { payoutMonth, dueDate } = payoutPeriodFor(paymentReceivedAt);

  return Commission.findOneAndUpdate(
    {
      $or: [
        { sourceKey: `case:${record.caseRef}` },
        { partnerId: record.selectedPartnerId, service: record.service, leadRefCode: record.caseRef },
      ],
    },
    {
      $set: {
        clientName: record.clientSnapshot.fullName,
        partnerCompanyName: record.partnerSnapshot?.companyName || "",
        amount,
        receivedAmount,
        platformFeeAmount,
        partnerPayoutAmount,
        currency: quote.currency,
        payoutMonth,
        paymentReceivedAt,
        stripeInvoiceId: String(paymentMetadata.stripeInvoiceId || ""),
        invoiceUrl: String(paymentMetadata.invoiceUrl || ""),
        invoicePdfUrl: String(paymentMetadata.invoicePdfUrl || ""),
        dueDate,
      },
      $setOnInsert: {
        sourceKey: `case:${record.caseRef}`,
        partnerId: record.selectedPartnerId,
        service: record.service,
        leadRefCode: record.caseRef,
        status: "pending",
        paidAt: null,
        note: `Created automatically from the paid quote. WONO platform fee: ${quote.platformFeePercent || 0}%.`,
      },
    },
    { returnDocument: "after", upsert: true, setDefaultsOnInsert: true },
  );
};

export const reconcilePartnerVisaCommissions = async (partnerId: mongoose.Types.ObjectId | string) => {
  const paidCases = await PartnerServiceCase.find({
    selectedPartnerId: partnerId,
    service: "visaPartner",
    status: { $in: ["payment_confirmed", "in_progress", "completed"] },
  });
  await Promise.all(paidCases.map((record) => syncCommissionForCase(record)));
};

export const reconcileAllVisaCommissions = async () => {
  const paidCases = await PartnerServiceCase.find({
    service: "visaPartner",
    status: { $in: ["payment_confirmed", "in_progress", "completed"] },
    selectedPartnerId: { $ne: null },
  });
  await Promise.all(paidCases.map((record) => syncCommissionForCase(record)));
};
