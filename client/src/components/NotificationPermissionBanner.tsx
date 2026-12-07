import { BellRing, X } from "lucide-react";

interface NotificationPermissionBannerProps {
  permission: NotificationPermission;
  busy?: boolean;
  onEnable: () => void;
  onDismiss: () => void;
}

// One-time prompt shown inside the workspace when desktop notifications are not
// enabled yet. The browser only allows us to ask for permission from a real
// click, so this banner is the reliable way to get there (clicking the bell also
// asks, but partners may never open it).
const NotificationPermissionBanner = ({
  permission,
  busy = false,
  onEnable,
  onDismiss,
}: NotificationPermissionBannerProps) => {
  const denied = permission === "denied";

  return (
    <div className="mb-3 flex items-start gap-3 rounded-xl border border-blue-100 bg-gradient-to-r from-blue-50/90 to-white px-4 py-3 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
      <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white text-[#2563EB] shadow-sm ring-1 ring-blue-100">
        <BellRing size={16} strokeWidth={2} />
      </span>

      <div className="min-w-0 flex-1">
        <p className="text-[12.5px] font-pmedium leading-tight text-[#0F172A]">
          {denied ? "Desktop alerts are blocked" : "Turn on desktop alerts"}
        </p>
        <p className="mt-1 text-[11.5px] leading-relaxed text-slate-500">
          {denied
            ? "Your browser is blocking notifications for this site. Open the lock / settings icon in the address bar, allow notifications, then reload this page."
            : "Get a sound and a pop-up the moment something new arrives — even while you're working in another tab."}
        </p>
      </div>

      <div className="flex shrink-0 items-center gap-2 self-center">
        {!denied && (
          <button
            type="button"
            onClick={onEnable}
            disabled={busy}
            className="rounded-lg bg-[#2563EB] px-3 py-1.5 text-[11.5px] font-pmedium text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-70"
          >
            {busy ? "Enabling…" : "Enable alerts"}
          </button>
        )}
        <button
          type="button"
          onClick={onDismiss}
          className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600"
          aria-label="Dismiss notification prompt"
        >
          <X size={15} strokeWidth={2.5} />
        </button>
      </div>
    </div>
  );
};

export default NotificationPermissionBanner;
