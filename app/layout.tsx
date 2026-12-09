import type { Metadata } from "next";
import Script from "next/script";
// OpenUI component styles (agent question/approval forms), before our own CSS.
import "@openuidev/react-ui/styles/index.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "Creative Studio",
  description: "Describe a creative goal — the agent generates images, video, audio and 3D.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    // The app is always dark: use OpenUI's dark theme tokens.
    <html lang="en" data-openui-theme="dark">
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
