import { PARTNER_SERVICES, SERVICE_LABELS, type PartnerService } from "./partnerServices";
import { serviceDashboardCopy } from "./partnerDashboard";

export type BreadcrumbItem = {
  label: string;
  to?: string;
};

// Single source of truth for the trail, shared by the app shell and the
// lazy-route skeleton. Customer Support is an independent module, so its own
// name is the root of its trail rather than "Dashboard".
export const trailFor = (pathname: string, hash = ""): BreadcrumbItem[] => {
  if (pathname.startsWith("/services/")) {
    const service = pathname.split("/")[2] as PartnerService | undefined;
    if (service && PARTNER_SERVICES.includes(service)) {
      const copy = serviceDashboardCopy[service];
      if (service === "visaPartner" && pathname.startsWith("/services/visaPartner/applications")) {
        const caseRef = pathname.split("/")[4];
        return caseRef
          ? [
              { label: SERVICE_LABELS[service], to: `/services/${service}` },
              { label: copy.request, to: "/services/visaPartner/applications" },
              { label: caseRef },
            ]
          : [
              { label: SERVICE_LABELS[service], to: `/services/${service}` },
              { label: copy.request },
            ];
      }
      if (service === "visaPartner" && pathname.startsWith("/services/visaPartner/commission-wallet")) {
        return [
          { label: SERVICE_LABELS[service], to: `/services/${service}` },
          { label: `${copy.short} Commission Wallet` },
        ];
      }
      if (service === "visaPartner" && pathname.startsWith("/services/visaPartner/analytics")) {
        return [
          { label: SERVICE_LABELS[service], to: `/services/${service}` },
          { label: copy.analytics },
        ];
      }
      if (pathname.startsWith(`/services/${service}/leads`)) {
        const caseRef = pathname.split("/")[4];
        return caseRef
          ? [
              { label: SERVICE_LABELS[service], to: `/services/${service}` },
              { label: copy.lead, to: `/services/${service}/leads` },
              { label: caseRef },
            ]
          : [
              { label: SERVICE_LABELS[service], to: `/services/${service}` },
              { label: copy.lead },
            ];
      }
      const moduleLabels: Record<string, string> = {
        leads: copy.lead,
        requests: copy.request,
        wallet: `${copy.short} Commission Wallet`,
        analytics: copy.analytics,
      };
      const moduleLabel = moduleLabels[hash.replace(/^#/, "")];
      if (moduleLabel) {
        return [
          { label: SERVICE_LABELS[service], to: `/services/${service}` },
          { label: moduleLabel },
        ];
      }
      return [{ label: SERVICE_LABELS[service] }];
    }
  }
  if (pathname.startsWith("/customer-support/resolved")) {
    return [
      { label: "Customer Support", to: "/customer-support" },
      { label: "Resolved Issues" },
    ];
  }
  if (pathname.startsWith("/customer-support/raised")) {
    return [
      { label: "Customer Support", to: "/customer-support" },
      { label: "Issues Raised" },
    ];
  }
  if (pathname.startsWith("/customer-support")) return [{ label: "Customer Support" }];
  if (pathname.startsWith("/reviews-ratings/all")) return [{ label: "Reviews & Ratings", to: "/reviews-ratings" }, { label: "All Reviews" }];
  if (pathname.startsWith("/reviews-ratings")) return [{ label: "Reviews & Ratings" }];
  if (pathname.startsWith("/profile/company-details")) {
    return [{ label: "Profile", to: "/profile/my-profile" }, { label: "Company Details" }];
  }
  if (pathname.startsWith("/profile/my-profile")) {
    return [{ label: "Profile", to: "/profile/my-profile" }, { label: "My Profile" }];
  }
  if (pathname.startsWith("/profile/change-password")) {
    return [{ label: "Profile", to: "/profile/my-profile" }, { label: "Change Password" }];
  }
  if (pathname.startsWith("/profile")) return [{ label: "Profile" }];
  if (pathname.startsWith("/plan-billing")) return [{ label: "Plan & Billing" }];
  if (pathname.startsWith("/create-account")) return [{ label: "Create Account" }];
  return [{ label: "Dashboard" }];
};

