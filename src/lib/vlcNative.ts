import { registerPlugin, type PluginListenerHandle } from "@capacitor/core";

interface VlcPlayerPlugin {
  play(options: { url: string }): Promise<void>;
  stop(): Promise<void>;
  addListener(eventName: "closed", listener: () => void): Promise<PluginListenerHandle>;
}

export const VlcPlayer = registerPlugin<VlcPlayerPlugin>("VlcPlayer");
