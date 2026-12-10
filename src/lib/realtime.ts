import { EventEmitter } from "events";

class RealtimeEventBus extends EventEmitter {}

const g = globalThis as unknown as { __snotEventBus?: RealtimeEventBus };
if (!g.__snotEventBus) {
  g.__snotEventBus = new RealtimeEventBus();
  g.__snotEventBus.setMaxListeners(500);
}

export const realtimeBus = g.__snotEventBus;

export interface RealtimeEventPayload {
  type: "channel_update" | "session_revoked" | "account_suspended" | "client_list_update";
  userId?: number;
  data?: any;
}

export function emitRealtimeEvent(event: RealtimeEventPayload) {
  realtimeBus.emit("event", event);
}
