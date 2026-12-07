import { EventEmitter } from "events";

type NotificationEvent = {
  partnerId: string;
  notification: unknown;
};

class NotificationBus extends EventEmitter {
  emitNotification(partnerId: string, notification: unknown) {
    this.emit("notification", { partnerId, notification } satisfies NotificationEvent);
  }

  onNotification(listener: (event: NotificationEvent) => void) {
    this.on("notification", listener);
    return () => this.off("notification", listener);
  }
}

// Singleton bus so any controller can emit and the SSE endpoint can listen.
// No polling, no DB load from checks — just an in-memory signal when a
// notification is actually created.
export const notificationBus = new NotificationBus();
notificationBus.setMaxListeners(0);

type EmittableNotification = { createdAt?: Date | string | null };

// Emits the newest notification on a partner document. Controllers call this
// right after adding exactly one notification and saving, so the newest entry
// is the one that was just created. Sending the payload with the event lets the
// client update the bell immediately without refetching the whole profile.
export function emitNotificationForPartner(partner: {
  _id?: unknown;
  notifications?: EmittableNotification[];
}) {
  if (!partner?._id) return;
  const list = partner.notifications || [];
  if (!list.length) {
    notificationBus.emitNotification(String(partner._id), null);
    return;
  }
  const newest = [...list].sort(
    (a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime(),
  )[0];
  notificationBus.emitNotification(String(partner._id), newest);
}
