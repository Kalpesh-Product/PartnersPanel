import { useCallback, useState } from "react";

// Wrapper around the browser Notification API so a new partner notification can
// surface as a desktop alert (like WhatsApp on a laptop) even when the tab is
// not focused. Returns the current permission state and a show() helper.
export function useBrowserNotifications() {
  const [permission, setPermission] = useState<NotificationPermission>(
    typeof Notification === "undefined" ? "denied" : Notification.permission,
  );

  const requestPermission = useCallback(async () => {
    if (typeof Notification === "undefined") return "denied";
    const status = await Notification.requestPermission();
    setPermission(status);
    return status;
  }, []);

  const show = useCallback(
    (title: string, options?: NotificationOptions) => {
      if (typeof Notification === "undefined" || permission !== "granted") return;
      new Notification(title, {
        icon: "/icons/icon-192x192.png",
        badge: "/icons/icon-72x72.png",
        ...options,
      });
    },
    [permission],
  );

  return { permission, requestPermission, show, isSupported: typeof Notification !== "undefined" };
}
