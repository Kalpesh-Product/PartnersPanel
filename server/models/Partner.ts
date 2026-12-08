import mongoose, { Schema } from "mongoose";
import bcrypt from "bcryptjs";
import { PARTNER_SERVICES, type PartnerService } from "../constants/partnerServices.js";

// The confirmed-stable fields from the Figma "[Vertical] Partner Details" block
// (company/location/offerings) — one of these per approved service on the
// account, not per invite, since a partner account can gain more services later.
export interface IPartnerServiceDetails {
  service: PartnerService;
  companyName: string;
  countryOfOrigin: string;
  state: string;
  city: string;
  address: string;
  website: string;
  servicesOffered: string[];
  marketsServed: string[];
  companyLogo?: ISetupDocument | null;
  addedAt: Date;
}

// Latest upgrade request sent from the dashboard's Upgrade Plan modal — the
// master panel approves it and flips `plan`, same request-to-master flow as
// HostPanel's plan upgrades.
export interface IPlanRequest {
  plan: "starter" | "growth";
  billingCycle: "monthly" | "annual";
  requestedAt: Date;
  status: "pending" | "approved" | "rejected";
}

export interface ISetupDocument {
  url: string;
  id: string;
  name: string;
}

// Small in-account notification feed. Keeping it on the partner document lets
// the existing /partners/me response drive the notification bell without a
// second collection or a separate polling request.
export interface IPartnerNotification {
  _id?: mongoose.Types.ObjectId;
  title: string;
  description: string;
  category: string;
  isActionRequired: boolean;
  readAt: Date | null;
  targetUrl: string;
  createdAt: Date;
}

export interface IPartnerTourProgress {
  version: number;
  status: "completed" | "skipped";
  updatedAt: Date;
}

// Submitted once from the partner's own profile; master panel reads this to
// know where to send a confirmed payout — it does not trigger a payout itself.
export interface IPartnerBankDetails {
  accountHolderName: string;
  bankName: string;
  accountNumber: string;
  ifscCode: string;
  swiftCode: string;
  branchName: string;
  bankCountry: string;
  currency: string;
  upiId: string;
  submittedAt: Date | null;
  updatedAt: Date | null;
}

export interface IPartner extends mongoose.Document {
  fullName: string;
  email: string;
  password: string;
  contactCode: string;
  contactNumber: string;
  linkedinProfile: string;
  currentCountry: string;
  profilePicture: ISetupDocument | null;
  services: IPartnerServiceDetails[];
  isActive: boolean;
  plan: "free" | "starter" | "growth";
  billingCycle: "monthly" | "annual";
  planRequest: IPlanRequest | null;
  stripeCustomerId: string;
  stripeSubscriptionId: string;
  rating: number | null;
  ratingCount: number;
  responseTimeMinutes: number | null;
  leadsClosed: number;
  // Copied from the invite at registration — the agreement WONO staff attached
  // before sending it, same default-PDF pattern as HostPanel's invites.
  agreementDocument: ISetupDocument | null;
  agreementAcceptance: {
    accepted: boolean;
    acceptedAt: Date | null;
    signedDocument: ISetupDocument | null;
    businessDocuments: ISetupDocument[];
  };
  bankDetails: IPartnerBankDetails;
  refreshToken: string;
  previousRefreshToken: string;
  previousRefreshTokenExpires: Date | null;
  failedLoginAttempts: number;
  lockUntil: Date | null;
  notifications: IPartnerNotification[];
  tourProgress: Map<string, IPartnerTourProgress>;
  comparePassword(candidate: string): Promise<boolean>;
}

const setupDocumentSchema = new Schema<ISetupDocument>(
  {
    url: { type: String, trim: true, default: "" },
    id: { type: String, trim: true, default: "" },
    name: { type: String, trim: true, default: "" },
  },
  { _id: false },
);

const partnerServiceDetailsSchema = new Schema<IPartnerServiceDetails>(
  {
    service: { type: String, enum: PARTNER_SERVICES, required: true },
    companyName: { type: String, trim: true, default: "" },
    countryOfOrigin: { type: String, trim: true, default: "" },
    state: { type: String, trim: true, default: "" },
    city: { type: String, trim: true, default: "" },
    address: { type: String, trim: true, default: "" },
    website: { type: String, trim: true, default: "" },
    servicesOffered: { type: [String], default: [] },
    marketsServed: { type: [String], default: [] },
    companyLogo: { type: setupDocumentSchema, default: null },
    addedAt: { type: Date, default: () => new Date() },
  },
  { _id: false },
);

const planRequestSchema = new Schema<IPlanRequest>(
  {
    plan: { type: String, enum: ["starter", "growth"], required: true },
    billingCycle: { type: String, enum: ["monthly", "annual"], default: "monthly" },
    requestedAt: { type: Date, default: () => new Date() },
    status: { type: String, enum: ["pending", "approved", "rejected"], default: "pending" },
  },
  { _id: false },
);

