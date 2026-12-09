/**
 * Grouped navigation: the shell shows only main tabs, and the active
 * main tab's sub-options appear as a secondary tab bar. Every page
 * stays reachable by its own href, and the Cmd/Ctrl+K palette lists
 * sub-options too, so grouping never hides a destination.
 */

export interface NavItemLike {
  href: string
  label: string
  children?: NavItemLike[]
  /** Extra path prefixes that count as this item (e.g. detail pages under a section root). */
  activePrefixes?: string[]
}

/** Exact for the section roots (/app, /portal); prefix match below them. */
export function isNavActive(pathname: string, href: string): boolean {
  if (href === '/app' || href === '/portal') return pathname === href
  return pathname === href || pathname.startsWith(`${href}/`)
}

export function navItemMatches(item: NavItemLike, pathname: string): boolean {
  if (isNavActive(pathname, item.href)) return true
  if (item.activePrefixes?.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`))) return true
  return item.children?.some((child) => navItemMatches(child, pathname)) ?? false
}

/** The main tab whose section the current page belongs to, if any. */
export function activeMainItem<T extends NavItemLike>(nav: readonly T[], pathname: string): T | undefined {
  return nav.find((item) => navItemMatches(item, pathname))
}

/** The sub-option that matches the current page, within the active main tab. */
export function activeSubItem<T extends NavItemLike>(main: T | undefined, pathname: string): NavItemLike | undefined {
  return main?.children?.find((child) => navItemMatches(child, pathname))
}

/** Main tabs plus every sub-option, for search palettes and sitemaps. */
export function flattenNavItems<T extends NavItemLike>(nav: readonly T[]): NavItemLike[] {
  return nav.flatMap((item) => [item, ...(item.children ?? [])])
}
