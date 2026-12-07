'use client'

import { useAuth } from '@payloadcms/ui'

/**
 * Admin header avatar: the user's initials, so there is never a
 * broken external (gravatar) image in the header.
 */
export default function AdminAvatar() {
  const { user } = useAuth()
  const label = (user as { name?: string; email?: string } | null)?.name ?? user?.email ?? '?'
  const initials = label
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join('')
  return (
    <span
      aria-label={label}
      title={label}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        width: 32,
        height: 32,
        borderRadius: '50%',
        background: '#4f46e5',
        color: '#fff',
        fontSize: 13,
        fontWeight: 700,
      }}
    >
      {initials}
    </span>
  )
}
