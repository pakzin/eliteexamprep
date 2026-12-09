import { NextResponse, type NextRequest } from 'next/server'

/**
 * Session-restore proxy (Next.js 16 `proxy.ts` convention).
 *
 * When a signed-out (or never-signed-in) visitor requests a protected
 * /app or /portal page, send them to /login with `?next=` set to the
 * full path they asked for, so sign-in returns them there instead of
 * the section root. The page layouts hardcode `/login?next=/app`
 * (or `/portal`) because a server layout cannot see the pathname;
 * this proxy sees the request URL, so it can preserve it.
 *
 * Presence-only by design: a `payload-token` cookie passes through
 * and the page layouts remain the authorization enforcement points
 * (they validate the session with Payload itself). Sprint 4 tried
 * verifying the JWT here (hand-rolled HS256, unit-proven against
 * hand-signed tokens), but the live probe failed: tokens Payload
 * itself accepts via /api/users/me could not be verified externally
 * with the secret as Next loads it, for a cause that could not be
 * determined without handling the secret value. Verifying here
 * would have bounced every signed-in user to /login, so the change
 * was reverted rather than shipped. Do not re-add verification
 * without a live probe proving a real Payload token passes.
 */
export function proxy(request: NextRequest) {
  const token = request.cookies.get('payload-token')?.value
  if (token) return NextResponse.next()
  const next = `${request.nextUrl.pathname}${request.nextUrl.search}`
  const loginUrl = new URL('/login', request.url)
  loginUrl.searchParams.set('next', next)
  return NextResponse.redirect(loginUrl)
}

export const config = {
  matcher: ['/app/:path*', '/portal/:path*'],
}
