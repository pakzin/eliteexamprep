import { NextResponse } from 'next/server'
import { cloudinaryConfigured } from '@/lib/cloudinary-adapter'
import { emailConfigured } from '@/lib/email'

/**
 * GET /api/app/dev-status — which external services are configured, with
 * no secrets. Lets a developer (or a support conversation) see at a
 * glance what is still local-only and what has been "added later":
 * Neon vs local Postgres, Cloudinary, Brevo. Safe to leave enabled:
 * it reveals only booleans and the public app URL.
 */
export async function GET() {
  const databaseUri = process.env.DATABASE_URI ?? ''
  return NextResponse.json({
    environment: process.env.NODE_ENV ?? 'development',
    appUrl: process.env.APP_URL ?? 'http://localhost:3000',
    database: {
      configured: databaseUri.length > 0,
      // Local Postgres (Docker / localhost) vs a hosted one (Neon).
      kind: /localhost|127\.0\.0\.1|host\.docker\.internal/.test(databaseUri) ? 'local-postgres' : 'hosted-postgres',
    },
    cloudinary: {
      configured: cloudinaryConfigured(),
      fallback: cloudinaryConfigured() ? null : 'local storage (uploads stay on this server)',
    },
    email: {
      configured: emailConfigured(),
      provider: emailConfigured() ? 'brevo-smtp' : null,
      fallback: emailConfigured() ? null : 'console log (invite links printed to the server log; returned by the invite API in development only)',
    },
    githubImport: {
      configured: Boolean(process.env.GITHUB_REPO_URL),
      fallback: 'bundled sample data in data/github/',
    },
  })
}
