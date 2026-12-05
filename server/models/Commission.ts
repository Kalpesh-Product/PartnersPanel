import mongoose, { Schema } from "mongoose";
import { PARTNER_SERVICES, type PartnerService } from "../constants/partnerServices.js";

// Admin-logged commission ledger entry — a tracked amount owed/paid to a
// partner for a closed lead, not a real payment integration.
export interface ICommission extends mongoose.Document {
  sourceKey?: string;
  partnerId: mongoose.Types.ObjectId;
  service: PartnerService;
  leadRefCode: string;
  clientName: string;
  partnerCompanyName: string;
  amount: number;
  receivedAmount: number;
  platformFeeAmount: number;
  partnerPayoutAmount: number;
  currency: string;
  payoutMonth: string;
  paymentReceivedAt: Date | null;
  stripeInvoiceId: string;
  invoiceUrl: string;
  invoicePdfUrl: string;
  status: "pending" | "paid";
  dueDate: Date | null;
  paidAt: Date | null;
  note: string;
}

const commissionSchema = new Schema<ICommission>(
  {
    sourceKey: { type: String, trim: true, unique: true, sparse: true },
    partnerId: { type: Schema.Types.ObjectId, ref: "Partner", required: true },
    service: { type: String, enum: PARTNER_SERVICES, required: true },
    leadRefCode: { type: String, trim: true, default: "" },
    clientName: { type: String, trim: true, default: "" },
    partnerCompanyName: { type: String, trim: true, default: "" },
    amount: { type: Number, required: true, min: 0 },
    receivedAmount: { type: Number, min: 0, default: 0 },
    platformFeeAmount: { type: Number, min: 0, default: 0 },
    partnerPayoutAmount: { type: Number, min: 0, default: 0 },
    currency: { type: String, trim: true, default: "USD" },
    payoutMonth: { type: String, trim: true, default: "" },
    paymentReceivedAt: { type: Date, default: null },
    stripeInvoiceId: { type: String, trim: true, default: "" },
    invoiceUrl: { type: String, trim: true, default: "" },
    invoicePdfUrl: { type: String, trim: true, default: "" },
    status: { type: String, enum: ["pending", "paid"], default: "pending" },
    dueDate: { type: Date, default: null },
    paidAt: { type: Date, default: null },
    note: { type: String, trim: true, default: "" },
  },
  { timestamps: true },
);

const Commission =
  (mongoose.models.Commission as mongoose.Model<ICommission>) ||
  mongoose.model<ICommission>("Commission", commissionSchema);
export default Commission;
