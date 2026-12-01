import { createContext, useContext, type Dispatch, type SetStateAction } from "react";
import type { PartnerPlanKey } from "../lib/partnerPlans";
import type { PartnerService } from "../lib/partnerServices";
import type { NotificationItem } from "../components/NotificationPanel";

export type ShellService = {
  service: PartnerService;
  companyName?: string;
  countryOfOrigin?: string;
  state?: string;
  city?: string;
  address?: string;
  servicesOffered?: string[];
  companyLogo?: { url?: string } | null;
};

export type ShellProfile = {
  fullName: string;
  email?: string;
  currentCountry?: string;
  plan?: PartnerPlanKey;
  leadsClosed?: number;
  planRequest?: { plan: string; billingCycle: string; status: string } | null;
  notifications?: NotificationItem[];
  profilePicture?: { url?: string } | null;
  services: ShellService[];
};

export type ShellContextValue = {
  profile: ShellProfile;
  services: PartnerService[];
  setProfile: Dispatch<SetStateAction<ShellProfile | null>>;
  refreshProfile: () => Promise<void>;
};

export const ShellContext = createContext<ShellContextValue | null>(null);

export const useAppShell = () => {
  const context = useContext(ShellContext);
  if (!context) throw new Error("useAppShell must be used inside AppLayout");
  return context;
};
