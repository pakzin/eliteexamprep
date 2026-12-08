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
 * This is an optimistic presence check only: it looks for the
 * Payload JWT cookie (`payload-token`, default `payload` prefix —
 * no cookiePrefix override exists in the config, verified live via
 * the Set-Cookie header). An expired-but-present token still falls
 * through to the layout redirect, which sends the user to
 * `/login?next=/app` (or `/portal`). The layouts and the LoginForm
 * remain the authorization enforcement points — the proxy never
 * grants access.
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
