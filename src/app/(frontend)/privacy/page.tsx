import type { Metadata } from 'next'

import { LandingFooter } from '@/components/landing-footer'
import { LandingHeader } from '@/components/landing-header'

export const metadata: Metadata = {
  title: 'Privacy',
  description:
    'How Elite Exam Prep handles accounts, roles, content and data for institutes, teachers and students.',
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-8">
      <h2 className="text-xl font-semibold">{title}</h2>
      <div className="mt-2 space-y-3 text-sm leading-6 text-muted-foreground">{children}</div>
    </section>
  )
}

export default function PrivacyPage() {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <LandingHeader />
      <main className="mx-auto w-full max-w-3xl px-4 py-12">
        <h1 className="text-2xl font-bold tracking-tight sm:text-[32px]">Privacy</h1>
        <p className="mt-3 text-base text-muted-foreground">
          Elite Exam Prep is an exam-preparation platform for IB, IGCSE and A-Level Mathematics,
          licensed to institutes and independent teachers. This page describes, in plain wording,
          what data the product handles and who can see it. It describes only what the product
          actually does.
        </p>

        <Section title="Accounts and invites">
          <p>
            Accounts are invite-only. There is no public sign-up. An institute or teacher invites a
            person by email, and the invited person follows the link in that email to set a
            password. Invite links expire.
          </p>
          <p>
            An account holds the name and email address given when the person is invited, their role,
            and the organisation they belong to. Students also have a class assignment and, where
            they have set one, an exam date on their profile.
          </p>
        </Section>

        <Section title="Roles and what each role can see">
          <p>Access is controlled on the server, not only in the interface:</p>
          <ul className="list-disc space-y-2 pl-5">
            <li>
              <strong className="text-foreground">Super admin.</strong> Manages all content,
              organisations and exam-access grants, and can see everything in the product.
            </li>
            <li>
              <strong className="text-foreground">Organisation administrator.</strong> Manages one
              organisation: its teachers, classes, students, invites and settings. Sees only that
              organisation.
            </li>
            <li>
              <strong className="text-foreground">Teacher.</strong> Belongs to an institute and
              manages assigned classes. Sees only the students in those classes, and their progress
              and attempts. A teacher can add a private note about a student; that note is visible
              only to teachers and organisation administrators in the same organisation.
            </li>
            <li>
              <strong className="text-foreground">Student.</strong> Belongs to one organisation and
              sees only their own attempts, bookmarks, mastery and assignments, and only the
              content covered by a live exam-access grant of their organisation. A student never
              sees another student&apos;s work, another organisation&apos;s data, or answer keys
              before submitting an answer.
            </li>
          </ul>
          <p>
            An independent teacher is an organisation administrator of their own organisation and is
            also its only teacher.
          </p>
        </Section>

        <Section title="Content">
          <p>
            All questions, lectures, notes, quizzes and past papers are authored and published by
            the super admin. Teachers and organisation administrators do not author or publish
            content. Content reaches students only through an exam-access grant, and students only
            ever see published content.
          </p>
        </Section>

        <Section title="Learning data">
          <p>
            The product records practice and quiz attempts, topic mastery calculated from those
            attempts, bookmarks, study completions, practice sessions, mistake-log entries,
            assignments and their status, and audit entries recording grant, invite, user, class,
            organisation and content-publishing events. Teachers and organisation administrators use
            attempts and mastery to see how students in their classes are progressing.
          </p>
        </Section>

        <Section title="Where data is stored">
          <p>
            Data is stored in a PostgreSQL database. Uploaded files, such as question images and
            organisation logos, go to Cloudinary when Cloudinary is configured; otherwise they are
            stored on local disk, which is the development fallback.
          </p>
        </Section>

        <Section title="Email">
          <p>
            Email is used for invites, email verification, password resets and exam-access expiry
            warnings. Email is sent through Brevo SMTP when Brevo is configured; otherwise sending
            is skipped and the attempt is logged, so the product still runs in development without
            an email account.
          </p>
        </Section>

        <Section title="When access ends">
          <p>
            Exam access is granted per subject, with a start date and an end date and a seat limit.
            When a grant ends, or an organisation is suspended, students lose access to that
            content and see a message asking them to contact their teacher. Their history —
            attempts and mastery — is kept.
          </p>
        </Section>

        <Section title="What this product does not do">
          <p>
            The product takes no payments and shows no advertising. AI hints are off by default: the
            AI hint and Explain my mistake buttons appear only when an AI provider is configured,
            and AI is never presented as working unless a key is configured.
          </p>
        </Section>

        <Section title="Questions about your account">
          <p>
            If you have a question about your account or your data, contact the teacher or institute
            that invited you.
          </p>
        </Section>
      </main>
      <LandingFooter />
    </div>
  )
}
