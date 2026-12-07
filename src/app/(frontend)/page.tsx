import Link from 'next/link'

export const dynamic = 'force-dynamic'


export default function HomePage() {
  return (
    <main className="mx-auto max-w-3xl px-4 py-16">
      <p className="text-sm font-semibold uppercase tracking-wide text-indigo-600">IB · IGCSE · A-Level Mathematics</p>
      <h1 className="mt-2 text-4xl font-bold tracking-tight">Elite Exam Prep</h1>
      <p className="mt-4 text-lg text-slate-600">
        Practice questions with worked solutions, hints and topic mastery — licensed to institutes and
        independent teachers, who invite their students.
      </p>
      <div className="mt-8 flex flex-wrap gap-3">
        <Link href="/app" className="rounded-md bg-indigo-600 px-4 py-2 text-white hover:bg-indigo-700">Student app</Link>
        <Link href="/portal" className="rounded-md bg-white px-4 py-2 ring-1 ring-slate-300 hover:bg-slate-50">Institute / teacher portal</Link>
        <Link href="/login" className="rounded-md bg-white px-4 py-2 ring-1 ring-slate-300 hover:bg-slate-50">Sign in</Link>
      </div>

      <section className="mt-14">
        <h2 className="text-lg font-semibold">What students get</h2>
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <div className="rounded-lg bg-white p-4 ring-1 ring-slate-200">
            <p className="font-medium">Practice with marking</p>
            <p className="mt-1 text-sm text-slate-600">Numeric, multiple-choice and algebraic questions, marked on the server with hints and worked solutions.</p>
          </div>
          <div className="rounded-lg bg-white p-4 ring-1 ring-slate-200">
            <p className="font-medium">Study library</p>
            <p className="mt-1 text-sm text-slate-600">Lectures, notes, quizzes and past papers published by the Elite Exam Prep team for your exams.</p>
          </div>
          <div className="rounded-lg bg-white p-4 ring-1 ring-slate-200">
            <p className="font-medium">Topic mastery</p>
            <p className="mt-1 text-sm text-slate-600">Recency-weighted mastery per topic, and class progress your teacher can see and export.</p>
          </div>
        </div>
      </section>

      <section className="mt-10">
        <h2 className="text-lg font-semibold">How it works</h2>
        <ol className="mt-3 list-decimal space-y-1 pl-5 text-sm text-slate-600">
          <li>The super admin grants an institute or independent teacher access to an exam.</li>
          <li>The institute or teacher invites students and assigns them to classes.</li>
          <li>Students sign in and see only the exams their organization has access to.</li>
        </ol>
      </section>

      <p className="mt-8 text-sm text-slate-500">
        Students join by invite only. If you were invited, use the link in your email to set a password.
        {/* The super admin panel is deliberately not linked from here: it
            is a separate surface, reachable only by direct URL, and only
            superAdmin accounts may load it. */}
      </p>
    </main>
  )
}
