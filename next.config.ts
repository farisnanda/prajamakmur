import type { NextConfig } from "next";

const rawBasePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "/prajamakmur";
const basePath = rawBasePath === "/" ? "" : rawBasePath.replace(/\/+$/, "");

if (process.env.AUTH_URL && !process.env.NEXTAUTH_URL) {
  process.env.NEXTAUTH_URL = new URL(
    `${basePath}/api/auth`,
    process.env.AUTH_URL,
  ).toString();
}

const nextConfig: NextConfig = {
  output: "standalone",
  ...(basePath ? { basePath, assetPrefix: basePath } : {}),
  experimental: {
    // Cukup untuk beberapa foto 5 MB dalam satu formulir; 40 MB terlalu longgar.
    serverActions: { bodySizeLimit: "25mb" },
  },
};

export default nextConfig;
