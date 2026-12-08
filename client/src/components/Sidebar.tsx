import { useId, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { useLocation, useNavigate } from "react-router-dom";
import {
  BarChart3,
  ChevronDown,
  ChevronUp,
  ClipboardList,
  CreditCard,
  Headphones,
  LayoutDashboard,
  LogOut,
  Search,
  Star,
  TicketCheck,
  User,
  UsersRound,
  Wallet,
  X,
  type LucideIcon,
} from "lucide-react";
import { useSidebar } from "../context/sidebarContext";
import { SERVICE_LABELS, type PartnerService } from "../lib/partnerServices";
import { serviceDashboardCopy } from "../lib/partnerDashboard";

// HostPanel sidebar styling, verbatim where it matters: #efefef rail, white
// pill plan badge, module search, Poppins navigation rows in text-black/80,
// 1px black/10 separators, and a collapsible w-16 rail with portal tooltips.
// The rail owns its scroll; Profile / Sign Out stay in a fixed footer block.

interface SidebarProps {
  services: PartnerService[];
  activeItem?: string;
  onProfile: () => void;
  onSignOut: () => void;
  onCloseDrawer?: () => void;
}

interface NavItemProps {
  label: string;
  icon?: LucideIcon;
  depth?: number;
  active?: boolean;
  red?: boolean;
  hasChildren?: boolean;
  isOpen?: boolean;
  collapsed?: boolean;
  onClick?: () => void;
  onToggleChildren?: () => void;
}

const NavItem = ({
  label,
  icon: Icon,
  depth = 0,
  active = false,
  red = false,
  hasChildren = false,
  isOpen = false,
  collapsed = false,
  onClick,
  onToggleChildren,
}: NavItemProps) => {
  const tooltipId = useId();
  const [tooltipPosition, setTooltipPosition] = useState<{ left: number; top: number } | null>(null);

  const showTooltip = (element: HTMLElement) => {
    if (!collapsed) return;
    const bounds = element.getBoundingClientRect();
    setTooltipPosition({ left: bounds.right + 12, top: bounds.top + bounds.height / 2 });
  };

  const iconClass = `shrink-0 ${red ? "text-red-500" : active ? "text-accent" : "text-black/80"}`;

  if (!collapsed && hasChildren && onToggleChildren) {
    return (
      <div
        className={`group flex w-full items-center rounded-md text-left transition-all hover:bg-white ${
          active ? "bg-white text-black shadow-sm" : "text-black/80"
        }`}
      >
        <button
          type="button"
          className="flex min-w-0 flex-1 items-center gap-2 py-2.5 pr-1 text-left"
          style={{ paddingLeft: `${depth * 1.25 + 0.75}rem` }}
          onClick={onClick}
        >
          {Icon ? <Icon size={18} className={iconClass} /> : null}
          <span className={`truncate font-['Poppins'] text-xs font-medium ${active ? "font-semibold" : ""}`}>
            {label}
          </span>
        </button>
        <button
          type="button"
          onClick={onToggleChildren}
          aria-label={isOpen ? `Collapse ${label} modules` : `Expand ${label} modules`}
          aria-expanded={Boolean(isOpen)}
          className="mr-2 flex h-7 w-7 shrink-0 items-center justify-center rounded text-black/55 transition hover:bg-black/5 hover:text-black"
        >
          {isOpen ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
        </button>
      </div>
    );
  }

  return (
    <>
      <button
        type="button"
        aria-label={collapsed ? label : undefined}
        aria-describedby={tooltipPosition ? tooltipId : undefined}
        className={`group relative flex w-full items-center rounded-md text-left transition-all hover:bg-white ${
          collapsed ? "h-10 justify-center gap-0 p-0" : "gap-2 py-2.5 pr-3"
        } ${active ? "bg-white text-black shadow-sm" : "text-black/80"} ${
          red ? "text-red-500 hover:text-red-600" : ""
        }`}
        style={collapsed ? undefined : ({ paddingLeft: `${depth * 1.25 + 0.75}rem` } as CSSProperties)}
        onClick={onClick}
        onMouseEnter={(event) => showTooltip(event.currentTarget)}
        onMouseLeave={() => setTooltipPosition(null)}
        onFocus={(event) => showTooltip(event.currentTarget)}
        onBlur={() => setTooltipPosition(null)}
      >
        {Icon ? <Icon size={18} className={iconClass} /> : null}
        {!collapsed && (
          <span className={`truncate font-['Poppins'] text-xs font-medium ${active ? "font-semibold" : ""}`}>
            {label}
          </span>
        )}
        {!collapsed && hasChildren ? (
          isOpen ? (
            <ChevronUp size={16} className="ml-auto shrink-0 text-black/50" />
          ) : (
            <ChevronDown size={16} className="ml-auto shrink-0 text-black/50" />
          )
        ) : null}
      </button>

      {collapsed && tooltipPosition
        ? createPortal(
            <div
              id={tooltipId}
              role="tooltip"
              className="pointer-events-none fixed z-[100] -translate-y-1/2 whitespace-nowrap rounded-md bg-black px-3 py-2 font-['Poppins'] text-xs font-semibold text-white shadow-lg"
              style={{ left: tooltipPosition.left, top: tooltipPosition.top }}
            >
              <span
                aria-hidden="true"
                className="absolute -left-[6px] top-1/2 -translate-y-1/2 border-y-[6px] border-r-[6px] border-y-transparent border-r-black"
              />
              {label}
            </div>,
            document.body,
          )
        : null}
    </>
  );
};

const SectionHeading = ({
  title,
  abbreviation,
  isOpen,
  collapsed,
  onClick,
}: {
  title: string;
  abbreviation: string;
  isOpen: boolean;
  collapsed: boolean;
  onClick: () => void;
}) => {
  if (collapsed) {
    return (
      <div className="text-center text-[10px] font-pmedium uppercase tracking-wide text-black/80">
        {abbreviation}
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={onClick}
      className="flex w-full items-center justify-between text-left font-['Poppins'] text-xs font-semibold uppercase tracking-wide text-black/80"
    >
      <span>{title}</span>
      {isOpen ? (
        <ChevronUp size={16} className="shrink-0" />
      ) : (
        <ChevronDown size={16} className="shrink-0" />
      )}
    </button>
  );
};

const Sidebar = ({ services, activeItem, onProfile, onSignOut, onCloseDrawer }: SidebarProps) => {
  const location = useLocation();
  const navigate = useNavigate();
  const { isSidebarOpen } = useSidebar();
  const collapsed = !isSidebarOpen;
  const [moduleSearch, setModuleSearch] = useState("");
  const [openSections, setOpenSections] = useState<Record<string, boolean>>({ vas: true });
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(services.map((service) => [service, true])),
  );
  const searching = Boolean(moduleSearch.trim());
  const query = moduleSearch.trim().toLowerCase();
  const isSectionOpen = (key: string) => openSections[key] ?? true;
  const matches = (...labels: string[]) => !query || labels.some((label) => label.toLowerCase().includes(query));
  const activeService = location.pathname.startsWith("/services/")
    ? location.pathname.split("/")[2] as PartnerService | undefined
    : undefined;
  const activeServiceModule = location.hash.replace(/^#/, "");
  const routeServiceModule = activeService === "visaPartner" && location.pathname.startsWith("/services/visaPartner/applications")
    ? "requests"
    : activeService === "visaPartner" && location.pathname.startsWith("/services/visaPartner/commission-wallet")
      ? "wallet"
      : activeService === "visaPartner" && location.pathname.startsWith("/services/visaPartner/analytics")
        ? "analytics"
    : activeService && (
    location.pathname === `/services/${activeService}/leads` || location.pathname.startsWith(`/services/${activeService}/leads/`)
  )
    ? "leads"
    : "";
  const resolvedActiveItem = activeItem || (
    location.pathname.startsWith("/profile")
      ? "profile"
      : location.pathname.startsWith("/plan-billing")
        ? "billing"
        : location.pathname.startsWith("/reviews-ratings")
          ? "reviews"
        : location.pathname.startsWith("/customer-support")
        ? "support"
        : activeService
          ? routeServiceModule || activeServiceModule
            ? `${activeService}-${routeServiceModule || activeServiceModule}`
            : `${activeService}-dashboard`
          : "dashboard"
  );

  const closeDrawer = () => onCloseDrawer?.();

  const commonItems = [
    { key: "dashboard", label: "Dashboard", icon: LayoutDashboard, route: "/dashboard" },
    { key: "support", label: "Customer Support", icon: Headphones, route: "/customer-support" },
    { key: "reviews", label: "Reviews & Ratings", icon: Star, route: "/reviews-ratings" },
  ].filter((item) => matches(item.label));

  const serviceGroups = services
    .map((service) => {
      const copy = serviceDashboardCopy[service];
      const children = [
        { key: `${service}-leads`, module: "leads", label: copy.lead, icon: ClipboardList },
        { key: `${service}-requests`, module: "requests", label: copy.request, icon: TicketCheck },
        { key: `${service}-wallet`, module: "wallet", label: `${copy.short} Commission Wallet`, icon: Wallet },
        { key: `${service}-analytics`, module: "analytics", label: copy.analytics, icon: BarChart3 },
      ].filter((child) => matches(child.label));
      return { service, copy, children };
    })
    .filter((group) => matches(SERVICE_LABELS[group.service]) || group.children.length > 0);

  return (
    <div
      data-tour="sidebar-navigation"
      className={`${
        collapsed ? "w-16" : "w-64"
      } flex h-full flex-col overflow-hidden border-r border-black/10 bg-[#efefef] transition-all duration-300`}
    >
      <div className="flex shrink-0 justify-center px-4 py-3">
        {collapsed ? (
          <span className="rounded-full bg-white px-3 py-1 text-[10px] font-pmedium uppercase tracking-wide text-black/70">
            P
          </span>
        ) : (
          <span className="rounded-full bg-white px-3 py-1 text-[10px] font-pmedium uppercase tracking-wide text-black/70">
            Partners Panel
          </span>
        )}
      </div>

      {!collapsed && (
        <div className="shrink-0 px-4 pb-2">
          <div className="relative">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500"
            />
            <input
              type="search"
              name="sidebar-module-search"
              value={moduleSearch}
              onChange={(event) => setModuleSearch(event.target.value)}
              placeholder="Search modules"
              aria-label="Search modules"
              autoComplete="off"
              data-1p-ignore="true"
              data-lpignore="true"
              className="h-9 w-full rounded-md border border-black/15 bg-white pl-9 pr-8 font-pmedium text-xs text-slate-800 outline-none transition-colors placeholder:text-slate-500 focus:border-primary focus:ring-2 focus:ring-primary/15"
            />
            {moduleSearch ? (
              <button
                type="button"
                onClick={() => setModuleSearch("")}
                aria-label="Clear module search"
                className="absolute right-1 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded text-slate-500 hover:bg-black/5 hover:text-black/70"
              >
                <X size={14} />
              </button>
            ) : null}
          </div>
        </div>
      )}

      <div className="hideScrollBar flex-1 space-y-0 overflow-y-auto pb-3">
        <div data-tour="sidebar-core-modules" className="px-4 pt-1">
          <div className="space-y-1">
            {commonItems.map(({ key, label, icon, route }) => (
              <NavItem
                key={key}
                label={label}
                icon={icon}
                collapsed={collapsed}
                active={resolvedActiveItem === key}
                onClick={() => {
                  navigate(route);
                  closeDrawer();
                }}
              />
            ))}
          </div>
        </div>

        {serviceGroups.length > 0 ? (
          <div data-tour="sidebar-services" className="px-4 pt-3">
            <div className="border-t border-black/10 pt-2">
              <SectionHeading
                title="Value Added Services"
                abbreviation="VAS"
                collapsed={collapsed}
                isOpen={searching || isSectionOpen("vas")}
                onClick={() => setOpenSections((current) => ({ ...current, vas: !isSectionOpen("vas") }))}
              />
              {searching || isSectionOpen("vas") ? (
                <div className="mt-1 space-y-1">
                  {serviceGroups.map(({ service, children }) => {
                    const groupOpen = searching || openGroups[service];
                    return (
                      <div key={service}>
                        <NavItem
                          label={SERVICE_LABELS[service]}
                          icon={UsersRound}
                          collapsed={collapsed}
                          hasChildren
                          isOpen={groupOpen}
                          active={resolvedActiveItem === `${service}-dashboard`}
                          onClick={() => {
                            navigate(`/services/${service}`);
                            closeDrawer();
                          }}
                          onToggleChildren={() => {
                            if (searching || collapsed) {
                              closeDrawer();
                              return;
                            }
                            setOpenGroups((current) => ({ ...current, [service]: !groupOpen }));
                          }}
                        />
                        {groupOpen && !collapsed ? (
                          <div className="mt-1 flex flex-col gap-1">
                            {children.map(({ key, module, label, icon }) => (
                              <NavItem
                                key={key}
                                label={label}
                                icon={icon}
                                depth={1}
                                collapsed={collapsed}
                                active={resolvedActiveItem === key}
                                onClick={() => {
                                  navigate(
                                    module === "leads"
                                      ? `/services/${service}/leads`
                                      : service === "visaPartner" && module === "requests"
                                        ? "/services/visaPartner/applications"
                                        : service === "visaPartner" && module === "wallet"
                                          ? "/services/visaPartner/commission-wallet"
                                          : service === "visaPartner" && module === "analytics"
                                            ? "/services/visaPartner/analytics"
                                            : `/services/${service}#${module}`,
                                  );
                                  closeDrawer();
                                }}
                              />
                            ))}
                          </div>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              ) : null}
            </div>
          </div>
        ) : null}

        {/* Same Profile / Sign Out items as HostPanel's general section, kept in
            the rail footer so they stay reachable while the module list scrolls. */}
        <div data-tour="sidebar-account" className="px-4 pt-2">
          <div className="space-y-1 border-t border-black/10 pt-2">
            <NavItem label="Profile" icon={User} active={resolvedActiveItem === "profile"} collapsed={collapsed} onClick={() => { onProfile(); closeDrawer(); }} />
            <NavItem label="Plan & Billing" icon={CreditCard} active={resolvedActiveItem === "billing"} collapsed={collapsed} onClick={() => { navigate("/plan-billing"); closeDrawer(); }} />
            <NavItem label="Sign Out" icon={LogOut} red collapsed={collapsed} onClick={() => { onSignOut(); closeDrawer(); }} />
          </div>
        </div>
      </div>
    </div>
  );
};

export default Sidebar;
