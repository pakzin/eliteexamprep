import type { Metadata } from 'next'

import { LandingFaq } from '@/components/landing-faq'
import { LandingFeatures } from '@/components/landing-features'
import { LandingFooter } from '@/components/landing-footer'
import { LandingHeader } from '@/components/landing-header'
import { LandingHero } from '@/components/landing-hero'
import { LandingHowItWorks } from '@/components/landing-how-it-works'

export const metadata: Metadata = {
  title: { absolute: 'Elite Exam Prep — IB, IGCSE and A-Level Mathematics' },
  description:
    'Practice questions with worked solutions, hints and topic mastery for IB, IGCSE and A-Level Mathematics, licensed to institutes and independent teachers.',
}

export default function HomePage() {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <LandingHeader />
      <main>
        <LandingHero />
        <LandingFeatures />
        <LandingHowItWorks />
        <LandingFaq />
      </main>
      <LandingFooter />
    </div>
  )
}
