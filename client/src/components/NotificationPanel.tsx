import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useNavigate } from "react-router-dom";
import {
  AlertTriangle,
  Bell,
  BellRing,
  Calendar,
  CalendarClock,
  CheckCheck,
  CheckSquare,
  Inbox,
  Ticket,
  X,
} from "lucide-react";

// Port of HostPanel's components/NotificationPanel.tsx. The partner API does
// not expose notifications yet, so the panel receives an empty list by default
// but keeps the exact same tabs, list rows, empty states and desktop/mobile
// shells as the host panel.

export interface NotificationItem {
  _id: string;
  title?: string;
  description?: string;
  category?: string;
  readAt?: string | Date | null;
  isRead?: boolean;
  read?: boolean;
  isActionRequired?: boolean;
  priority?: string;
  data?: { priority?: string };
  entityCode?: string;
  targetUrl?: string;
  createdAt?: string | Date;
  actorUserId?: {
    name?: string;
    firstName?: string;
    lastName?: string;
    email?: string;
    profilePicture?: { url?: string } | string;
  } | null;
}

const TYPE_CONFIG: Record<string, { icon: typeof Bell; bgColor: string; iconColor: string }> = {
  task: { icon: CheckSquare, bgColor: "bg-blue-50", iconColor: "text-blue-600" },
  ticket: { icon: Ticket, bgColor: "bg-amber-50", iconColor: "text-amber-600" },
  leave: { icon: CalendarClock, bgColor: "bg-emerald-50", iconColor: "text-emerald-600" },
  meeting: { icon: Calendar, bgColor: "bg-purple-50", iconColor: "text-purple-600" },
  system: { icon: AlertTriangle, bgColor: "bg-slate-100", iconColor: "text-slate-600" },
};

const TABS = [
  { key: "all", label: "All" },
  { key: "unread", label: "Unread" },
  { key: "action", label: "Action" },
];

const isUnread = (notification: NotificationItem) => !notification?.readAt;

function useMediaQuery(query: string) {
  return useSyncExternalStore(
    (onStoreChange) => {
      const media = window.matchMedia(query);
      media.addEventListener("change", onStoreChange);
      return () => media.removeEventListener("change", onStoreChange);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}

function formatNotificationTime(value: string | Date | undefined) {
  const createdAt = value ? new Date(value) : null;
  if (!createdAt || Number.isNaN(createdAt.getTime())) return "Just now";

  const time = createdAt.toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });

  const today = new Date();
  const isSameDay = (a: Date, b: Date) =>
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate();

  if (isSameDay(createdAt, today)) return time;

  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);
  if (isSameDay(createdAt, yesterday)) return `Yesterday, ${time}`;

  const date = createdAt.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    ...(createdAt.getFullYear() === today.getFullYear() ? {} : { year: "numeric" }),
  });
  return `${date}, ${time}`;
}

function getActorInfo(notification: NotificationItem) {
  const actor = notification?.actorUserId;
  const isPopulated = Boolean(actor && typeof actor === "object");
  const name = isPopulated
    ? actor?.name ||
      [actor?.firstName, actor?.lastName].filter(Boolean).join(" ") ||
      actor?.email?.split("@")[0] ||
      "System"
    : "System";
  const picture = actor?.profilePicture;
  const photo = isPopulated
    ? picture && typeof picture === "object"
      ? picture.url || ""
      : typeof picture === "string"
        ? picture
        : ""
    : "";

  return { name, photo, initial: name.charAt(0).toUpperCase() || "S" };
}

interface NotificationPanelProps {
  isOpen: boolean;
  onClose?: () => void;
  notifications?: NotificationItem[];
  isLoading?: boolean;
  onMarkRead?: (notificationId: string) => void;
  onMarkAllRead?: () => void;
  permission?: NotificationPermission;
  onTestAlert?: () => Promise<{ soundPlayed: boolean; permission: NotificationPermission }>;
}

