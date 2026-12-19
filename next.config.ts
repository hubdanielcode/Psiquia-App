import path from "path";
import type { NextConfig } from "next";

const securityHeaders = [
  {
    key: "Content-Security-Policy",
    value: [
      "default-src 'self'",
      "base-uri 'self'",
      "form-action 'self'",
      "frame-ancestors 'none'",
      "object-src 'none'",
      "img-src 'self' data: blob: https://lh3.googleusercontent.com",
      "font-src 'self' data:",
      "style-src 'self' 'unsafe-inline'",
      `script-src 'self' 'unsafe-inline'${process.env.NODE_ENV !== "production" ? " 'unsafe-eval'" : ""} https://accounts.google.com`,
      "connect-src 'self' https://accounts.google.com https://oauth2.googleapis.com https://www.googleapis.com https://api.stripe.com https://graph.facebook.com https://api.resend.com https://generativelanguage.googleapis.com",
      "frame-src 'self' https://accounts.google.com https://js.stripe.com https://hooks.stripe.com",
      "worker-src 'self' blob:",
      "manifest-src 'self'",
      "upgrade-insecure-requests",
    ].join("; "),
  },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(self), geolocation=(), payment=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin-allow-popups" },
];

const nextConfig: NextConfig = {
  outputFileTracingRoot: path.join(__dirname),
  serverExternalPackages: ["pg", "@prisma/adapter-pg", "bcryptjs", "stripe", "@google/genai"],
  experimental: {
    serverActions: {
      bodySizeLimit: "6mb",
    },
  },
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "lh3.googleusercontent.com",
      },
    ],
  },
  async rewrites() {
    if (process.env.MAINTENANCE_MODE?.trim().toLowerCase() !== "true") {
      return [];
    }
    return {
      beforeFiles: [
        {
          source: "/((?!manutencao|_next|icons|manifest\\.webmanifest|favicon\\.ico|sw\\.js).*)",
          destination: "/manutencao",
        },
      ],
    };
  },
  async redirects() {
    return [
      { source: "/psychologists", destination: "/psicologos", permanent: true },
      { source: "/book/:slug", destination: "/agendar/:slug", permanent: true },
      { source: "/documents/:token", destination: "/documentos/:token", permanent: true },
      { source: "/dashboard", destination: "/painel", permanent: true },
      { source: "/appointments", destination: "/consultas", permanent: true },
      { source: "/patients", destination: "/pacientes", permanent: true },
      { source: "/profile", destination: "/perfil", permanent: true },
      { source: "/billing", destination: "/planos", permanent: true },
      { source: "/integrations", destination: "/integracoes", permanent: true },
      { source: "/marketing", destination: "/divulgacao", permanent: true },
      { source: "/auth", destination: "/entrar", permanent: true },
      { source: "/sign-in", destination: "/entrar", permanent: true },
      { source: "/sign-up", destination: "/entrar?modo=cadastro", permanent: true },
      { source: "/recover-password", destination: "/recuperar-senha", permanent: true },
      { source: "/verify-email", destination: "/verificar-email", permanent: true },
      { source: "/terms", destination: "/termos", permanent: true },
      { source: "/privacy", destination: "/privacidade", permanent: true },
      { source: "/refund", destination: "/reembolso", permanent: true },
    ];
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: securityHeaders,
      },
    ];
  },
};

export default nextConfig;
