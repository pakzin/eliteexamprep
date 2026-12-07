import type { Metadata } from 'next'
import '../globals.css'

export const dynamic = 'force-dynamic'


export const metadata: Metadata = {
  title: 'Elite Exam Prep',
  description: 'Exam preparation for IB, IGCSE and A-Level Mathematics.',
}

export default function FrontendLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  )
}
