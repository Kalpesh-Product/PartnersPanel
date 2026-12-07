import FollowUp from "../models/FollowUp.js";
import PartnerServiceCase, { type IPartnerServiceCase } from "../models/PartnerServiceCase.js";

const CLOSED_STATUSES = ["completed", "cancelled"];
const FOLLOW_UP_DELAY_MS = 24 * 60 * 60 * 1000;

const reasonFor = (record: IPartnerServiceCase) => {
  if (record.waitingOn === "partner") {
    if (record.status === "awaiting_partner") return "Partner response is pending for this lead.";
    if (["accepted_awaiting_quote", "negotiating"].includes(record.status)) return "Partner quote or revised quote is pending.";
    if (["payment_confirmed", "in_progress"].includes(record.status)) return "Partner application progress update is pending.";
    return "Partner action is pending on this case.";
  }
  if (record.status === "quote_received") return "Client quote decision is pending.";
  if (["quote_accepted", "payment_pending"].includes(record.status)) return "Client payment is pending.";
  return "Client response is pending on this case.";
};

const dueAtFor = (record: IPartnerServiceCase) => {
  if (record.waitingOn === "partner") {
    if (record.quoteDueAt) return record.quoteDueAt;
    if (record.partnerResponseDueAt) return record.partnerResponseDueAt;
  }
  const lastEvent = record.timeline.at(-1)?.createdAt || (record as any).updatedAt || new Date();
  return new Date(new Date(lastEvent).getTime() + FOLLOW_UP_DELAY_MS);
};

export const syncFollowUpForCase = async (record: IPartnerServiceCase) => {
  const sourcePrefix = `case:${record.caseRef}:`;
  const canTrack = Boolean(record.selectedPartnerId) && ["client", "partner"].includes(record.waitingOn) && !CLOSED_STATUSES.includes(record.status);

  if (!canTrack) {
    await FollowUp.updateMany({ sourceKey: { $regex: `^${sourcePrefix}` }, status: "open" }, { status: "resolved" });
    return null;
  }

  const sourceKey = `${sourcePrefix}${record.waitingOn}`;
  await FollowUp.updateMany({ sourceKey: { $regex: `^${sourcePrefix}`, $ne: sourceKey }, status: "open" }, { status: "resolved" });

  return FollowUp.findOneAndUpdate(
    { sourceKey },
    {
      $set: {
        partnerId: record.selectedPartnerId,
        service: record.service,
        leadRefCode: record.caseRef,
        clientName: record.clientSnapshot.fullName,
        clientEmail: record.clientSnapshot.email,
        waitingOn: record.waitingOn,
        reason: reasonFor(record),
        dueAt: dueAtFor(record),
        status: "open",
      },
      $setOnInsert: { sourceKey, lastResponseAt: new Date() },
    },
    { returnDocument: "after", upsert: true, setDefaultsOnInsert: true },
  );
};

export const reconcileCaseFollowUps = async () => {
  const records = await PartnerServiceCase.find({ selectedPartnerId: { $ne: null } });
  await Promise.all(records.map((record) => syncFollowUpForCase(record)));
};
