import { registerPlugin } from "@capacitor/core";

interface SystemYouTubePlugin {
  launch(options?: { url?: string }): Promise<{ packageName: string; url?: string }>;
}

export const SystemYouTube = registerPlugin<SystemYouTubePlugin>("SystemYouTube");

export function isYouTubeUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  return /(?:youtube\.com|youtu\.be)/i.test(url);
}

export function getYouTubeEmbedUrl(url: string | null | undefined): string | null {
  if (!url) return null;

  if (url.includes("youtube.com/embed/")) {
    try {
      const cleanUrl = new URL(url);
      cleanUrl.searchParams.set("autoplay", "1");
      cleanUrl.searchParams.set("enablejsapi", "1");
      cleanUrl.searchParams.set("rel", "0");
      return cleanUrl.toString();
    } catch {
      return url;
    }
  }

  let videoId: string | null = null;

  const watchMatch = url.match(/[?&]v=([^&]+)/);
  if (watchMatch) {
    videoId = watchMatch[1];
  }

  if (!videoId) {
    const shortMatch = url.match(/youtu\.be\/([^?#/]+)/);
    if (shortMatch) {
      videoId = shortMatch[1];
    }
  }

  if (!videoId) {
    const liveMatch = url.match(/youtube\.com\/(?:live|shorts|v)\/([^?#/]+)/);
    if (liveMatch) {
      videoId = liveMatch[1];
    }
  }

  if (videoId) {
    return `https://www.youtube.com/embed/${videoId}?autoplay=1&enablejsapi=1&rel=0&modestbranding=1`;
  }

  return null;
}
