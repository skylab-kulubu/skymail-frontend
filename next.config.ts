// Bu dosya skylab-kulubu/skynotify-frontend@793864b70cde next.config.ts dosyasından uyarlanmıştır.
// Copyright (c) 2026 Enes Genç. MIT Lisansı; tam metin: THIRD_PARTY_NOTICES.md.

import type { NextConfig } from "next";

/**
 * skynotify-frontend's and Account Center's headers. Strict-Transport-Security
 * is the edge's to send for every host. The Content-Security-Policy is the
 * proxy's (src/proxy.ts): it needs a nonce per response.
 */
const securityHeaders = [
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  { key: "Cross-Origin-Resource-Policy", value: "same-origin" },
  { key: "Referrer-Policy", value: "same-origin" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
];

const nextConfig: NextConfig = {
  // The image runs `node server.js` from the standalone output; every setting
  // that differs between sandbox and production is read from the process
  // environment at request time, so one image serves both.
  output: "standalone",
  // Names the build (release.yml passes the commit SHA as a Docker build
  // argument): during a start-first deploy a page from one build reloads
  // instead of mixing two builds' chunks and action IDs.
  deploymentId: process.env.SKYMAIL_BUILD_ID || undefined,
  poweredByHeader: false,
  // `page.dev.tsx` is a page under `next dev` only: the mail parts' preview
  // (src/app/onizleme) never reaches a production build.
  pageExtensions: process.env.NODE_ENV === "development" ? ["dev.tsx", "tsx", "ts"] : ["tsx", "ts"],
  experimental: {
    // skylcn-ui's entry re-exports every component; import only the ones a page uses.
    optimizePackageImports: ["@skylab-kulubu/skylcn-ui"],
    // The proxy (src/proxy.ts) buffers a request's body for the route behind it
    // and silently cuts it past this: a send (POST /api/mail/v1/me/messages)
    // carries up to 25 MB of attachments (src/lib/send.ts MAX_SEND_REQUEST_BYTES).
    proxyClientMaxBodySize: "32mb",
  },
  // The workspace above this repo holds other lockfiles; pin the root.
  outputFileTracingRoot: process.cwd(),
  turbopack: { root: process.cwd() },
  // `next dev` would otherwise write AGENTS.md and CLAUDE.md into the repo on every start.
  agentRules: false,
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
