import mongoose, { Schema } from "mongoose";

export const PARTNER_TICKET_STATUSES = ["Open", "Accepted", "In Progress", "Resolved", "Closed", "Rejected"] as const;
export type PartnerTicketStatus = (typeof PARTNER_TICKET_STATUSES)[number];

const attachmentSchema = new Schema(
  {
    id: { type: String, required: true, trim: true },
    url: { type: String, required: true, trim: true },
    name: { type: String, required: true, trim: true },
    mimeType: { type: String, default: "", trim: true },
  },
  { _id: false },
);

const partnerSupportTicketSchema = new Schema(
  {
    ticketId: { type: String, required: true, unique: true, index: true },
    partner: { type: Schema.Types.ObjectId, ref: "Partner", required: true, index: true },
    parentTicket: { type: Schema.Types.ObjectId, ref: "PartnerSupportTicket", default: null },
    partnerName: { type: String, required: true, trim: true },
    partnerEmail: { type: String, required: true, lowercase: true, trim: true },
    companyName: { type: String, default: "", trim: true },
    service: { type: String, default: "", trim: true },
    title: { type: String, required: true, trim: true, maxlength: 120 },
    description: { type: String, required: true, trim: true, maxlength: 2000 },
    pageUrl: { type: String, default: "", trim: true, maxlength: 500 },
    status: { type: String, enum: PARTNER_TICKET_STATUSES, default: "Open", index: true },
    attachments: { type: [attachmentSchema], default: [] },
    resolutionMessage: { type: String, default: "", trim: true, maxlength: 2000 },
    resolvedByName: { type: String, default: "", trim: true },
    resolvedByEmail: { type: String, default: "", trim: true },
    resolvedAt: { type: Date, default: null },
    closedByPartnerAt: { type: Date, default: null },
  },
  { timestamps: true },
);

const PartnerSupportTicket =
  mongoose.models.PartnerSupportTicket ||
  mongoose.model("PartnerSupportTicket", partnerSupportTicketSchema);

export default PartnerSupportTicket;
