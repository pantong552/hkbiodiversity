import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  env: {
    NEXT_PUBLIC_APP_BUILD_TIME: new Date().toISOString(),
  },
  async rewrites() {
    return [
      {
        source: '/herbarium-api/:path*',
        destination: 'https://herbarium.gov.hk/plantdb/:path*',
      },
      {
        source: '/bgis-api/:path*',
        destination: 'https://bih.gov.hk/BGIS/API/:path*',
      },
      {
        source: '/hkbih-database/:path*',
        destination: 'https://bih.gov.hk/database/:path*',
      },
      {
        source: '/ebird-api/:path*',
        destination: 'https://ebird.org/:path*',
      },
      {
        source: '/inat-s3/:path*',
        destination: 'https://inaturalist-open-data.s3.amazonaws.com/:path*',
      },
      {
        source: '/inat-static/:path*',
        destination: 'https://static.inaturalist.org/:path*',
      },
      {
        source: '/inat-uploads/:path*',
        destination: 'https://uploads.inaturalist.org/:path*',
      },
      {
        source: '/cloudinary/:path*',
        destination: 'https://res.cloudinary.com/:path*',
      },
      {
        source: '/plantnet-img/:path*',
        destination: 'https://my-plantnet.s3.amazonaws.com/:path*',
      },
      {
        source: '/plantnet-bs/:path*',
        destination: 'https://bs.plantnet.org/:path*',
      },
      {
        source: '/freeimage-host/:path*',
        destination: 'https://i.freeimage.host/:path*',
      },
    ];
  },
  async headers() {
    return [
      {
        source: '/data/conservation-layers/simplified-5m/compressed/:path*',
        headers: [
          {
            key: 'Content-Type',
            value: 'application/geo+json; charset=utf-8',
          },
          {
            key: 'Content-Encoding',
            value: 'br',
          },
          {
            key: 'Cache-Control',
            value: 'public, max-age=86400',
          },
        ],
      },
      {
        source: '/cloudinary/:path*',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=31536000, s-maxage=31536000, immutable',
          },
          {
            key: 'Vary',
            value: 'Accept-Encoding',
          },
        ],
      },
      {
        source: '/inat-s3/:path*',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=31536000, s-maxage=31536000, immutable',
          },
        ],
      },
      {
        source: '/inat-static/:path*',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=31536000, s-maxage=31536000, immutable',
          },
        ],
      },
      {
        source: '/inat-uploads/:path*',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=31536000, s-maxage=31536000, immutable',
          },
        ],
      },
      {
        source: '/plantnet-img/:path*',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=31536000, s-maxage=31536000, immutable',
          },
        ],
      },
      {
        source: '/plantnet-bs/:path*',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=31536000, s-maxage=31536000, immutable',
          },
        ],
      },
      {
        source: '/freeimage-host/:path*',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=31536000, s-maxage=31536000, immutable',
          },
        ],
      },
      {
        source: '/logo/:path*',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=31536000, immutable',
          },
        ],
      },
      {
        source: '/site.webmanifest',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=86400, must-revalidate',
          },
        ],
      },
      {
        source: '/sw.js',
        headers: [
          {
            key: 'Cache-Control',
            value: 'no-cache, no-store, must-revalidate',
          },
        ],
      },
    ];
  },
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'images.unsplash.com',
      },
      {
        protocol: 'https',
        hostname: 'res.cloudinary.com',
      },
      {
        protocol: 'https',
        hostname: 'picsum.photos',
      },
      {
        protocol: 'https',
        hostname: 'lh3.googleusercontent.com',
      },
      {
        protocol: 'https',
        hostname: 'inaturalist-open-data.s3.amazonaws.com',
      },
      {
        protocol: 'https',
        hostname: '*.inaturalist.org',
      },
      {
        protocol: 'https',
        hostname: 'bih.gov.hk',
        pathname: '/Multimedia/multimedia-dataset/**',
      },
    ],
    localPatterns: [
      {
        pathname: '/images/partners/hkbih.webp',
        search: '',
      },
      {
        pathname: '/images/partners/HKherbarium_logo.webp',
        search: '',
      },
      {
        pathname: '/images/partners/iucn-red-list.webp',
        search: '',
      },
      {
        pathname: '/images/partners/col_logo.webp',
        search: '',
      },
      {
        pathname: '/images/partners/powo_logo.webp',
        search: '',
      },
      {
        pathname: '/api/image/transform',
        search: '',
      },
    ],
  },
};

export default nextConfig;
