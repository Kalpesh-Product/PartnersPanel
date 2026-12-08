export type PartnerTourStep = {
  selector?: string;
  title: string;
  description: string;
  side?: "top" | "bottom" | "left" | "right";
  align?: "start" | "center" | "end";
};

export type PartnerPageTour = {
  id: string;
  version: number;
  title: string;
  description: string;
  introSelector?: string;
  steps: PartnerTourStep[];
  matches: (pathname: string) => boolean;
};

const exact = (path: string) => (pathname: string) => pathname === path || pathname === `${path}/`;
const PARTNER_PAGE_TOURS: PartnerPageTour[] = [
  {
    id: "partner-dashboard",
    version: 2,
    title: "Welcome to your Partners Panel",
    description: "Review the modules enabled for your partner account, their live operational numbers, direct shortcuts, and the work that needs attention from one overview.",
    introSelector: '[data-tour="dashboard-greeting"]',
    matches: exact("/dashboard"),
    steps: [
      { selector: '[data-tour="sidebar-navigation"]', title: "Your partner navigation", description: "Use the sidebar to open Dashboard, Customer Support, Reviews, Profile, Plan & Billing, and every module available under your approved Value Added Services.", side: "right" },
      { selector: '[data-tour="breadcrumb"]', title: "Your current location", description: "The breadcrumb shows which Partners Panel module and page you currently have open." },
      { selector: '[data-notification-trigger]', title: "Partner notifications", description: "Open notifications to review new leads, client actions, application updates, payments, and anything else requiring your attention.", side: "bottom", align: "end" },
      { selector: '[data-tour="dashboard-plan"]', title: "Plan and lead allowance", description: "Review your active plan, monthly leads used, renewal period, and the option to upgrade when you need more capacity." },
      { selector: '[data-tour="dashboard-service-access"]', title: "Service and plan access", description: "When more services or lead capacity are available, these notices let you request access or open the upgrade flow." },
      { selector: '[data-tour="dashboard-getting-started"]', title: "Finish the essentials", description: "Track the account setup actions that unlock a useful partner workspace: company details, offered services, a first lead response, and commission activity." },
      { selector: '[data-tour="dashboard-overview"]', title: "Partner Pulse", description: "Live totals summarize active partnerships, leads, open requests, applications, and commission across the services you provide." },
      { selector: '[data-tour="dashboard-quick-links"]', title: "Quick Actions", description: "Open every enabled module directly. Leads holds new opportunities, Requests or Applications holds paid delivery work, Commission Wallet tracks earnings, and Analytics shows performance." },
      { selector: '[data-tour="dashboard-analytics"]', title: "Service performance", description: "Select a service to compare its lead activity, operational progress, outcomes, and commission over time." },
      { selector: '[data-tour="dashboard-recent-leads"]', title: "Recent lead activity", description: "The newest client opportunities appear here. Open a lead to review the request and respond before its deadline.", side: "top" },
      { selector: '[data-tour="dashboard-requests"]', title: "Open request activity", description: "See active work and follow-ups waiting on you or the client, then open the related service module to continue.", side: "top" },
    ],
  },
];

export const getPartnerPageTour = (pathname: string) => PARTNER_PAGE_TOURS.find((tour) => tour.matches(pathname)) || null;
