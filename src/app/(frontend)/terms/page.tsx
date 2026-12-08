import type { Metadata } from 'next'

import { LandingFooter } from '@/components/landing-footer'
import { LandingHeader } from '@/components/landing-header'

export const metadata: Metadata = {
  title: 'Terms',
  description: 'The terms for using Elite Exam Prep as an institute, teacher or student.',
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-8">
      <h2 className="text-xl font-semibold">{title}</h2>
      <div className="mt-2 space-y-3 text-sm leading-6 text-muted-foreground">{children}</div>
    </section>
  )
}

export default function TermsPage() {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <LandingHeader />
      <main className="mx-auto w-full max-w-3xl px-4 py-12">
        <h1 className="text-2xl font-bold tracking-tight sm:text-[32px]">Terms</h1>
        <p className="mt-3 text-base text-muted-foreground">
          These terms describe how Elite Exam Prep may be used. The product is an exam-preparation
          platform for IB, IGCSE and A-Level Mathematics, licensed to institutes and independent
          teachers, who invite their students.
        </p>

        <Section title="Who may use the product">
          <p>
            An institute is onboarded by the super admin, who grants it access to exams. An
            independent teacher is onboarded in the same way, as their own organisation. The
            institute or teacher then invites its people — teachers and students — and assigns
            students to classes. There is no public sign-up, and accounts are invite-only.
          </p>
        </Section>

        <Section title="Accounts">
          <p>
            You are responsible for keeping your sign-in details private and for activity under your
            account. If you believe someone else has used your account, tell the teacher or
            institute that invited you. Accounts may be suspended or reactivated by the organisation
            administrator, and an organisation may be suspended by the super admin; in either case
            access to content ends while the suspension lasts.
          </p>
        </Section>

        <Section title="What you may access">
          <p>
            Students may access only the exams covered by a live exam-access grant of their own
            organisation, and only their own attempts, bookmarks, mastery and assignments. Teachers
            may access only the students in their assigned classes. Organisation administrators may
            access only their own organisation. Attempting to reach another organisation&apos;s data
            or to see answer keys before submitting an answer is not permitted.
          </p>
        </Section>

        <Section title="Content">
          <p>
            All content — questions, lectures, notes, quizzes and past papers — is authored and
            published by the super admin. Teachers and organisation administrators do not author or
            publish content. Only published content reaches students, and only through an
            exam-access grant. Content is provided for exam preparation by the students of the
            organisation that holds the grant.
          </p>
        </Section>

        <Section title="Exam access and seats">
          <p>
            Exam access is granted per subject, with a seat limit and start and end dates. Seats
            count active students only. When a grant ends, students lose access to that
            exam&apos;s content and see a message asking them to contact their teacher; their past
            attempts and mastery history are kept.
          </p>
        </Section>

        <Section title="Fair use of practice and marking">
          <p>
            Practice answers are marked on the server. Use practice, timed and review sessions as
            intended: submit your own answers, and do not attempt to interfere with marking,
            mastery calculation or another student&apos;s record.
          </p>
        </Section>

        <Section title="AI hints">
          <p>
            AI hints are off by default. The AI hint and Explain my mistake buttons appear only
            when an AI provider is configured. When they are not configured, the product says AI
            hints are not part of the preview, and AI is never presented as working unless a key is
            configured.
          </p>
        </Section>

        <Section title="Payments and advertising">
          <p>
            The product takes no payments and shows no advertising. There is no in-product purchase
            and no advertising content.
          </p>
        </Section>

        <Section title="Questions">
          <p>
            If you have a question about these terms or about your account, contact the teacher or
            institute that invited you.
          </p>
        </Section>
      </main>
      <LandingFooter />
    </div>
  )
}
