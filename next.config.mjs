import path from "node:path";
import { fileURLToPath } from "node:url";

/** @type {import('next').NextConfig} */
const nextConfig = {
  // Optional separate build folder (e.g. NEXT_DIST_DIR=.next-test) so a test build
  // never overwrites the .next folder of a running dev server.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  outputFileTracingRoot: path.dirname(fileURLToPath(import.meta.url)),
  // Keep the fal SDK as a plain Node dependency on the server (never bundled for the browser).
  serverExternalPackages: ["@fal-ai/client"],
  experimental: {
    serverActions: { bodySizeLimit: "100mb" },
  },
  images: { unoptimized: true },
};
export default nextConfig;
