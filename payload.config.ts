import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { postgresAdapter } from '@payloadcms/db-postgres'
import { nodemailerAdapter } from '@payloadcms/email-nodemailer'
import { cloudStoragePlugin } from '@payloadcms/plugin-cloud-storage'
import { lexicalEditor } from '@payloadcms/richtext-lexical'
import { buildConfig } from 'payload'
import sharp from 'sharp'
import { AiRequests, Assignments } from './src/collections/Assignments'
import { Classes } from './src/collections/Classes'
import { Boards, Papers, Qualifications, Subjects, Topics } from './src/collections/Curriculum'
import { ExamAccess } from './src/collections/ExamAccess'
import { Invites } from './src/collections/Invites'
import { Attempts, Bookmarks, TopicPerformance } from './src/collections/Learning'
import { Media } from './src/collections/Media'
import { AuditLogs, RateLimits } from './src/collections/Ops'
import { Organizations } from './src/collections/Organizations'
import { PracticeSessions, ReviewItems } from './src/collections/Practice'
import { Questions } from './src/collections/Questions'
import { Completions, LearningContents, Lectures, QuizAttempts } from './src/collections/StudyContent'
import { Users } from './src/collections/Users'
import { PastPapers } from './src/collections/PastPapers'
import { cloudinaryAdapter, cloudinaryConfigured } from './src/lib/cloudinary-adapter'

const filename = fileURLToPath(import.meta.url)
const dirname = path.dirname(filename)

export default buildConfig({
  admin: {
    user: Users.slug,
    importMap: { baseDir: path.resolve(dirname) },
    meta: { titleSuffix: '· Elite Exam Prep' },
    // Initials avatar (no external gravatar image to break) and the
    // overview as the default landing page for super admins.
    avatar: { Component: '@/components/admin/AdminAvatar' },
    components: {
      graphics: {
        Icon: '@/components/admin/AdminIcon',
        Logo: '@/components/admin/AdminLogo',
      },
      views: {
        dashboard: {
          Component: '@/components/admin/OverviewView',
        },
        overview: {
          Component: '@/components/admin/OverviewView',
          path: '/overview',
        },
        importLearningContent: {
          Component: '@/components/admin/ImportLearningContent',
          path: '/import-learning-content',
        },
        importQuestions: {
          Component: '@/components/admin/ImportQuestions',
          path: '/import',
        },
        ocrImport: {
          Component: '@/components/admin/OcrImport',
          path: '/ocr',
        },
        createOrganization: {
          Component: '@/components/admin/org-wizard-view',
          path: '/create-organization',
        },
        contentPreview: {
          Component: '@/components/admin/content-preview',
          path: '/content-preview',
        },
      },
    },
  },
  collections: [
    Users,
    Organizations,
    ExamAccess,
    Classes,
    Invites,
    Qualifications,
    Boards,
    Subjects,
    Topics,
    Papers,
    PastPapers,
    Media,
    Questions,
    Lectures,
    LearningContents,
    Bookmarks,
    Attempts,
    TopicPerformance,
    QuizAttempts,
    Completions,
    PracticeSessions,
    ReviewItems,
    Assignments,
    AuditLogs,
    RateLimits,
    AiRequests,
  ],
  editor: lexicalEditor(),
  secret: process.env.PAYLOAD_SECRET ?? 'dev-secret-change-me',
  // Explicit origin for CORS/CSRF + absolute URLs in emails. APP_URL is
  // already a required env var; without this, Payload warns that the
  // request origin is not in the allowlist (seen in local seed runs).
  serverURL: process.env.APP_URL ?? 'http://localhost:3000',
  typescript: { outputFile: path.resolve(dirname, 'src/payload-types.ts') },
  db: postgresAdapter({
    pool: { connectionString: process.env.DATABASE_URI ?? '' },
    // UUID ids keep every id a string everywhere (URLs, JWTs, the
    // seed script and the frontend), instead of Postgres serials.
    idType: 'uuid',
  }),
  sharp,
  // Brevo SMTP is only wired up when credentials are present. Without
  // them the app still starts (auth emails are skipped/logged by the
  // invite route); with them, Payload's verification/reset emails and
  // the invite route share the same transport.
  email:
    process.env.BREVO_SMTP_USER && process.env.BREVO_SMTP_PASS
      ? nodemailerAdapter({
          defaultFromName: 'Elite Exam Prep',
          defaultFromAddress: process.env.EMAIL_FROM ?? 'noreply@example.com',
          transportOptions: {
            host: 'smtp-relay.brevo.com',
            port: 587,
            secure: false,
            auth: {
              user: process.env.BREVO_SMTP_USER,
              pass: process.env.BREVO_SMTP_PASS,
            },
          },
        })
      : undefined,
  plugins: [
    cloudStoragePlugin({
      enabled: cloudinaryConfigured(),
      collections: {
        media: {
          adapter: cloudinaryAdapter,
          disableLocalStorage: true,
        },
      },
    }),
  ],
})
