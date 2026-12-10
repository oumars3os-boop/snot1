/**
 * GESTIONNAIRE DE TOUCHES CENTRALISÉ UNIVERSEL POUR TÉLÉCOMMANDES TV & CLAVIERS
 * Prise en charge : Android TV, Fire TV, Samsung Tizen (Key 10009), LG webOS (Key 461), PC Clavier.
 */

export type TvAction =
  | "UP"
  | "DOWN"
  | "LEFT"
  | "RIGHT"
  | "OK"
  | "BACK"
  | "CH_UP"
  | "CH_DOWN"
  | "VOL_UP"
  | "VOL_DOWN"
  | "MUTE"
  | "PLAY_PAUSE"
  | "INFO"
  | "NUM_0"
  | "NUM_1"
  | "NUM_2"
  | "NUM_3"
  | "NUM_4"
  | "NUM_5"
  | "NUM_6"
  | "NUM_7"
  | "NUM_8"
  | "NUM_9"
  | "UNKNOWN";

export function parseTvKeyEvent(e: KeyboardEvent): TvAction {
  const code = e.keyCode || e.which || 0;
  const key = e.key || "";

  // Navigation Directionnelle (D-Pad)
  if (key === "ArrowUp" || code === 38 || code === 19) return "UP";
  if (key === "ArrowDown" || code === 40 || code === 20) return "DOWN";
  if (key === "ArrowLeft" || code === 37 || code === 21) return "LEFT";
  if (key === "ArrowRight" || code === 39 || code === 22) return "RIGHT";

  // Touche Validation / OK / Select
  if (key === "Enter" || key === "Select" || code === 13 || code === 23 || code === 66) return "OK";

  // Touche Retour / Échap / Backspace / Tizen (10009) / webOS (461)
  if (key === "Escape" || key === "Backspace" || key === "GoBack" || code === 27 || code === 8 || code === 4) return "BACK";
  if (code === 10009 || code === 461) return "BACK"; // Samsung Tizen & LG webOS

  // Touches Chaînes (CH+ / CH- / PageUp / PageDown)
  if (key === "ChannelUp" || key === "PageUp" || code === 33 || code === 166) return "CH_UP";
  if (key === "ChannelDown" || key === "PageDown" || code === 34 || code === 167) return "CH_DOWN";

  // Touches Volume
  if (key === "AudioVolumeUp" || code === 175 || code === 24) return "VOL_UP";
  if (key === "AudioVolumeDown" || code === 174 || code === 25) return "VOL_DOWN";
  if (key === "AudioVolumeMute" || code === 173 || code === 164) return "MUTE";

  // Contrôles Médias (Play / Pause / Stop / Info)
  if (key === "MediaPlayPause" || key === "MediaPlay" || key === "MediaPause" || code === 179 || code === 85) return "PLAY_PAUSE";
  if (key === "Info" || code === 457 || code === 165) return "INFO";

  // Pavé Numérique (0 - 9)
  if (code >= 48 && code <= 57) return `NUM_${code - 48}` as TvAction;
  if (code >= 96 && code <= 105) return `NUM_${code - 96}` as TvAction;

  return "UNKNOWN";
}

/** Accroche pour l'intégration NativeBridge (ExoPlayer / libVLC) */
export function playInNativeBridgeIfAvailable(streamUrl: string, title: string): boolean {
  if (typeof window === "undefined") return false;
  const win = window as any;
  if (win.NativeBridge && typeof win.NativeBridge.play === "function") {
    try {
      win.NativeBridge.play(streamUrl, title);
      return true;
    } catch {
      return false;
    }
  }
  return false;
}
