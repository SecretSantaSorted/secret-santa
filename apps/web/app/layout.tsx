import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "@fontsource-variable/dm-sans/wght.css";
import "@fontsource-variable/fraunces/wght.css";
import "@fontsource-variable/fraunces/wght-italic.css";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "Secret Santa, Solved",
    template: "%s · Secret Santa, Solved",
  },
  description:
    "Organize a private gift exchange for friends and teams. Set a budget, share wishlists and keep surprises intact when plans change.",
  referrer: "no-referrer",
  icons: { icon: "/mail/mark.svg" },
};

export const viewport: Viewport = { themeColor: "#fff8ed" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
