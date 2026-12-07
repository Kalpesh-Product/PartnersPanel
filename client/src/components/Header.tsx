import { useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Popover, useMediaQuery } from "@mui/material";
import { GiHamburgerMenu } from "react-icons/gi";
import { Bell, ChevronDown, LogOut, Menu, UserRound } from "lucide-react";
import { useSidebar } from "../context/sidebarContext";
import NotificationPanel, { type NotificationItem } from "./NotificationPanel";
import logo from "../assets/WONO_LOGO_Black_TP.svg";

// Port of HostPanel's components/Header.tsx. The partner panel has no global
// search/workspace switcher, so those slots stay empty while the logo rail,
// collapse toggle, notification bell and profile menu keep the host markup and
// class names verbatim.

interface HeaderProps {
  userName: string;
  userRoleLabel?: string;
  userProfilePicture?: string;
  companyLogo?: string;
  onProfile: () => void;
  onSignOut: () => void;
  onOpenMobileSidebar: () => void;
  notifications?: NotificationItem[];
  unseenCount?: number;
  onMarkRead?: (notificationId: string) => void;
  onMarkAllRead?: () => void;
  onRequestPermission?: () => Promise<NotificationPermission>;
  notificationPermission?: NotificationPermission;
  onTestAlert?: () => Promise<{ soundPlayed: boolean; permission: NotificationPermission }>;
}

