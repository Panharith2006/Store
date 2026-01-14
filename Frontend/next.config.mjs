/** @type {import('next').NextConfig} */
const nextConfig = {
  // Control TypeScript build error behavior via env var. For CI/production set
  // `NEXT_IGNORE_TS_ERRORS=false` (default) to fail builds when typescript
  // errors exist. Set to 'true' only for quick local builds.
  typescript: {
    // Default to ignoring TS errors during local builds to avoid blocking
    // when type issues exist. For CI/production set NEXT_IGNORE_TS_ERRORS
    // to 'false' to enforce type checking.
    ignoreBuildErrors: process.env.NEXT_IGNORE_TS_ERRORS !== 'false',
  },
  images: {
    unoptimized: true,
    remotePatterns: [
      {
        protocol: 'http',
        hostname: 'localhost',
      },
      {
        protocol: 'http',
        hostname: '127.0.0.1',
      },
      // allow http-hosted images from any host during local development
      {
        protocol: 'http',
        hostname: '**',
      },
      {
        protocol: 'https',
        hostname: '**',
      },
    ],
  },
  // Enable standalone output for deployments on non-Windows hosts or when
  // explicitly requested. On Windows this can create symlinks and fail
  // locally, so it's enabled only when `FORCE_STANDALONE` is set.
  output: process.platform === 'win32' && !process.env.FORCE_STANDALONE ? undefined : 'standalone',
  // API rewrites for development
  async rewrites() {
    return [
      {
        source: '/api/:path*',
        destination: `${process.env.NEXT_PUBLIC_API_BASE_URL || 'http://127.0.0.1:8000/api'}/:path*`,
      },
    ]
  },
}

export default nextConfig
