import nodemailer from 'nodemailer'

/**
 * Transactional email via Brevo SMTP (smtp-relay.brevo.com:587), used
 * for invites, verification, password reset and access-expiry warnings.
 * Payload's own auth emails use the same transport — see
 * payload.config.ts, which wires @payloadcms/email-nodemailer to it.
 * When Brevo credentials are absent (local dev without email), sending
 * is skipped with a console warning instead of crashing the request;
 * the caller still stores the invite/token so the flow can be tested
 * from the admin panel.
 */
export function brevoTransporter() {
  return nodemailer.createTransport({
    host: 'smtp-relay.brevo.com',
    port: 587,
    secure: false,
    auth: {
      user: process.env.BREVO_SMTP_USER ?? '',
      pass: process.env.BREVO_SMTP_PASS ?? '',
    },
  })
}

export const emailConfigured = (): boolean =>
  Boolean(process.env.BREVO_SMTP_USER && process.env.BREVO_SMTP_PASS && process.env.EMAIL_FROM)

export async function sendEmail(opts: {
  to: string
  subject: string
  html: string
  text?: string
}): Promise<boolean> {
  if (!emailConfigured()) {
    console.warn(`[email] Brevo not configured — skipping email to ${opts.to}: ${opts.subject}`)
    return false
  }
  const transporter = brevoTransporter()
  await transporter.sendMail({
    from: process.env.EMAIL_FROM,
    to: opts.to,
    subject: opts.subject,
    html: opts.html,
    text: opts.text,
  })
  return true
}

export const inviteEmail = (opts: { orgName: string; acceptUrl: string; role: string }): {
  subject: string
  html: string
} => ({
  subject: `You're invited to ${opts.orgName} on Elite Exam Prep`,
  html: `<p>You've been invited to join <strong>${opts.orgName}</strong> on Elite Exam Prep as a ${opts.role}.</p><p><a href="${opts.acceptUrl}">Accept your invite and set a password</a></p><p>This link expires in 7 days.</p>`,
})

export const accessExpiryEmail = (opts: { orgName: string; subject: string; endDate: string }): {
  subject: string
  html: string
} => ({
  subject: `Exam access for ${opts.subject} expires soon`,
  html: `<p>Hi ${opts.orgName},</p><p>Your access to ${opts.subject} expires on ${opts.endDate}. Contact us to renew so your students keep practising without interruption.</p>`,
})
