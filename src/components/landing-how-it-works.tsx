const STEPS = [
  {
    title: 'Onboarding and exam access',
    body: 'An institute is onboarded by the super admin, who grants it access to exams. An independent teacher is onboarded in the same way, as their own organisation.',
  },
  {
    title: 'Invites and classes',
    body: 'The institute or teacher then invites its people — teachers and students — and assigns students to classes.',
  },
  {
    title: 'Sign in and practise',
    body: 'Students sign in and see only their granted exams: practice, study content, assignments and their own progress.',
  },
]

export function LandingHowItWorks() {
  return (
    <section id="how-it-works" className="border-t border-border bg-card/50 scroll-mt-4">
      <div className="mx-auto w-full max-w-[1200px] px-4 py-12">
        <h2 className="text-2xl font-bold tracking-tight">How it works</h2>
        <p className="mt-3 max-w-3xl text-base text-muted-foreground">
          For institutes: there is no public sign-up. An institute is onboarded by the super admin
          and then invites its people. That is the only way teachers and students get accounts.
        </p>
        <ol className="mt-8 grid gap-3 sm:grid-cols-3">
          {STEPS.map((step, index) => (
            <li key={step.title} className="rounded-xl bg-card p-4 ring-1 ring-border">
              <p className="flex size-8 items-center justify-center rounded-md bg-indigo-600 text-sm font-bold text-white tnum">
                {index + 1}
              </p>
              <h3 className="mt-3 text-base font-semibold">{step.title}</h3>
              <p className="mt-1 text-sm text-muted-foreground">{step.body}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  )
}
