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

  // Turbopack HMR, React dev eval stack traces, and dev style injection are incompatible
  // with enforced Trusted Types. Enforce Trusted Types in production builds only.
  if (!isDev) {
    directives.push("require-trusted-types-for 'script'");
    directives.push("trusted-types default nextjs#bundler cargoplan-policy");
  }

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

    if (isDev) {
      headers.push({
        key: "Content-Security-Policy-Report-Only",
        value: "require-trusted-types-for 'script'; trusted-types default nextjs#bundler cargoplan-policy",
      });
    }

    return [
      {
        source: "/(.*)",
        headers,
      },
    ];
  },
};

export default nextConfig;
