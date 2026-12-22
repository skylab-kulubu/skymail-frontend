// Bu dosya skylab-kulubu/skynotify-frontend@793864b70cde src/app/layout.tsx dosyasından uyarlanmıştır.
// Copyright (c) 2026 Enes Genç. MIT Lisansı; tam metin: THIRD_PARTY_NOTICES.md.

import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import { Space_Grotesk, Space_Mono } from "next/font/google";
import { ThemeScript } from "@skylab-kulubu/skylcn-ui";
import { ThemeSync } from "@/components/layout/ThemeSync";
import { VersionSkewReload } from "@/components/layout/VersionSkewReload";
import { Providers } from "./providers";
import "./globals.css";

// skylcn-ui's faces (ADR 0064: the products use Space Grotesk and Space Mono).
const sans = Space_Grotesk({
  variable: "--skylcn-font-sans",
  subsets: ["latin", "latin-ext"],
});

const mono = Space_Mono({
  variable: "--skylcn-font-mono",
  subsets: ["latin", "latin-ext"],
  weight: ["400", "700"],
});

export const metadata: Metadata = {
  title: { default: "SkyMail", template: "%s | SkyMail" },
  description: "SkyMail: YK'nın kulüp adresleri ve info@ kutusu.",
  icons: { icon: "/favicon.ico" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
};

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  // The proxy's nonce (src/proxy.ts): the policy runs only the inline scripts that carry it.
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  return (
    <html lang="tr" className={`${sans.variable} ${mono.variable}`} suppressHydrationWarning>
      <head>
        <ThemeScript nonce={nonce} />
      </head>
      <body className="antialiased">
        <Providers>
          <ThemeSync />
          <VersionSkewReload />
          {children}
        </Providers>
      </body>
    </html>
  );
}
