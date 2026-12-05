export function parseDevice(ua: string | null): string {
  if (!ua) return "Appareil inconnu";
  const u = ua.toLowerCase();
  if (/iphone|ipad/.test(u)) return "iPhone / iPad";
  if (/android/.test(u)) {
    if (/mobile/.test(u)) return "Android (mobile)";
    if (/tv|aft|bravia|chromecast|fire tv|webos|tizen/.test(u)) return "Android (TV)";
    return "Android";
  }
  if (/smart[- ]?tv|samsung|lg |webos|tizen|bravia/.test(u)) return "Smart TV";
  if (/windows/.test(u)) return "Windows";
  if (/macintosh|mac os/.test(u)) return "Mac";
  if (/linux/.test(u)) return "Linux";
  return "Navigateur";
}
