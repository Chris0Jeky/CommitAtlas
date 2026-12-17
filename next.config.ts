import type { NextConfig } from "next";

// The public pages render per request (runtime env, last-good fallback) and must never be held
// by a shared cache. Vinext 1.4 follows Next.js and gives a static-eligible page
// `s-maxage=31536000, stale-while-revalidate` in production; declare the page policy instead of
// inheriting a framework default. API routes keep the policies their handlers set.
const PAGE_CACHE_CONTROL = "no-store, must-revalidate";
const PAGES = ["/", "/studio", "/gallery"] as const;

const nextConfig: NextConfig = {
  async headers() {
    return PAGES.map((source) => ({
      source,
      headers: [{ key: "Cache-Control", value: PAGE_CACHE_CONTROL }],
    }));
  },
};

export default nextConfig;
