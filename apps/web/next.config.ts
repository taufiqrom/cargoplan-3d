import type { NextConfig } from "next";

function buildCsp(isDev: boolean): string {
  const directives = [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ];

  // Keep Trusted Types in report-only mode until Next.js Turbopack and React
  // dynamic chunk/HTML sinks satisfy registered policies in production.
  return directives.join("; ");
}

const allowedDevOrigins = [
  "127.0.0.1",
  ...(process.env.ALLOWED_DEV_ORIGINS ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean),
];

const nextConfig: NextConfig = {
  output: "standalone",
  poweredByHeader: false,
  allowedDevOrigins,
  async headers() {
    const isDev = process.env.NODE_ENV !== "production";
    const headers = [
      { key: "Content-Security-Policy", value: buildCsp(isDev) },
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "X-Frame-Options", value: "DENY" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      {
        key: "Permissions-Policy",
        value: "camera=(), microphone=(), geolocation=()",
      },
    ];

    headers.push({
      key: "Content-Security-Policy-Report-Only",
      value: "require-trusted-types-for 'script'; trusted-types default nextjs#bundler cargoplan-policy",
    });

    return [
      {
        source: "/(.*)",
        headers,
      },
    ];
  },
};

export default nextConfig;
