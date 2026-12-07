/**
 * Verify external services from env vars — `npm run verify:services`.
 *
 * Checks, each printed as PASS / FAIL / SKIPPED (not configured):
 *  1. Neon / Postgres: connect through Payload and read one row.
 *  2. Cloudinary: upload a tiny test image and delete it again.
 *  3. Brevo: send a test email to the address passed with --email.
 *
 * Exit code is 0 only when no configured service FAILED. A skipped
 * service is not a pass — do not claim a service works unless this
 * script printed PASS for it.
 *
 * Usage:
 *   npx tsx scripts/verify-services.ts [--email you@example.com]
 */
import '../scripts/load-env'
import { v2 as cloudinary } from 'cloudinary'
import { getPayload } from 'payload'
import config from '../payload.config'
import { emailConfigured, sendEmail } from '../src/lib/email'

type Status = 'PASS' | 'FAIL' | 'SKIPPED'

function report(name: string, status: Status, detail: string): void {
  console.log(`[${status}] ${name}: ${detail}`)
}

async function main(): Promise<number> {
  const args = process.argv.slice(2)
  const emailIdx = args.indexOf('--email')
  const testEmail = emailIdx >= 0 ? args[emailIdx + 1] : undefined
  let failed = false

  // 1. Database (Neon in production, local Postgres in development).
  try {
    const payload = await getPayload({ config })
    await payload.find({ collection: 'organizations', limit: 1, depth: 0, overrideAccess: true })
    report('Database (DATABASE_URI)', 'PASS', 'Connected and read the organizations collection.')
  } catch (e) {
    failed = true
    report('Database (DATABASE_URI)', 'FAIL', e instanceof Error ? e.message : String(e))
  }

  // 2. Cloudinary.
  const cloudConfigured = Boolean(
    process.env.CLOUDINARY_CLOUD_NAME && process.env.CLOUDINARY_API_KEY && process.env.CLOUDINARY_API_SECRET,
  )
  if (!cloudConfigured) {
    report('Cloudinary', 'SKIPPED', 'CLOUDINARY_* vars are not set; uploads fall back to local disk.')
  } else {
    try {
      cloudinary.config({
        cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
        api_key: process.env.CLOUDINARY_API_KEY,
        api_secret: process.env.CLOUDINARY_API_SECRET,
      })
      // 1x1 transparent PNG.
      const png = Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
        'base64',
      )
      const uploaded = await new Promise<{ public_id: string }>((resolve, reject) => {
        const stream = cloudinary.uploader.upload_stream(
          { folder: 'elite-exam-prep/verify-services', resource_type: 'image' },
          (err, result) => (err ? reject(err) : resolve(result as { public_id: string })),
        )
        stream.end(png)
      })
      await cloudinary.uploader.destroy(uploaded.public_id)
      report('Cloudinary', 'PASS', `Uploaded and deleted test file ${uploaded.public_id}.`)
    } catch (e) {
      failed = true
      report('Cloudinary', 'FAIL', e instanceof Error ? e.message : String(e))
    }
  }

  // 3. Brevo.
  if (!emailConfigured()) {
    report('Brevo', 'SKIPPED', 'BREVO_SMTP_USER / BREVO_SMTP_PASS / EMAIL_FROM are not set; emails are logged, not sent.')
  } else if (!testEmail) {
    report('Brevo', 'SKIPPED', 'Configured, but no --email address was given, so no test email was sent.')
  } else {
    try {
      const sent = await sendEmail({
        to: testEmail,
        subject: 'Elite Exam Prep — service verification',
        html: '<p>This is a test email from the Elite Exam Prep service verification script.</p>',
      })
      if (sent) {
        report('Brevo', 'PASS', `Test email sent to ${testEmail}.`)
      } else {
        failed = true
        report('Brevo', 'FAIL', 'sendEmail returned false.')
      }
    } catch (e) {
      failed = true
      report('Brevo', 'FAIL', e instanceof Error ? e.message : String(e))
    }
  }

  console.log(failed ? '\nResult: one or more configured services FAILED.' : '\nResult: no configured service failed.')
  return failed ? 1 : 0
}

main()
  .then((code) => process.exit(code))
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e)
    process.exit(1)
  })
