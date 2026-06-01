import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // `pg` is a native Node module — keep it server-only, never bundled for the browser.
  serverExternalPackages: ["pg"],
};

export default nextConfig;
