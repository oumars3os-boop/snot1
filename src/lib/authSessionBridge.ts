import { registerPlugin } from "@capacitor/core";

interface AuthSessionBridgePlugin {
  flushAndVerifySessionCookie(): Promise<{ sessionCookiePresent: boolean }>;
}

export const AuthSessionBridge = registerPlugin<AuthSessionBridgePlugin>("AuthSessionBridge");
