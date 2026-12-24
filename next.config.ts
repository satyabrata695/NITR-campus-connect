import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // No remote image optimizer allowlist yet. Step 11's bucket is private;
  // signed URLs must not enter Next's shared image optimization cache.
  images: { remotePatterns: [] },
};

export default nextConfig;
