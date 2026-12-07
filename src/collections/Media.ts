import type { CollectionConfig } from 'payload'
import { isSuperAdminReq } from './helpers'

/**
 * Upload collection stored in Cloudinary via
 * @payloadcms/plugin-cloud-storage + the Cloudinary adapter in
 * src/lib/cloudinary-adapter.ts. The adapter injects
 * `cloudinaryPublicId` / `cloudinarySecureUrl` fields and persists
 * them on every upload. When Cloudinary is not configured the plugin
 * is disabled and Payload uses local storage (see payload.config.ts).
 */
export const Media: CollectionConfig = {
  slug: 'media',
  admin: { useAsTitle: 'filename', group: 'Content' },
  upload: {
    mimeTypes: ['image/*', 'application/pdf'],
    // No imageSizes: Cloudinary serves transformed variants on demand
    // via secure_url; keeping sizes off avoids local processing.
  },
  fields: [
    { name: 'alt', type: 'text', admin: { description: 'Alt text for images / description for PDFs.' } },
  ],
  access: {
    read: ({ req }) => Boolean(req.user),
    create: ({ req }) => isSuperAdminReq(req) || req.user?.role === 'orgAdmin',
    update: ({ req }) => isSuperAdminReq(req) || req.user?.role === 'orgAdmin',
    delete: ({ req }) => isSuperAdminReq(req),
  },
}
