const FAQS = [
  {
    question: 'How do students join?',
    answer:
      'Students join by invite only. Their institute or teacher sends an invite by email, and the student follows the link in that email to set a password. There is no public sign-up form.',
  },
  {
    question: 'Who writes the content?',
    answer:
      'The super admin authors and publishes all content — questions, lectures, notes, quizzes and past papers. Teachers and organisation administrators do not author or publish content. Content reaches students only through an exam-access grant, and students only see published content.',
  },
  {
    question: 'Which exams does it cover?',
    answer:
      'IB, IGCSE and A-Level Mathematics. A student sees only the subjects covered by a live exam-access grant of their own organisation.',
  },
  {
    question: 'What do teachers see?',
    answer:
      'Teachers see the students in their own classes: progress, attempts, topic mastery, assignments and at-risk flags. Organisation administrators see the whole organisation. Nobody sees another organisation\u2019s students.',
  },
  {
    question: 'What happens when exam access expires?',
    answer:
      'When a grant ends, students lose access to that exam\u2019s content and see a message asking them to contact their teacher. Their past attempts and mastery history are kept.',
  },
  {
    question: 'Are AI hints available?',
    answer:
      'AI hints are off by default. The AI hint and Explain my mistake buttons appear only when an AI provider is configured. Otherwise the app says AI hints are not part of the preview, and AI is never presented as working unless a key is configured.',
  },
]

export function LandingFaq() {
  return (
    <section className="mx-auto w-full max-w-[1200px] px-4 py-12" aria-labelledby="faq-heading">
      <h2 id="faq-heading" className="text-2xl font-bold tracking-tight">
        Frequently asked questions
      </h2>
      <div className="mt-8 grid gap-8 sm:grid-cols-2">
        {FAQS.map((faq) => (
          <div key={faq.question}>
            <h3 className="text-base font-semibold">{faq.question}</h3>
            <p className="mt-1 text-sm text-muted-foreground">{faq.answer}</p>
          </div>
        ))}
      </div>
    </section>
  )
}