const partnerBankDetailsSchema = new Schema<IPartnerBankDetails>(
  {
    accountHolderName: { type: String, trim: true, default: "" },
    bankName: { type: String, trim: true, default: "" },
    accountNumber: { type: String, trim: true, default: "" },
    ifscCode: { type: String, trim: true, default: "" },
    swiftCode: { type: String, trim: true, default: "" },
    branchName: { type: String, trim: true, default: "" },
    bankCountry: { type: String, trim: true, default: "" },
    currency: { type: String, trim: true, default: "" },
    upiId: { type: String, trim: true, default: "" },
    submittedAt: { type: Date, default: null },
    updatedAt: { type: Date, default: null },
  },
  { _id: false },
);

const partnerNotificationSchema = new Schema<IPartnerNotification>(
  {
    title: { type: String, required: true },
    description: { type: String, default: "" },
    category: { type: String, default: "system" },
    isActionRequired: { type: Boolean, default: false },
    readAt: { type: Date, default: null },
    targetUrl: { type: String, default: "/dashboard" },
    createdAt: { type: Date, default: () => new Date() },
  },
  { timestamps: false },
);

const partnerTourProgressSchema = new Schema<IPartnerTourProgress>(
  {
    version: { type: Number, required: true, min: 1 },
    status: { type: String, enum: ["completed", "skipped"], required: true },
    updatedAt: { type: Date, default: () => new Date() },
  },
  { _id: false },
);

const partnerSchema = new Schema<IPartner>(
  {
    fullName: { type: String, required: true, trim: true },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      match: [/^\S+@\S+\.\S+$/, "Please use a valid email address"],
    },
    password: { type: String, required: true, minlength: 8 },
    contactCode: { type: String, trim: true, default: "" },
    contactNumber: { type: String, trim: true, default: "" },
    linkedinProfile: { type: String, trim: true, default: "" },
    currentCountry: { type: String, trim: true, default: "" },
    profilePicture: { type: setupDocumentSchema, default: null },
    services: { type: [partnerServiceDetailsSchema], default: [] },
    isActive: { type: Boolean, default: true },
    plan: { type: String, enum: ["free", "starter", "growth"], default: "free" },
    billingCycle: { type: String, enum: ["monthly", "annual"], default: "monthly" },
    planRequest: { type: planRequestSchema, default: null },
    stripeCustomerId: { type: String, trim: true, default: "" },
    stripeSubscriptionId: { type: String, trim: true, default: "" },
    rating: { type: Number, min: 0, max: 5, default: null },
    ratingCount: { type: Number, min: 0, default: 0 },
    responseTimeMinutes: { type: Number, min: 0, default: null },
    bankDetails: { type: partnerBankDetailsSchema, default: () => ({}) },
    leadsClosed: { type: Number, default: 0 },
    agreementDocument: { type: setupDocumentSchema, default: null },
    agreementAcceptance: {
      accepted: { type: Boolean, default: false },
      acceptedAt: { type: Date, default: null },
      signedDocument: { type: setupDocumentSchema, default: null },
      businessDocuments: { type: [setupDocumentSchema], default: [] },
    },
    refreshToken: { type: String, default: "" },
    // Lets the immediately-previous refresh token still work for a few
    // seconds after rotation, so two requests that both 401 at once (two
    // tabs, or a burst of parallel calls) don't log the partner out just
    // because one of them lost the rotation race.
    previousRefreshToken: { type: String, default: "" },
    previousRefreshTokenExpires: { type: Date, default: null },
    failedLoginAttempts: { type: Number, default: 0 },
    lockUntil: { type: Date, default: null },
    notifications: { type: [partnerNotificationSchema], default: [] },
    // One server-side record per guide keeps automatic walkthroughs completed
    // across devices and browser storage, matching HostPanel's tour progress.
    tourProgress: { type: Map, of: partnerTourProgressSchema, default: {} },
  },
  { timestamps: true },
);

// Keep the in-account feed bounded so the partner document — and the
// /partners/me payload — does not grow without limit. Some controllers push
// (newest last) and some unshift (newest first), so sort by createdAt first and
// keep only the newest MAX_NOTIFICATIONS entries.
const MAX_NOTIFICATIONS = 50;

// Mongoose 9's save-hook signature is promise-based, not callback-style.
partnerSchema.pre("save", async function (this: IPartner) {
  if (this.isModified("notifications") && this.notifications.length > MAX_NOTIFICATIONS) {
    this.notifications = [...this.notifications]
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .slice(0, MAX_NOTIFICATIONS);
  }
  if (!this.isModified("password")) return;
  this.password = await bcrypt.hash(this.password, 10);
});

partnerSchema.methods.comparePassword = function (candidate: string) {
  return bcrypt.compare(candidate, this.password);
};

const Partner =
  (mongoose.models.Partner as mongoose.Model<IPartner>) || mongoose.model<IPartner>("Partner", partnerSchema);
export default Partner;
