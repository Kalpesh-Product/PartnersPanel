import mongoose, { Schema } from "mongoose";
import { PARTNER_SERVICES, type PartnerService } from "../constants/partnerServices.js";

// A partner's request to activate another Value Added Service. The master
// panel reviews these; approving one copies the submitted business details into
// the partner's active services array, which is what activates the service.
export interface IPartnerServiceAccessRequest extends mongoose.Document {
  partnerId: mongoose.Types.ObjectId;
  partnerName: string;
  partnerEmail: string;
  service: PartnerService;
  companyName: string;
  countryOfOrigin: string;
  state: string;
  city: string;
  address: string;
  website: string;
  servicesOffered: string[];
  marketsServed: string[];
  status: "pending" | "approved" | "rejected";
  requestedAt: Date;
  reviewedAt: Date | null;
  reviewedBy: string;
  rejectionReason: string;
}

const serviceAccessRequestSchema = new Schema<IPartnerServiceAccessRequest>(
  {
    partnerId: { type: Schema.Types.ObjectId, ref: "Partner", required: true },
    partnerName: { type: String, trim: true, default: "" },
    partnerEmail: { type: String, trim: true, lowercase: true, default: "" },
    service: { type: String, enum: PARTNER_SERVICES, required: true },
    companyName: { type: String, trim: true, default: "" },
    countryOfOrigin: { type: String, trim: true, default: "" },
    state: { type: String, trim: true, default: "" },
    city: { type: String, trim: true, default: "" },
    address: { type: String, trim: true, default: "" },
    website: { type: String, trim: true, default: "" },
    servicesOffered: { type: [String], default: [] },
    marketsServed: { type: [String], default: [] },
    status: { type: String, enum: ["pending", "approved", "rejected"], default: "pending" },
    requestedAt: { type: Date, default: () => new Date() },
    reviewedAt: { type: Date, default: null },
    reviewedBy: { type: String, trim: true, default: "" },
    rejectionReason: { type: String, trim: true, default: "" },
  },
  { timestamps: true },
);

// One active request per partner/service — a second request can be sent only
// after the previous one has been reviewed.
serviceAccessRequestSchema.index(
  { partnerId: 1, service: 1 },
  { unique: true, partialFilterExpression: { status: "pending" } },
);

const PartnerServiceAccessRequest =
  (mongoose.models.PartnerServiceAccessRequest as mongoose.Model<IPartnerServiceAccessRequest>) ||
  mongoose.model<IPartnerServiceAccessRequest>("PartnerServiceAccessRequest", serviceAccessRequestSchema);

export default PartnerServiceAccessRequest;
