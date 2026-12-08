import { Check } from 'lucide-react'

import { LandingScreenshot } from '@/components/landing-screenshot'

function FeaturePoints({ points }: { points: string[] }) {
  return (
    <ul className="mt-4 space-y-2 text-sm text-muted-foreground">
      {points.map((point) => (
        <li key={point} className="flex gap-2">
          <Check className="mt-0.5 size-4 shrink-0 text-emerald-600" aria-hidden="true" />
          <span>{point}</span>
        </li>
      ))}
    </ul>
  )
}

export function LandingFeatures() {
  return (
    <div className="mx-auto w-full max-w-[1200px] px-4">
      <section className="grid items-center gap-8 border-t border-border py-12 lg:grid-cols-2">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">Practice with server-side marking</h2>
          <p className="mt-3 text-base text-muted-foreground">
            Students practise numeric, multiple-choice and algebraic questions. Every answer is marked
            on the server, so the correct answer is never in the page a student sees before they
            submit.
          </p>
          <FeaturePoints
            points={[
              'Hints one at a time, and a worked solution after submission.',
              'Practice, timed and review sessions, with spaced review for questions answered incorrectly.',
              'A mistake log with a Try again option; an item is resolved after two correct answers.',
              'Some questions have several parts, each with its own answer type, marks, hints and worked solution.',
              'A study library of lectures, notes, quizzes and past papers, published for the exams a student has access to.',
            ]}
          />
        </div>
        <LandingScreenshot
          src="/landing/practice.png"
          alt="A practice question with an answer input, hints and a worked solution after submission"
          caption="A practice question: answer, hints and the worked solution shown after submission."
        />
      </section>

      <section className="grid items-center gap-8 border-t border-border py-12 lg:grid-cols-2">
        <div className="lg:order-2">
          <h2 className="text-2xl font-bold tracking-tight">Teacher insight, at a glance</h2>
          <p className="mt-3 text-base text-muted-foreground">
            Teachers see how each class is doing by topic, and which students need attention — without
            reading through a long list of individual results.
          </p>
          <FeaturePoints
            points={[
              'A class heatmap: students as rows, topics as columns, each cell coloured and labelled by mastery band.',
              'Selecting a cell shows that student\u2019s attempts on that topic.',
              'At-risk flags for students who have been inactive, whose accuracy has fallen, or who have overdue assignments.',
              'Assignments with a due date, and per-student status and score for teachers.',
              'A weekly digest email summarising class activity, at-risk students and overdue assignments.',
            ]}
          />
        </div>
        <div className="lg:order-1">
          <LandingScreenshot
            src="/landing/heatmap.png"
            alt="The teacher class progress view, with students as rows, topics as columns and mastery shown in each cell"
            caption="Class progress: students as rows, topics as columns, mastery in each cell."
          />
        </div>
      </section>

      <section className="grid items-center gap-8 border-t border-border py-12 lg:grid-cols-2">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">Run by your institute</h2>
          <p className="mt-3 text-base text-muted-foreground">
            Institutes and independent teachers invite their own people, assign classes and control
            who can see each exam. Students only ever see the exams their organisation has live
            access to.
          </p>
          <FeaturePoints
            points={[
              'Invite teachers and students one at a time, or students by CSV upload.',
              'Exam-access grants per subject, with a seat limit and start and end dates.',
              'A seats panel showing how many seats are used, counting active students only.',
              'Suspend and reactivate students, resend and revoke invites, and review an audit log of changes.',
              'An overview of organisations, seats and exam access that is nearing its end date.',
            ]}
          />
        </div>
        <LandingScreenshot
          src="/landing/overview.png"
          alt="The super admin overview, showing organisations, seats used and exam access nearing its end date"
          caption="The overview of organisations, seats and exam access."
        />
      </section>
    </div>
  )
}
