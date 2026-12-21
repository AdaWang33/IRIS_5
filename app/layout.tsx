import type { Metadata, Viewport } from "next";
import { Figtree } from "next/font/google";
import "./globals.css";

const figtree = Figtree({ variable: "--font-figtree", subsets: ["latin"], weight: ["400", "600", "800", "900"] });

export const metadata: Metadata = {
  title: "SignChef",
  description: "Cook hands-free with sign language.",
  manifest: "/manifest.webmanifest",
};
export const viewport: Viewport = { themeColor: "#facc15" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={figtree.variable}>
      <body className="min-h-screen font-sans antialiased">{children}</body>
    </html>
  );
}
