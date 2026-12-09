import { describe, expect, it } from 'vitest'
import { activeMainItem, activeSubItem, flattenNavItems, isNavActive, type NavItemLike } from '../src/lib/nav'

const nav: NavItemLike[] = [
  { href: '/app', label: 'Today' },
  {
    href: '/app/study',
    label: 'Learn',
    children: [
      { href: '/app/study', label: 'Study' },
      { href: '/app/library', label: 'Library' },
    ],
  },
  {
    href: '/app/practice/new',
    label: 'Practice',
    activePrefixes: ['/app/practice'],
    children: [
      { href: '/app/practice/new', label: 'New session' },
      { href: '/app/mistakes', label: 'Mistakes' },
    ],
  },
]

describe('isNavActive', () => {
  it('matches section roots exactly, so /app does not swallow every student page', () => {
    expect(isNavActive('/app', '/app')).toBe(true)
    expect(isNavActive('/app/study', '/app')).toBe(false)
    expect(isNavActive('/portal/progress', '/portal')).toBe(false)
  })

  it('matches a page and its detail pages below a section', () => {
    expect(isNavActive('/app/study/abc', '/app/study')).toBe(true)
    expect(isNavActive('/app/study', '/app/study')).toBe(true)
    expect(isNavActive('/app/library', '/app/study')).toBe(false)
  })
})

describe('activeMainItem / activeSubItem', () => {
  it('resolves Learn for study and library pages', () => {
    expect(activeMainItem(nav, '/app/library')?.label).toBe('Learn')
    expect(activeSubItem(activeMainItem(nav, '/app/library'), '/app/library')?.label).toBe('Library')
  })

  it('resolves Practice for session detail pages via activePrefixes', () => {
    expect(activeMainItem(nav, '/app/practice/session-1')?.label).toBe('Practice')
  })

  it('resolves Today only for the dashboard itself', () => {
    expect(activeMainItem(nav, '/app')?.label).toBe('Today')
    expect(activeMainItem(nav, '/app/study')?.label).toBe('Learn')
  })
})

describe('flattenNavItems', () => {
  it('lists mains and sub-options, so search still finds every page', () => {
    expect(flattenNavItems(nav).map((item) => item.label)).toEqual([
      'Today',
      'Learn',
      'Study',
      'Library',
      'Practice',
      'New session',
      'Mistakes',
    ])
  })
})
