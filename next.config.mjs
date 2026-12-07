import { withPayload } from '@payloadcms/next/withPayload'

/** @type {import('next').NextConfig} */
const nextConfig = {
  // KaTeX fonts / Cloudinary images are served from their own origins;
  // allow remote images from Cloudinary so org logos render with next/image
  // if a page opts into it (plain <img> is used elsewhere).
  images: {
    remotePatterns: [{ hostname: 'res.cloudinary.com', protocol: 'https' }],
  },
  reactCompiler: false,
}

export default withPayload(nextConfig)
