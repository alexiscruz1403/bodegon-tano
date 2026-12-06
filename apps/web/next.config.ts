import path from 'node:path';
import type { NextConfig } from 'next';

/**
 * En producción Caddy envía /api/* y /socket.io a NestJS. En desarrollo Next los reenvía a la API local
 * para que front y API compartan origen (y la cookie de refresh funcione igual que en prod).
 */
const apiProxyTarget = process.env.API_PROXY_TARGET ?? 'http://localhost:4000';

/** Dominio público del bucket de R2 (imágenes de la carta). Se fija al construir la imagen. */
const assetsUrl = process.env.NEXT_PUBLIC_ASSETS_URL;

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Build autocontenido para la imagen de Docker (incluye los paquetes del monorepo que usa)
  output: 'standalone',
  outputFileTracingRoot: path.resolve(process.cwd(), '../..'),
  poweredByHeader: false,
  images: {
    remotePatterns: assetsUrl ? [new URL(`${assetsUrl.replace(/\/+$/, '')}/**`)] : [],
  },
  async rewrites() {
    return [
      { source: '/api/:path*', destination: `${apiProxyTarget}/api/:path*` },
      // Socket.IO (polling y el upgrade a WebSocket) sin barra final: ver RealtimeAdapter.
      { source: '/socket.io', destination: `${apiProxyTarget}/socket.io` },
    ];
  },
};

export default nextConfig;
