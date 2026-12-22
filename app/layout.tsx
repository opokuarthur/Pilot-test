import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import Weather from "@/components/Weather";
import "@fontsource/gfs-neohellenic/400.css";
import "@fontsource/gfs-neohellenic/700.css";
import "@fontsource/imperial-script/400.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "ARISTÉRA (ΑΡΙΣΤΕΙΑ)",
  description: "ARISTÉRA. Defined by distinction.",
  icons: { icon: "/emblem.svg" },
};
export const viewport: Viewport = {
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#0b0b0c" },
  ],
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <Weather>{children}</Weather>
      </body>
    </html>
  );
}
