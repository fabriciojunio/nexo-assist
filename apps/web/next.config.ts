import type { NextConfig } from 'next';

const config: NextConfig = {
  poweredByHeader: false,
  reactStrictMode: true,
  transpilePackages: ['@nexo/agent', '@nexo/core', '@nexo/database', '@nexo/telemetry', '@nexo/tickets'],
  serverExternalPackages: ['@mastra/core', 'pg', 'prom-client'],
  // Arquivo estático não passa pelo proxy, então recebe aqui o que vale para tudo.
  headers: () =>
    Promise.resolve([
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Referrer-Policy', value: 'same-origin' },
          { key: 'Cross-Origin-Resource-Policy', value: 'same-origin' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=(), usb=()' },
        ],
      },
    ]),
  // O notebook de desenvolvimento tem pouca memória livre.
  experimental: { cpus: 2 },
};

export default config;
