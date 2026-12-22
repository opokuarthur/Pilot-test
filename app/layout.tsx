import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "@fontsource/gfs-neohellenic/400.css";
import "@fontsource/gfs-neohellenic/700.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "ARISTÉRA (ΑΡΙΣΤΕΙΑ)",
  description: "ARISTÉRA. Defined by distinction.",
  icons: { icon: "/emblem.svg" },
};
export const viewport: Viewport = { themeColor: "#260b16", viewportFit: "cover" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
