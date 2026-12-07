import { useCallback, useEffect, useRef, useState } from "react";
import api from "../lib/axios";
import { store } from "../redux/store";
import type { ShellProfile } from "../context/appShellContext";
import type { NotificationItem } from "../components/NotificationPanel";
import { useNotificationSound } from "./useNotificationSound";

const NOTIFICATION_ICON = "/wono-favicon.png";

// Real-time notifications via Server-Sent Events (SSE).
// Instead of polling the server every N seconds (which creates constant request
// load), we keep a single lightweight SSE connection open. The server only sends
// an event when a notification is actually created, so there is no repeated
// request cost — just one idle connection per open tab.
export function useRealtimeNotifications({
  profile,
  setProfile,
}: {
  profile: ShellProfile | null;
  setProfile: (updater: (current: ShellProfile | null) => ShellProfile | null) => void;
}) {
  const { play: playNotificationSound, unlock: unlockSound } = useNotificationSound();

  const [permission, setPermission] = useState<NotificationPermission>(
    typeof Notification === "undefined" ? "denied" : Notification.permission,
  );

  const notifiedIds = useRef<Set<string>>(new Set());
  const isInitial = useRef(true);
  const profileRef = useRef(profile);
  profileRef.current = profile;
  const esRef = useRef<EventSource | null>(null);
  const reconnectTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reconnectDelay = useRef(5000);

  const refreshPermission = useCallback(() => {
    if (typeof Notification !== "undefined") setPermission(Notification.permission);
  }, []);

  // Keep the permission state in sync if the partner changes it in the browser
  // settings without reloading the app.
  useEffect(() => {
    refreshPermission();
    window.addEventListener("focus", refreshPermission);
    document.addEventListener("visibilitychange", refreshPermission);
    return () => {
      window.removeEventListener("focus", refreshPermission);
      document.removeEventListener("visibilitychange", refreshPermission);
    };
  }, [refreshPermission]);

  // Seed the "already seen" set from the profile we loaded, so the very first
  // real-time event is still treated as new even if the initial sync is slow.
  useEffect(() => {
    if (!profile || !isInitial.current) return;
    notifiedIds.current = new Set(
      (profile.notifications || []).map((n) => n._id).filter(Boolean),
    );
    isInitial.current = false;
  }, [profile]);

  // Silent, full sync used only on (re)connect and when the tab becomes visible
  // again — never on every event, so we don't refetch the whole profile per
  // notification. Fills the badge if events were missed while disconnected.
  const syncProfile = useCallback(async () => {
    if (!profileRef.current) return;
    try {
      const { data } = await api.get("/partners/me");
      const partner = data?.data as ShellProfile | undefined;
      if (!partner || !Array.isArray(partner.notifications)) return;
      notifiedIds.current = new Set(partner.notifications.map((n) => n._id).filter(Boolean));
      setProfile(() => partner);
    } catch {
      // Silent: a missed refresh will be corrected by the next event/reconnect.
    }
  }, [setProfile]);

  // Chime + desktop pop-up for a single notification.
  const alertForNotification = useCallback(
    (notification: NotificationItem) => {
      void playNotificationSound();

      const title = notification.title || "New notification";
      const body = notification.description || "";

      // Desktop notification — the WhatsApp-style pop-up. This works even when
      // the tab is in the background as long as permission was granted.
      if (typeof Notification !== "undefined" && Notification.permission === "granted") {
        try {
          new Notification(title, {
            body,
            tag: notification._id,
            renotify: true,
            timestamp: new Date(notification.createdAt || Date.now()).getTime(),
            icon: NOTIFICATION_ICON,
          } as NotificationOptions);
        } catch {
          // Some browsers block the Notification constructor in certain contexts.
        }
      }
    },
    [playNotificationSound],
  );

  // Merge the notification carried by the SSE event straight into local state,
  // so a new alert costs zero extra requests. Deduped by id so reconnects or
  // replayed events never double-alert.
  const mergeNotification = useCallback(
    (notification: NotificationItem) => {
      const id = notification._id;
      setProfile((current) => {
        if (!current) return current;
        const existing = current.notifications || [];
        const notifications =
          id && existing.some((n) => n._id === id)
            ? existing.map((n) => (n._id === id ? { ...n, ...notification } : n))
            : [notification, ...existing];
        return { ...current, notifications: notifications.slice(0, 50) };
      });

      if (!id || notifiedIds.current.has(id)) return;
      notifiedIds.current.add(id);
      if (notification.readAt) return;
      alertForNotification(notification);
    },
    [setProfile, alertForNotification],
  );

  // Ask for desktop-notification permission. Must be called from a real user
  // gesture (button click) — we fire Notification.requestPermission() before
  // awaiting anything so the browser still sees the click.
  const requestPermission = useCallback(async () => {
    if (typeof Notification === "undefined") return "denied" as NotificationPermission;

    // Kick off the audio unlock inside the same gesture.
    const unlockPromise = unlockSound();

    let status = Notification.permission;
    if (status === "default") {
      try {
        status = await Notification.requestPermission();
      } catch {
        status = Notification.permission;
      }
    }
    setPermission(status);
    await unlockPromise;
    return status;
  }, [unlockSound]);

  // Used by the "Enable desktop alerts" banner: requests permission and, if it
  // succeeds, immediately shows a confirmation alert so the partner can see it
  // working.
  const enableAlerts = useCallback(async () => {
    const status = await requestPermission();
    if (status === "granted") {
      try {
        new Notification("Desktop alerts are on 🎉", {
          body: "You'll get a sound and pop-up here when something new arrives.",
          icon: NOTIFICATION_ICON,
        });
      } catch {
        // ignore
      }
      void playNotificationSound();
    }
    return status;
  }, [requestPermission, playNotificationSound]);

  // Fires a sample chime + (when allowed) a sample desktop notification so the
  // partner can verify their setup from the notification panel.
  const testAlert = useCallback(async () => {
    await unlockSound();
    const soundPlayed = await playNotificationSound();
    if (typeof Notification !== "undefined" && Notification.permission === "granted") {
      try {
        new Notification("Test alert", {
          body: "This is exactly how a new notification will look.",
          icon: NOTIFICATION_ICON,
        });
      } catch {
        // ignore
      }
    }
    return { soundPlayed, permission: typeof Notification === "undefined" ? "denied" : Notification.permission };
  }, [unlockSound, playNotificationSound]);

  useEffect(() => {
    if (!profile) return;

    const close = () => {
      if (reconnectTimer.current) {
        clearTimeout(reconnectTimer.current);
        reconnectTimer.current = null;
      }
      if (esRef.current) {
        esRef.current.close();
        esRef.current = null;
      }
    };

    const connect = () => {
      close();
      const token = store.getState().auth.token;
      if (!token) return;

      const base = (import.meta.env.VITE_API_BASE_URL || "").replace(/\/$/, "");
      const url = `${base}/partners/me/notifications/stream?token=${encodeURIComponent(token)}`;
      const es = new EventSource(url);
      esRef.current = es;

      es.addEventListener("connected", () => {
        // Stream is live again — reset the backoff and sync once so the badge
        // is fresh without polling.
        reconnectDelay.current = 5000;
        void syncProfile();
      });

      es.addEventListener("notification", (event) => {
        try {
          const parsed = JSON.parse((event as MessageEvent).data);
          const notification = parsed?.notification as NotificationItem | null | undefined;
          if (notification?._id) {
            // Payload is included in the event → no extra request needed.
            mergeNotification(notification);
            return;
          }
        } catch {
          // Malformed payload — fall back to a silent full sync below.
        }
        void syncProfile();
      });

      es.onerror = () => {
        // EventSource retries on its own in some browsers; we manage our own
        // reconnect with a capped backoff so a dropped connection never causes
        // a tight request loop.
        close();
        const delay = reconnectDelay.current;
        reconnectDelay.current = Math.min(delay * 2, 30000);
        reconnectTimer.current = setTimeout(() => {
          connect();
        }, delay);
      };
    };

    const handleVisibility = () => {
      refreshPermission();
      if (document.visibilityState === "visible") {
        // When the user returns to the tab, make sure the stream is alive and
        // do a silent sync in case we missed anything while throttled.
        if (!esRef.current || esRef.current.readyState === EventSource.CLOSED) {
          connect();
        } else {
          void syncProfile();
        }
      }
    };

    // Keep the SSE connection alive even when the tab is in the background so
    // desktop notifications + sound can trigger immediately.
    connect();
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      close();
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [!!profile, syncProfile, mergeNotification, refreshPermission]);

  return { requestPermission, enableAlerts, testAlert, permission };
}
