import type { NextConfig } from "next";

function resolveBackendUrl(): string {
  const configured =
    process.env.BACKEND_URL ||
    process.env.NEXT_PUBLIC_BACKEND_URL ||
    "";

  const normalized = configured
    .trim()
    .replace(/\/+$/, "")
    .replace(/\/api$/, "");

  if (normalized) {
    return normalized;
  }

  // Only fall back to local Express in local development, never in production builds
  if (process.env.NODE_ENV !== "production") {
    return "http://localhost:5000";
  }

  return "";
}

const nextConfig: NextConfig = {
  trailingSlash: false,
  async rewrites() {
    const backendUrl = resolveBackendUrl();
    if (!backendUrl) {
      return [];
    }

    return [
      {
        source: "/api/:path*",
        destination: `${backendUrl}/api/:path*`,
      },
    ];
  },
};

export default nextConfig;
