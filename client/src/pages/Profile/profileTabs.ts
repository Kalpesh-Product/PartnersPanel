import { Building2, KeyRound, Landmark, UserRound, type LucideIcon } from "lucide-react";

export interface ProfileTab {
  id: string;
  label: string;
  route: string;
  icon: LucideIcon;
}

// HostPanel's profile has plan/role-gated modules. The partner panel only
// needs these three for now, all unlocked and all backed by partner fields.
export const PROFILE_TABS: ProfileTab[] = [
  {
    id: "company-details",
    label: "Company Details",
    route: "/profile/company-details",
    icon: Building2,
  },
  {
    id: "my-profile",
    label: "My Profile",
    route: "/profile/my-profile",
    icon: UserRound,
  },
  {
    id: "change-password",
    label: "Change Password",
    route: "/profile/change-password",
    icon: KeyRound,
  },
  {
    id: "bank-details",
    label: "Bank Details",
    route: "/profile/bank-details",
    icon: Landmark,
  },
];

export const getActiveProfileTab = (pathname: string): ProfileTab | undefined =>
  PROFILE_TABS.find((tab) => pathname === tab.route || pathname.startsWith(`${tab.route}/`));
