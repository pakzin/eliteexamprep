import type { Metadata } from 'next'
import { Inter } from 'next/font/google'
import '../globals.css'
import { THEME_BOOT_SCRIPT, ThemeProvider } from '@/components/ThemeProvider'
import { Toaster } from '@/components/ui/sonner'

export const dynamic = 'force-dynamic'

const inter = Inter({ subsets: ['latin'], variable: '--font-inter', display: 'swap' })

export const metadata: Metadata = {
  metadataBase: new URL(process.env.APP_URL ?? 'http://localhost:3000'),
  title: {
    template: '%s | Elite Exam Prep',
    default: 'Elite Exam Prep — IB, IGCSE and A-Level Mathematics',
  },
  description: 'Exam preparation for IB, IGCSE and A-Level Mathematics.',
  openGraph: {
    title: 'Elite Exam Prep — IB, IGCSE and A-Level Mathematics',
    description: 'Exam preparation for IB, IGCSE and A-Level Mathematics.',
    images: [{ url: '/og.png', width: 1200, height: 630, alt: 'Elite Exam Prep — student Today screen' }],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Elite Exam Prep — IB, IGCSE and A-Level Mathematics',
    description: 'Exam preparation for IB, IGCSE and A-Level Mathematics.',
    images: ['/og.png'],
  },
}

export default function FrontendLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={inter.variable} suppressHydrationWarning>
      <body>
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT_SCRIPT }} />
        <ThemeProvider>
          {children}
          <Toaster />
        </ThemeProvider>
      </body>
    </html>
  )
}
