import type { Metadata } from "next";
import Script from "next/script";
import "./globals.css";

export const metadata: Metadata = {
  title: "AI Creative Agent",
  description: "Describe a creative goal — the agent generates images, video, audio and 3D.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        {children}
        {/* <model-viewer> web component for inline 3D (glb/gltf) previews */}
        <Script
          type="module"
          src="https://unpkg.com/@google/model-viewer@4.0.0/dist/model-viewer.min.js"
          strategy="afterInteractive"
        />
      </body>
    </html>
  );
}