const NotificationPanel = ({
  isOpen,
  onClose,
  notifications = [],
  isLoading = false,
  onMarkRead,
  onMarkAllRead,
  permission,
  onTestAlert,
}: NotificationPanelProps) => {
  const [activeTab, setActiveTab] = useState("all");
  const [testingAlert, setTestingAlert] = useState(false);
  const [testMessage, setTestMessage] = useState<string | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const isDesktop = useMediaQuery("(min-width: 768px)");
  const navigate = useNavigate();

  const effectivePermission: NotificationPermission =
    permission ?? (typeof Notification === "undefined" ? "denied" : Notification.permission);

  const handleTestAlert = async () => {
    if (!onTestAlert) return;
    setTestingAlert(true);
    setTestMessage(null);
    try {
      const result = await onTestAlert();
      if (result.permission !== "granted") {
        setTestMessage("Popup blocked — allow notifications for this site in your browser.");
      } else if (!result.soundPlayed) {
        setTestMessage("Popup sent, but sound was blocked. Click anywhere on the page, then try again.");
      } else {
        setTestMessage("Test sent — you should hear a chime and see a popup.");
      }
    } catch {
      setTestMessage("Could not send the test alert.");
    } finally {
      setTestingAlert(false);
      window.setTimeout(() => setTestMessage(null), 7000);
    }
  };

  const stableOnClose = useCallback(() => {
    onClose?.();
  }, [onClose]);

  useEffect(() => {
    if (!isOpen || !isDesktop) return;

    function handleClickOutside(event: MouseEvent) {
      if (panelRef.current && !panelRef.current.contains(event.target as Node)) {
        const target = event.target as HTMLElement | null;
        const bellButton = target?.closest?.("[data-notification-trigger]");
        if (!bellButton) stableOnClose();
      }
    }

    const timerId = window.setTimeout(() => {
      document.addEventListener("mousedown", handleClickOutside);
    }, 50);

    return () => {
      window.clearTimeout(timerId);
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [isOpen, isDesktop, stableOnClose]);

  useEffect(() => {
    if (!isOpen) return;

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") stableOnClose();
    }

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, stableOnClose]);

  useEffect(() => {
    if (!isOpen || isDesktop) return;

    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = "";
    };
  }, [isOpen, isDesktop]);

  const filteredNotifications = notifications.filter((notification) => {
    if (activeTab === "unread") return isUnread(notification);
    if (activeTab === "action") return Boolean(notification.isActionRequired);
    return true;
  });

  const unreadCount = notifications.filter(isUnread).length;
  const actionCount = notifications.filter((n) => n?.isActionRequired).length;

  const handleOpenNotification = (notification: NotificationItem) => {
    if (isUnread(notification)) onMarkRead?.(notification._id);
    stableOnClose();
    if (notification.targetUrl) navigate(notification.targetUrl);
  };

  const renderNotificationList = () => (
    <>
      <div className="flex shrink-0 items-center justify-between border-b border-slate-100/80 bg-white px-5 py-4">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-blue-50">
            <Bell size={16} className="text-[#2563EB]" strokeWidth={2} />
          </div>
          <div>
            <h3 className="text-[15px] font-pmedium leading-none tracking-tight text-[#0F172A]">
              Notifications
            </h3>
            {(unreadCount > 0 || actionCount > 0) && (
              <p className="mt-0.5 text-[10px] font-pmedium text-slate-500">
                {unreadCount > 0 && `${unreadCount} unread`}
                {unreadCount > 0 && actionCount > 0 && " · "}
                {actionCount > 0 && `${actionCount} need action`}
              </p>
            )}
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          {unreadCount > 0 && (
            <button
              type="button"
              onClick={() => onMarkAllRead?.()}
              className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] font-pmedium text-[#2563EB] transition-colors hover:bg-blue-50 hover:text-blue-700"
            >
              <CheckCheck size={14} strokeWidth={2.5} />
              <span className="hidden sm:inline">Mark all read</span>
            </button>
          )}
          <button
            type="button"
            onClick={stableOnClose}
            className="flex h-8 w-8 items-center justify-center rounded-xl text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600"
            aria-label="Close notifications"
          >
            <X size={16} strokeWidth={2.5} />
          </button>
        </div>
      </div>

      <div className="shrink-0 border-b border-slate-100/60 bg-white px-5 pt-1">
        <div className="relative flex gap-0.5">
          {TABS.map((tab) => {
            const isActive = activeTab === tab.key;
            const tabCount =
              tab.key === "unread"
                ? unreadCount
                : tab.key === "action"
                  ? actionCount
                  : notifications.length;

            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setActiveTab(tab.key)}
                className={`relative flex items-center gap-1.5 rounded-t-lg px-3.5 py-2.5 text-[12px] font-pmedium transition-colors ${
                  isActive ? "text-[#2563EB]" : "text-slate-400 hover:text-slate-600"
                }`}
              >
                {tab.label}
                {tabCount > 0 && tab.key !== "all" && (
                  <span
                    className={`inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full px-1 text-[9px] font-bold ${
                      isActive ? "bg-blue-100 text-blue-700" : "bg-slate-100 text-slate-500"
                    }`}
                  >
                    {tabCount}
                  </span>
                )}
                {isActive && (
                  <span className="absolute bottom-0 left-1.5 right-1.5 h-[2px] rounded-full bg-[#2563EB]" />
                )}
              </button>
            );
          })}
        </div>
      </div>

      <div className="max-h-[300px] flex-1 overflow-y-auto overscroll-contain">
        {isLoading && notifications.length === 0 ? (
          <div className="px-6 py-12 text-center text-sm font-semibold text-slate-400">
            Loading notifications...
          </div>
        ) : filteredNotifications.length > 0 ? (
          <div className="py-1">
            {filteredNotifications.map((notification, index) => {
              const config = TYPE_CONFIG[notification.category || "system"] || TYPE_CONFIG.system;
              const IconComponent = config.icon;
              const isLast = index === filteredNotifications.length - 1;
              const unread = isUnread(notification);
              const actorInfo = getActorInfo(notification);
              const entityCode = notification?.entityCode ? String(notification.entityCode) : "";
              const isHighPriority =
                String(notification?.priority || "").toLowerCase() === "high" ||
                String(notification?.data?.priority || "").toLowerCase() === "high";

              return (
                <div key={notification._id}>
                  <button
                    type="button"
                    onClick={() => handleOpenNotification(notification)}
                    className={`group relative flex w-full gap-3.5 px-5 py-3.5 text-left transition-all active:bg-slate-100 ${
                      unread
                        ? "bg-gradient-to-r from-blue-50/60 via-blue-50/20 to-transparent hover:from-blue-50/80 hover:via-blue-50/40"
                        : "hover:bg-slate-50/80"
                    }`}
                  >
                    {unread && (
                      <span className="absolute bottom-3 left-0 top-3 w-[3px] rounded-r-full bg-[#2563EB]" />
                    )}

                    <span
                      className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white ${config.bgColor} shadow-sm`}
                    >
                      <IconComponent size={16} strokeWidth={2} className={config.iconColor} />
                    </span>

                    <span className="min-w-0 flex-1">
                      <span className="flex items-start justify-between gap-2">
                        <span
                          className={`pr-1 text-[13px] leading-snug ${
                            unread ? "font-pmedium text-[#0F172A]" : "font-pmedium text-slate-500"
                          }`}
                        >
                          {notification.title}
                        </span>
                        {unread && (
                          <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-[#2563EB] ring-2 ring-blue-100" />
                        )}
                      </span>
                      <span
                        className={`mt-0.5 line-clamp-2 text-[11.5px] leading-relaxed ${
                          unread ? "font-pmedium text-slate-500" : "font-normal text-slate-400"
                        }`}
                      >
                        {notification.description}
                      </span>
                      <span className="mt-2 flex items-center justify-between gap-2">
                        <span className="flex min-w-0 items-center gap-1.5">
                          <span className="flex h-[18px] w-[18px] shrink-0 items-center justify-center overflow-hidden rounded-full bg-slate-100 text-[9px] font-pmedium text-slate-500 ring-1 ring-white">
                            {actorInfo.photo ? (
                              <img src={actorInfo.photo} alt="" className="h-full w-full object-cover" />
                            ) : (
                              actorInfo.initial
                            )}
                          </span>
                          <span
                            title={actorInfo.name}
                            className="max-w-[86px] truncate text-[10px] font-semibold text-slate-500"
                          >
                            {actorInfo.name}
                          </span>
                          <span className="text-[10px] text-slate-300">·</span>
                          <span className="shrink-0 text-[10px] font-semibold text-slate-400">
                            {formatNotificationTime(notification.createdAt)}
                          </span>
                        </span>
                        <span className="flex shrink-0 items-center gap-1">
                          {entityCode && (
                            <span
                              title={entityCode}
                              className="max-w-[76px] truncate rounded-md bg-slate-100 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-slate-500"
                            >
                              {entityCode}
                            </span>
                          )}
                          {isHighPriority && (
                            <span className="rounded-full bg-rose-50 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-rose-600">
                              High
                            </span>
                          )}
                          {notification.isActionRequired && (
                            <span
                              title="Action required"
                              className="rounded-full bg-orange-100 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-orange-600"
                            >
                              Action
                            </span>
                          )}
                        </span>
                      </span>
                    </span>
                  </button>

                  {!isLast && <div className="mx-5 h-px bg-slate-100/80" />}
                </div>
              );
            })}
          </div>
        ) : (
          <div className="flex flex-col items-center justify-center px-6 py-16">
            <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl border border-slate-100 bg-slate-50 shadow-sm">
              <Inbox size={28} className="text-slate-200" strokeWidth={1.5} />
            </div>
            <p className="text-[14px] font-pmedium text-slate-400">
              {activeTab === "unread"
                ? "All caught up!"
                : activeTab === "action"
                  ? "Nothing needs your attention"
                  : "No notifications"}
            </p>
            <p className="mt-1.5 max-w-[220px] text-center text-[12px] font-pmedium leading-relaxed text-slate-300">
              {activeTab === "unread"
                ? "You've read all your notifications."
                : "Notifications will appear here when there is activity."}
            </p>
          </div>
        )}
      </div>

      {filteredNotifications.length > 0 && unreadCount > 0 && (
        <div className="shrink-0 border-t border-slate-100 bg-white/80 px-5 py-3">
          <button
            type="button"
            onClick={() => onMarkAllRead?.()}
            className="flex w-full items-center justify-center gap-1.5 rounded-xl py-2.5 text-[12px] font-pmedium text-[#2563EB] transition-colors hover:bg-blue-50/50 hover:text-blue-700 active:bg-blue-50"
          >
            Mark all read
          </button>
        </div>
      )}
{/* 
      <div className="shrink-0 border-t border-slate-100 bg-white px-5 py-2.5">
        <div className="flex items-center justify-between gap-3">
          <span className="flex min-w-0 items-center gap-1.5 text-[10.5px] font-pmedium text-slate-500">
            <BellRing
              size={12}
              className={effectivePermission === "granted" ? "text-emerald-500" : "text-slate-400"}
            />
            <span className="truncate">
              Desktop alerts:{" "}
              <span
                className={
                  effectivePermission === "granted"
                    ? "text-emerald-600"
                    : effectivePermission === "denied"
                      ? "text-rose-600"
                      : "text-amber-600"
                }
              >
                {effectivePermission === "granted"
                  ? "On"
                  : effectivePermission === "denied"
                    ? "Blocked"
                    : "Off"}
              </span>
            </span>
          </span>
          {onTestAlert && (
            <button
              type="button"
              onClick={() => void handleTestAlert()}
              disabled={testingAlert}
              className="shrink-0 rounded-lg border border-slate-200 px-2.5 py-1 text-[10.5px] font-pmedium text-slate-600 transition-colors hover:border-blue-200 hover:bg-blue-50 hover:text-[#2563EB] disabled:cursor-not-allowed disabled:opacity-70"
            >
              {testingAlert ? "Sending…" : "Test alert"}
            </button>
          )}
        </div>
        {testMessage && (
          <p className="mt-1.5 text-[10.5px] leading-relaxed text-slate-400">{testMessage}</p>
        )}
      </div> */}
    </>
  );

  if (!isOpen) return null;

  if (!isDesktop) {
    return (
      <div className="fixed inset-0 z-[2000]">
        <button
          type="button"
          aria-label="Close notifications"
          onClick={stableOnClose}
          className="absolute inset-0 bg-[#0F172A]/50 backdrop-blur-sm"
        />
        <div
          ref={panelRef}
          className="notification-sheet-in absolute inset-x-0 bottom-0 flex max-h-[90dvh] flex-col overflow-hidden rounded-t-[24px] bg-white shadow-[0_-10px_40px_rgba(0,0,0,0.15)]"
        >
          <div className="flex w-full shrink-0 justify-center pb-0.5 pt-2.5">
            <div className="h-1 w-9 rounded-full bg-slate-200" />
          </div>
          {renderNotificationList()}
        </div>
      </div>
    );
  }

  return (
    <div
      ref={panelRef}
      className="notification-panel-in fixed right-4 top-[68px] z-[2000] flex max-h-[calc(100dvh-90px)] w-[420px] flex-col overflow-hidden rounded-2xl bg-white shadow-[0_25px_60px_rgba(15,23,42,0.18),0_0_0_1px_rgba(15,23,42,0.04)] lg:right-8"
    >
      {renderNotificationList()}
    </div>
  );
};

export default NotificationPanel;
