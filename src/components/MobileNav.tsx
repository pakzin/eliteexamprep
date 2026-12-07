'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import React from 'react'

/**
 * Sidebar navigation that collapses into a top bar with a menu
 * button below 768px (md). On desktop the full list is always
 * shown; on mobile the button toggles it. The button is 44px
 * tall and labelled for assistive technology.
 */
export function MobileNav({ items }: { items: { href: string; label: string }[] }) {
  const [open, setOpen] = React.useState(false)
  const pathname = usePathname()
  React.useEffect(() => {
    setOpen(false)
  }, [pathname])

  return (
    <div>
      <button
        type="button"
        aria-expanded={open}
        aria-controls="mobile-nav-list"
        onClick={() => setOpen((v) => !v)}
        className="mt-6 flex min-h-[44px] w-full items-center justify-between rounded-md bg-slate-800 px-3 py-2 text-sm font-medium md:hidden"
      >
        Menu
        <span aria-hidden="true">{open ? '▲' : '▼'}</span>
      </button>
      <nav
        id="mobile-nav-list"
        className={`mt-2 gap-1 md:mt-8 md:block md:space-y-1 ${open ? 'block' : 'hidden'}`}
        aria-label="Main navigation"
      >
        {items.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            aria-current={pathname === item.href ? 'page' : undefined}
            className="block min-h-[44px] shrink-0 whitespace-nowrap rounded-md px-3 py-2 text-sm hover:bg-slate-800"
          >
            {item.label}
          </Link>
        ))}
      </nav>
    </div>
  )
}
