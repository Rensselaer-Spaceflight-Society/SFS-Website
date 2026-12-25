import type { NextConfig } from 'next'

const isProd = process.env.NODE_ENV === 'production'

const basePath = isProd ? '' : ''

const nextConfig: NextConfig = {
  output: 'export',
  // Emit each route as <route>/index.html so Apache serves it when a
  // same-named asset folder exists in public/ (e.g. /rocket)
  trailingSlash: true,
  images: {
    unoptimized: true,
  },
  basePath,
  assetPrefix: basePath ? `${basePath}/` : undefined,
}

export default nextConfig
