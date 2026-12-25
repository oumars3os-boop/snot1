// Identification envoyée au fournisseur pour le catalogue, les tests et la lecture.
// Par défaut : lecteur IPTV VLC. IPTV_USER_AGENT permet d'indiquer celle que demande votre fournisseur.
export const IPTV_USER_AGENT = process.env.IPTV_USER_AGENT?.trim() || "VLC/3.0.20 LibVLC/3.0.20";
