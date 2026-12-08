'use client'

import React from 'react'
import { Bookmark, BookmarkCheck } from 'lucide-react'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'

/** Optimistic bookmark toggle: flips immediately, reverts + toasts on failure. */
export function BookmarkButton({ questionId, initial = false }: { questionId: string; initial?: boolean }) {
  const [bookmarked, setBookmarked] = React.useState(initial)
  const [busy, setBusy] = React.useState(false)
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      disabled={busy}
      aria-pressed={bookmarked}
      onClick={async () => {
        const previous = bookmarked
        setBookmarked(!previous)
        setBusy(true)
        try {
          const res = await fetch('/api/app/bookmarks', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ questionId }),
          })
          if (!res.ok) throw new Error('bookmark failed')
          const data = await res.json()
          setBookmarked(data.bookmarked)
          toast.success(data.bookmarked ? 'Bookmarked.' : 'Bookmark removed.')
        } catch {
          setBookmarked(previous)
          toast.error('Could not save the bookmark. Please try again.')
        } finally {
          setBusy(false)
        }
      }}
    >
      {bookmarked ? <BookmarkCheck aria-hidden="true" /> : <Bookmark aria-hidden="true" />}
      {bookmarked ? 'Bookmarked' : 'Bookmark'}
    </Button>
  )
}
