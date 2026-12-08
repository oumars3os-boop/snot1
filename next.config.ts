import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["@libsql/client", "libsql", "pg"],
  allowedDevOrigins: ["local-origin.dev", "*.local-origin.dev"],
  poweredByHeader: false,
  async rewrites() {
    return [
      {
        source: "/proxy-video/maintenance.mp4",
        destination: "http://195.128.27.161/video/Maintenance2024.mp4",
      },
    ];
  },
};

export default nextConfig;
