import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["@libsql/client", "libsql", "pg"],
  allowedDevOrigins: ["local-origin.dev", "*.local-origin.dev"],
  poweredByHeader: false,
};

export default nextConfig;
