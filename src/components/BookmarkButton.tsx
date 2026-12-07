'use client'

import React from 'react'

export function BookmarkButton({ questionId, initial = false }: { questionId: string; initial?: boolean }) {
  const [bookmarked, setBookmarked] = React.useState(initial)
  const [busy, setBusy] = React.useState(false)
  return (
    <button
      type="button"
      disabled={busy}
      aria-pressed={bookmarked}
      onClick={async () => {
        setBusy(true)
        const res = await fetch('/api/app/bookmarks', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ questionId }),
        })
        if (res.ok) {
          const data = await res.json()
          setBookmarked(data.bookmarked)
        }
        setBusy(false)
      }}
      className="rounded-md bg-white px-2.5 py-1 text-xs ring-1 ring-slate-300 hover:bg-slate-50 disabled:opacity-50"
    >
      {bookmarked ? '★ Bookmarked' : '☆ Bookmark'}
    </button>
  )
}
