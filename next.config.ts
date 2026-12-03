import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  poweredByHeader: false,
  experimental: {
    serverActions: {
      bodySizeLimit: "1mb",
    },
    staleTimes: {
      // Returning to a visited tab should not wait on a fresh WAN round trip.
      // Mutating flows still refresh their own data explicitly.
      dynamic: 30,
      static: 180,
    },
  },
};

export default nextConfig;
