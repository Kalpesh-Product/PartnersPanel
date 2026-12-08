import type { NotificationItem } from "../../components/NotificationPanel";
import type { PartnerPlanKey } from "../../lib/partnerPlans";
import type { PartnerService } from "../../lib/partnerServices";
import type { ServiceFormState } from "../../lib/serviceDetailsForm";

export interface SetupDocument {
  url: string;
  id: string;
  name: string;
}

export interface ServiceProfileEntry extends Partial<ServiceFormState> {
  service: PartnerService;
  companyLogo?: SetupDocument | null;
  addedAt?: string;
}

export interface AgreementAcceptance {
  accepted: boolean;
  acceptedAt?: string | null;
  signedDocument?: SetupDocument | null;
  businessDocuments?: SetupDocument[];
}

// The partner-facing shape of GET /api/partners/me. HostPanel's profile uses
// host-user fields; these are the equivalent account + company fields that
// actually exist on a PartnersPanel record.
export interface PartnerBankDetails {
  accountHolderName?: string;
  bankName?: string;
  accountNumber?: string;
  ifscCode?: string;
  swiftCode?: string;
  branchName?: string;
  bankCountry?: string;
  currency?: string;
  upiId?: string;
  submittedAt?: string | null;
  updatedAt?: string | null;
}

export interface PartnerProfile {
  fullName: string;
  email: string;
  contactCode?: string;
  contactNumber?: string;
  currentCountry?: string;
  linkedinProfile?: string;
  profilePicture?: SetupDocument | null;
  plan?: PartnerPlanKey;
  services: ServiceProfileEntry[];
  agreementAcceptance?: AgreementAcceptance | null;
  notifications?: NotificationItem[];
  bankDetails?: PartnerBankDetails;
}
