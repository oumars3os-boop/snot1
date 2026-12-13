import { registerPlugin } from "@capacitor/core";

interface SystemYouTubePlugin {
  launch(): Promise<{ packageName: string }>;
}

export const SystemYouTube = registerPlugin<SystemYouTubePlugin>("SystemYouTube");
