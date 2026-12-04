import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The end-to-end tests build into their own folder (NEXT_DIST_DIR=.next-e2e, set in
  // playwright.config.ts) so a test run never replaces the files of the running demo server.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  reactStrictMode: true,
  poweredByHeader: false,
};

export default nextConfig;
