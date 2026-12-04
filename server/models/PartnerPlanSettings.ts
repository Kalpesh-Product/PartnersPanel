import mongoose, { Schema } from "mongoose";

export type PaidPartnerPlan = "starter" | "growth";

export interface IPartnerPlanTier {
  monthlyPrice: number;
  annualPrice: number;
  leadAllowance: number;
  isActive: boolean;
}

export interface IPartnerPlanSettings extends mongoose.Document {
  singletonKey: "default";
  currency: string;
  responseExpiryHours: number;
  quoteResponseExpiryHours: number;
  visaServiceCommissionPercent: number;
  plans: {
    free: IPartnerPlanTier;
    starter: IPartnerPlanTier;
    growth: IPartnerPlanTier;
  };
}

const tierSchema = new Schema<IPartnerPlanTier>(
  {
    monthlyPrice: { type: Number, min: 0, default: 0 },
    annualPrice: { type: Number, min: 0, default: 0 },
    leadAllowance: { type: Number, min: 0, default: 0 },
    isActive: { type: Boolean, default: true },
  },
  { _id: false },
);

const partnerPlanSettingsSchema = new Schema<IPartnerPlanSettings>(
  {
    singletonKey: { type: String, enum: ["default"], default: "default", unique: true },
    currency: { type: String, trim: true, uppercase: true, minlength: 3, maxlength: 3, default: "USD" },
    responseExpiryHours: { type: Number, min: 1, max: 168, default: 24 },
    // How long a partner has to submit (or resubmit, after a client's
    // revision request) a Visa Support quote once they've accepted the lead.
    quoteResponseExpiryHours: { type: Number, min: 1, max: 168, default: 24 },
    // WONO's cut of a client's Visa Support quote payment, snapshotted onto
    // each quote version at submission time so later changes here don't
    // retroactively change what a partner was already quoted for a payout.
    visaServiceCommissionPercent: { type: Number, min: 0, max: 100, default: 10 },
    plans: {
      free: {
        type: tierSchema,
        default: { monthlyPrice: 0, annualPrice: 0, leadAllowance: 5, isActive: true },
      },
      starter: {
        type: tierSchema,
        default: { monthlyPrice: 50, annualPrice: 504, leadAllowance: 10, isActive: true },
      },
      growth: {
        type: tierSchema,
        default: { monthlyPrice: 0, annualPrice: 0, leadAllowance: 25, isActive: true },
      },
    },
  },
  { timestamps: true },
);

const PartnerPlanSettings =
  (mongoose.models.PartnerPlanSettings as mongoose.Model<IPartnerPlanSettings>) ||
  mongoose.model<IPartnerPlanSettings>("PartnerPlanSettings", partnerPlanSettingsSchema);

export default PartnerPlanSettings;

export const getOrCreatePartnerPlanSettings = async () => {
  const existing = await PartnerPlanSettings.findOne({ singletonKey: "default" });
  if (existing) return existing;
  return PartnerPlanSettings.create({ singletonKey: "default" });
};
