import mongoose, { Schema } from "mongoose";

export interface IPartnerPlanPayment extends mongoose.Document {
  partnerId: mongoose.Types.ObjectId;
  plan: "starter" | "growth";
  billingCycle: "monthly" | "annual";
  amount: number;
  currency: string;
  status: "pending" | "paid" | "failed" | "cancelled";
  stripeCheckoutSessionId: string;
  stripeCustomerId: string;
  stripeSubscriptionId: string;
  paidAt: Date | null;
}

const partnerPlanPaymentSchema = new Schema<IPartnerPlanPayment>(
  {
    partnerId: { type: Schema.Types.ObjectId, ref: "Partner", required: true, index: true },
    plan: { type: String, enum: ["starter", "growth"], required: true },
    billingCycle: { type: String, enum: ["monthly", "annual"], required: true },
    amount: { type: Number, min: 0, required: true },
    currency: { type: String, uppercase: true, trim: true, required: true },
    status: { type: String, enum: ["pending", "paid", "failed", "cancelled"], default: "pending" },
    stripeCheckoutSessionId: { type: String, trim: true, required: true, unique: true },
    stripeCustomerId: { type: String, trim: true, default: "" },
    stripeSubscriptionId: { type: String, trim: true, default: "" },
    paidAt: { type: Date, default: null },
  },
  { timestamps: true },
);

const PartnerPlanPayment =
  (mongoose.models.PartnerPlanPayment as mongoose.Model<IPartnerPlanPayment>) ||
  mongoose.model<IPartnerPlanPayment>("PartnerPlanPayment", partnerPlanPaymentSchema);

export default PartnerPlanPayment;
