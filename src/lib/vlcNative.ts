import { registerPlugin, type PluginListenerHandle } from "@capacitor/core";

interface NativeChannel {
  id: string;
  name: string;
  logo?: string;
  group?: string;
}

interface NativePlaybackHeaders {
  userAgent?: string;
  referer?: string;
  cookie?: string;
  authorization?: string;
}

interface VlcPlayerPlugin {
  play(options: { url: string; sessionId: string; headers?: NativePlaybackHeaders }): Promise<void>;
  stop(options: { sessionId: string }): Promise<void>;
  setChannels(options: { channels: string }): Promise<void>;
  setCurrentChannel(options: { channelId: string }): Promise<void>;
  setPlaybackStatus(options: { status: string }): Promise<void>;
  boostPlayback(): Promise<void>;
  addListener(eventName: "closed", listener: () => void): Promise<PluginListenerHandle>;
  addListener(
    eventName: "playbackError",
    listener: (event: { sessionId: string; message: string }) => void,
  ): Promise<PluginListenerHandle>;
  addListener(eventName: "channelSelected", listener: (event: { id: string }) => void): Promise<PluginListenerHandle>;
}

export const VlcPlayer = registerPlugin<VlcPlayerPlugin>("VlcPlayer");
export type { NativeChannel, NativePlaybackHeaders };
