import type mongoose from "mongoose";
import Commission from "../models/Commission.js";
import PartnerServiceCase, { type IPartnerServiceCase } from "../models/PartnerServiceCase.js";

const acceptedQuoteFor = (record: IPartnerServiceCase) =>
  record.quoteVersions.find((quote) => String((quote as any)._id) === String(record.acceptedQuoteVersionId)) ||
  record.quoteVersions.find((quote) => quote.status === "accepted") ||
  record.quoteVersions.at(-1);

export const syncCommissionForCase = async (record: IPartnerServiceCase) => {
  if (!record.selectedPartnerId) return null;
  const quote = acceptedQuoteFor(record);
  if (!quote) return null;

  const amount = Number(quote.partnerPayoutAmount || 0);
  if (!Number.isFinite(amount) || amount < 0) return null;

  return Commission.findOneAndUpdate(
    {
      $or: [
        { sourceKey: `case:${record.caseRef}` },
        { partnerId: record.selectedPartnerId, service: record.service, leadRefCode: record.caseRef },
      ],
    },
    {
      $setOnInsert: {
        sourceKey: `case:${record.caseRef}`,
        partnerId: record.selectedPartnerId,
        service: record.service,
        leadRefCode: record.caseRef,
        amount,
        currency: quote.currency,
        status: "pending",
        dueDate: null,
        paidAt: null,
        note: `Created automatically from the paid quote. WONO platform fee: ${quote.platformFeePercent || 0}%.`,
      },
    },
    { new: true, upsert: true, setDefaultsOnInsert: true },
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
