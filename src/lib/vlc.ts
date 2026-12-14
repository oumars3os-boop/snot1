/**
 * Utilitaires d'intégration VLC pour Android, iOS et Desktop
 */

export function openInVlc(streamUrl: string, title: string = "SNOTV Channel") {
  if (typeof window === "undefined") return;

  const ua = navigator.userAgent || "";
  const isAndroid = /Android/i.test(ua);
  const isIOS = /iPhone|iPad|iPod/i.test(ua);

  if (isAndroid) {
    const vlcIntent = `intent://${streamUrl.replace(/^https?:\/\//, "")}#Intent;package=org.videolan.vlc;type=video/*;scheme=http;S.title=${encodeURIComponent(title)};end`;
    window.location.href = vlcIntent;
  } else if (isIOS) {
    const iosVlc = `vlc-x-callback://x-callback-url/stream?url=${encodeURIComponent(streamUrl)}`;
    window.location.href = iosVlc;
  } else {
    const m3uContent = `#EXTM3U\n#EXTINF:-1,${title}\n${streamUrl}\n`;
    const blob = new Blob([m3uContent], { type: "audio/x-mpegurl" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${title.replace(/[^a-zA-Z0-9]/g, "_")}.m3u8`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }
}
