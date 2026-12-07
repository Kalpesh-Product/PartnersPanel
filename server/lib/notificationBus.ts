import { EventEmitter } from "events";

type NotificationEvent = {
  partnerId: string;
};

class NotificationBus extends EventEmitter {
  emitNotification(partnerId: string) {
    this.emit("notification", { partnerId } satisfies NotificationEvent);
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