const Header = ({
  userName,
  userRoleLabel = "Partner",
  userProfilePicture,
  companyLogo,
  onProfile,
  onSignOut,
  onOpenMobileSidebar,
  notifications = [],
  unseenCount,
  onMarkRead,
  onMarkAllRead,
  onRequestPermission,
  notificationPermission,
  onTestAlert,
}: HeaderProps) => {
  const navigate = useNavigate();
  const isMobile = useMediaQuery("(max-width: 768px)");
  const { isSidebarOpen, setIsSidebarOpen } = useSidebar();
  const [anchorEl, setAnchorEl] = useState<HTMLElement | null>(null);
  const profileAvatarRef = useRef<HTMLSpanElement | null>(null);
  const [isNotificationOpen, setIsNotificationOpen] = useState(false);

  const open = Boolean(anchorEl);
  const id = open ? "avatar-popover" : undefined;
  const firstName = userName?.split(" ")[0] || "—";
  const initial = userName?.charAt(0) || "—";
  const computedUnseenCount =
    typeof unseenCount === "number"
      ? unseenCount
      : notifications.filter((item) => !item?.readAt).length;

  const handleAvatarClick = () => {
    setIsNotificationOpen(false);
    setAnchorEl(profileAvatarRef.current);
  };

  const handleNotificationClick = async () => {
    setAnchorEl(null);
    setIsNotificationOpen((current) => !current);
    // Notification permission requires a user gesture, so prompt here when the
    // bell is clicked. This lets the partner enable desktop alerts like
    // WhatsApp shows on a laptop.
    if (onRequestPermission) {
      try {
        await onRequestPermission();
      } catch {
        // Permission prompt blocked or dismissed — silently ignore.
      }
    }
  };

  const handlePopoverClose = () => setAnchorEl(null);

  const handleSidebarToggle = () => {
    setIsSidebarOpen(!isSidebarOpen);
  };

  const handleProfileClick = () => {
    onProfile();
    handlePopoverClose();
  };

  const handleSignOut = () => {
    handlePopoverClose();
    onSignOut();
  };

  return (
    <>
      <div className="flex w-full items-center justify-between gap-x-6 py-2">
        <div className="flex items-center gap-1">
          {isMobile && (
            <button
              type="button"
              onClick={onOpenMobileSidebar}
              className="p-2 text-xl text-gray-500"
              aria-label="Open sidebar"
            >
              <Menu size={20} />
            </button>
          )}
          <div>
            <div className={`flex h-full items-center justify-between transition-all duration-100 ${isMobile ? "w-auto" : isSidebarOpen ? "w-[19rem] gap-3" : "w-16 gap-0"}`}>
              <div className="flex min-w-0 items-center gap-3">
                <img onClick={() => navigate("/dashboard")} className={`h-12 cursor-pointer object-contain transition-all duration-100 ${isMobile ? "max-w-[108px]" : isSidebarOpen ? "max-w-[168px]" : "mx-auto max-w-[36px]"}`} src={logo} alt="WONO" />
                {!isMobile && isSidebarOpen && companyLogo ? (
                  <>
                    <span className="h-8 w-px shrink-0 bg-slate-200" aria-hidden="true" />
                    <button type="button" onClick={() => navigate("/profile/company-details")} className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-white p-1 shadow-sm" aria-label="Open company profile">
                      <img src={companyLogo} alt="Company logo" className="h-full w-full object-contain" />
                    </button>
                  </>
                ) : null}
              </div>
              {!isMobile && (
                <button
                  type="button"
                  onClick={handleSidebarToggle}
                  className="p-2 text-xl text-gray-500"
                  aria-label={isSidebarOpen ? "Collapse sidebar" : "Expand sidebar"}
                >
                  <GiHamburgerMenu />
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="flex w-fit items-center gap-3 md:w-fit">
          <button
            type="button"
            data-notification-trigger
            onClick={handleNotificationClick}
            className={`relative flex h-9 w-9 items-center justify-center rounded-xl transition-colors ${
              isNotificationOpen
                ? "bg-blue-50 text-[#2563EB] ring-1 ring-blue-100"
                : "text-slate-600 hover:bg-slate-100 hover:text-[#2563EB]"
            }`}
            aria-label="Open notifications"
            aria-expanded={isNotificationOpen}
          >
            <Bell size={18} strokeWidth={2} />
            {computedUnseenCount > 0 && (
              <span className="absolute -right-1.5 -top-1.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-red-500 px-1 text-center text-[10px] font-pmedium leading-[18px] text-white ring-2 ring-white">
                {computedUnseenCount > 99 ? "99+" : computedUnseenCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={handleAvatarClick}
            aria-label="Open profile menu"
            aria-haspopup="true"
            aria-expanded={open}
            aria-controls={id}
            className={`group flex h-11 items-center rounded-[14px] border py-1.5 pl-1.5 transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/30 focus-visible:ring-offset-2 ${
              isMobile ? "pr-1.5" : "gap-2 pr-2.5"
            } ${
              open
                ? "border-blue-100 bg-blue-50/80 shadow-[0_6px_18px_rgba(37,99,235,0.10)]"
                : "border-slate-200/80 bg-white/70 shadow-[0_3px_12px_rgba(15,23,42,0.06)] hover:border-blue-100 hover:bg-white hover:shadow-[0_8px_22px_rgba(15,23,42,0.10)]"
            }`}
          >
            <span
              ref={profileAvatarRef}
              className={`relative flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-[10px] text-[13px] font-pmedium ring-2 ring-white ${
                userProfilePicture
                  ? "bg-slate-100"
                  : "bg-gradient-to-br from-[#2563EB] to-[#1d4ed8] text-white shadow-[0_4px_10px_rgba(37,99,235,0.28)]"
              }`}
            >
              {userProfilePicture ? (
                <img src={userProfilePicture} alt="" className="h-full w-full object-cover" />
              ) : (
                initial
              )}
            </span>
            {!isMobile && (
              <>
                <span className="min-w-0 text-left leading-tight">
                  <span className="block max-w-[118px] truncate text-[13px] font-pmedium text-slate-900">
                    {firstName}
                  </span>
                  <span className="mt-0.5 block max-w-[118px] truncate text-[11px] font-pmedium text-slate-500">
                    {userRoleLabel || "—"}
                  </span>
                </span>
                <ChevronDown
                  size={14}
                  strokeWidth={2.25}
                  className={`shrink-0 transition-transform duration-200 ${
                    open ? "rotate-180 text-[#2563EB]" : "text-slate-400 group-hover:text-[#2563EB]"
                  }`}
                />
              </>
            )}
          </button>
        </div>
      </div>

      <Popover
        id={id}
        open={open}
        anchorEl={anchorEl}
        onClose={handlePopoverClose}
        anchorOrigin={{ vertical: "bottom", horizontal: "center" }}
        transformOrigin={{ vertical: "top", horizontal: "center" }}
        slotProps={{
          paper: {
            elevation: 0,
            className:
              "mt-1.5 !rounded-2xl bg-white !shadow-[0_25px_60px_rgba(15,23,42,0.18),0_0_0_1px_rgba(15,23,42,0.04)] overflow-hidden",
          },
        }}
      >
        <div className="w-52">
          <div className="p-1.5">
            <button
              type="button"
              onClick={handleProfileClick}
              className="group flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 font-pmedium text-[12px] text-slate-600 transition-colors hover:bg-blue-50 hover:text-[#2563EB]"
            >
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-slate-100 transition-colors group-hover:bg-blue-100">
                <UserRound size={15} />
              </span>
              Profile
            </button>
            <button
              type="button"
              onClick={handleSignOut}
              className="group flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 font-pmedium text-[12px] text-slate-600 transition-colors hover:bg-red-50 hover:text-red-600"
            >
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-slate-100 transition-colors group-hover:bg-red-100">
                <LogOut size={15} />
              </span>
              Sign Out
            </button>
          </div>
        </div>
      </Popover>

      <NotificationPanel
        isOpen={isNotificationOpen}
        onClose={() => setIsNotificationOpen(false)}
        notifications={notifications}
        onMarkRead={onMarkRead}
        onMarkAllRead={onMarkAllRead}
        permission={notificationPermission}
        onTestAlert={onTestAlert}
      />
    </>
  );
};

export default Header;
