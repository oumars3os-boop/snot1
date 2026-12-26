import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["@libsql/client", "libsql", "pg", "undici"],
  allowedDevOrigins: ["local-origin.dev", "*.local-origin.dev"],
  poweredByHeader: false,
  async headers() {
    return [
      {
        // Hors fichiers statiques : ceux-ci restent en cache (sinon tout le JS est retéléchargé à chaque page).
        source: "/((?!_next/static|_next/image|api/img).*)",
        headers: [
          { key: "Cache-Control", value: "no-store, no-cache, must-revalidate, max-age=0" },
          { key: "Pragma", value: "no-cache" },
          { key: "Expires", value: "0" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "X-XSS-Protection", value: "1; mode=block" },
          { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        ],
      },
      {
        // Logos et affiches : /api/img fixe sa propre durée de cache.
        source: "/api/img",
        headers: [{ key: "X-Content-Type-Options", value: "nosniff" }],
      },
      {
        source: "/api/auth/login",
        headers: [
          { key: "Clear-Site-Data", value: "\"cache\"" },
        ],
      },
      {
        source: "/api/auth/logout",
        headers: [
          { key: "Clear-Site-Data", value: "\"cache\"" },
        ],
      },
    ];
  },
  async rewrites() {
    return [
      {
        source: "/proxy-video/maintenance.mp4",
        destination: "/api/maintenance-video",
      },
    ];
  },
};

export default nextConfig;
