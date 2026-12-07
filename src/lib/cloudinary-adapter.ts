import { v2 as cloudinary } from 'cloudinary'
import type { Adapter, GeneratedAdapter } from '@payloadcms/plugin-cloud-storage/types'

/**
 * Cloudinary adapter for @payloadcms/plugin-cloud-storage.
 *
 * Payload v3's cloud-storage plugin ships S3/GCS/Azure adapters; there
 * is no first-party Cloudinary adapter, so this adapter implements the
 * plugin's `Adapter` contract against the Cloudinary SDK and stores
 * `public_id` + `secure_url` on the media document (see the `media`
 * collection's `cloudinaryPublicId` / `cloudinarySecureUrl` fields).
 * Uploads go to `elite-exam-prep/<collection>/<filename>`; PDFs
 * (mark schemes) upload as `raw` resources, images as `image`.
 *
 * When Cloudinary env vars are absent the plugin is disabled in
 * payload.config.ts and Payload falls back to local storage, so local
 * development still works.
 */
export function configureCloudinary(): void {
  cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET,
    secure: true,
  })
}

export const cloudinaryConfigured = (): boolean =>
  Boolean(
    process.env.CLOUDINARY_CLOUD_NAME &&
      process.env.CLOUDINARY_API_KEY &&
      process.env.CLOUDINARY_API_SECRET,
  )

function uploadBuffer(buffer: Buffer, opts: { publicId: string; resourceType: 'image' | 'raw' }) {
  return new Promise<{ public_id: string; secure_url: string }>((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      { public_id: opts.publicId, resource_type: opts.resourceType, overwrite: true },
      (error, result) => {
        if (error || !result) reject(error ?? new Error('Cloudinary upload failed'))
        else resolve({ public_id: result.public_id, secure_url: result.secure_url })
      },
    )
    stream.end(buffer)
  })
}

export const cloudinaryAdapter: Adapter = ({ collection }) => {
  const adapter: GeneratedAdapter = {
    name: 'cloudinary',
    fields: [
      { name: 'cloudinaryPublicId', type: 'text', admin: { readOnly: true } },
      { name: 'cloudinarySecureUrl', type: 'text', admin: { readOnly: true } },
    ],
    handleUpload: async ({ data, file, collection: coll, storageFilePath }) => {
      if (!cloudinaryConfigured()) {
        throw new Error('Cloudinary is not configured. Set CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY and CLOUDINARY_API_SECRET.')
      }
      configureCloudinary()
      const isPdf = file.mimeType === 'application/pdf'
      const publicId = `elite-exam-prep/${coll.slug}/${storageFilePath.replace(/\.[^.]+$/, '')}`
      const result = await uploadBuffer(file.buffer, {
        publicId,
        resourceType: isPdf ? 'raw' : 'image',
      })
      // Persist public_id + secure_url on the document for the seed
      // script, the admin panel and any direct Cloudinary use.
      data.cloudinaryPublicId = result.public_id
      data.cloudinarySecureUrl = result.secure_url
      return { url: result.secure_url, cloudinaryPublicId: result.public_id, cloudinarySecureUrl: result.secure_url }
    },
    handleDelete: async ({ doc }) => {
      if (!cloudinaryConfigured()) return
      configureCloudinary()
      const publicId = (doc as { cloudinaryPublicId?: string }).cloudinaryPublicId
      if (publicId) {
        const resourceType = String(doc.filename ?? '').endsWith('.pdf') ? 'raw' : 'image'
        await cloudinary.uploader.destroy(publicId, { resource_type: resourceType }).catch(() => undefined)
      }
    },
    generateURL: ({ data }) => {
      const secureUrl = (data as { cloudinarySecureUrl?: string })?.cloudinarySecureUrl
      if (secureUrl) return secureUrl
      return ''
    },
    staticHandler: async (req, { doc }) => {
      const secureUrl = (doc as unknown as { cloudinarySecureUrl?: string } | undefined)?.cloudinarySecureUrl
      if (secureUrl) return Response.redirect(secureUrl, 302)
      return new Response('File not found', { status: 404 })
    },
  }
  void collection
  return adapter
}
