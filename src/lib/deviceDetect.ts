export interface DevicePerformanceProfile {
  isLowSpec: boolean;
  androidVersion: number | null;
  chromeVersion: number | null;
  deviceMemory: number | null;
  hardwareConcurrency: number | null;
}

export function detectDevicePerformance(): DevicePerformanceProfile {
  if (typeof window === "undefined" || typeof navigator === "undefined") {
    return {
      isLowSpec: false,
      androidVersion: null,
      chromeVersion: null,
      deviceMemory: null,
      hardwareConcurrency: null,
    };
  }

  const ua = navigator.userAgent || "";

  let androidVersion: number | null = null;
  const androidMatch = ua.match(/Android\s+([0-9.]+)/i);
  if (androidMatch) {
    androidVersion = parseFloat(androidMatch[1]);
  }

  let chromeVersion: number | null = null;
  const chromeMatch = ua.match(/Chrome\/([0-9.]+)/i);
  if (chromeMatch) {
    chromeVersion = parseFloat(chromeMatch[1]);
  }

  const deviceMemory = (navigator as any).deviceMemory ?? null;
  const hardwareConcurrency = navigator.hardwareConcurrency ?? null;

  try {
    const pref = localStorage.getItem("snot_low_spec_mode");
    if (pref === "true") {
      return { isLowSpec: true, androidVersion, chromeVersion, deviceMemory, hardwareConcurrency };
    }
    if (pref === "false") {
      return { isLowSpec: false, androidVersion, chromeVersion, deviceMemory, hardwareConcurrency };
    }
  } catch {}

  const isLowAndroid = androidVersion !== null && androidVersion < 9;
  const isOldWebView = chromeVersion !== null && chromeVersion < 80;
  const isLowRam = deviceMemory !== null && deviceMemory <= 2;
  const isLowCpu = hardwareConcurrency !== null && hardwareConcurrency <= 4;

  const isLowSpec = isLowAndroid || isOldWebView || isLowRam || isLowCpu;

  return { isLowSpec, androidVersion, chromeVersion, deviceMemory, hardwareConcurrency };
}

export function applyLowSpecClassNames(isLowSpec: boolean): void {
  if (typeof document === "undefined") return;
  if (isLowSpec) {
    document.documentElement.setAttribute("data-low-spec", "true");
  } else {
    document.documentElement.removeAttribute("data-low-spec");
  }
}
