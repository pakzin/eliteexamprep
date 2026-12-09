'use client'

import * as React from 'react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import {
  Bell,
  BookOpen,
  Bookmark,
  Bot,
  CalendarDays,
  ChartColumn,
  ChevronRight,
  ClipboardList,
  GraduationCap,
  Home,
  LayoutDashboard,
  Menu,
  NotebookPen,
  PanelLeft,
  Search,
  Settings,
  Sparkles,
  User,
  Users,
} from 'lucide-react'

import { ThemeToggle } from '@/components/ThemeToggle'
import { Avatar, AvatarFallback, initialsOf } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'
import { activeMainItem, activeSubItem, navItemMatches, type NavItemLike } from '@/lib/nav'

export type ShellNavItem = {
  href: string
  label: string
  icon: ShellIcon
  children?: ShellNavItem[]
  activePrefixes?: string[]
}
export type ShellIcon =
  | 'home'
  | 'practice'
  | 'library'
  | 'mistakes'
  | 'bookmarks'
  | 'profile'
  | 'attention'
  | 'classes'
  | 'students'
  | 'assignments'
  | 'teachers'
  | 'invites'
  | 'content'
  | 'settings'
  | 'progress'
  | 'audit'
  | 'study'
  | 'tutor'

const ICONS: Record<ShellIcon, React.ComponentType<{ className?: string }>> = {
  home: Home,
  practice: NotebookPen,
  library: BookOpen,
  mistakes: Sparkles,
  bookmarks: Bookmark,
  profile: User,
  attention: LayoutDashboard,
  classes: GraduationCap,
  students: Users,
  assignments: ClipboardList,
  teachers: Users,
  invites: CalendarDays,
  content: BookOpen,
  settings: Settings,
  progress: ChartColumn,
  audit: ClipboardList,
  study: BookOpen,
  tutor: Bot,
}

export type ShellNotification = { id: string; title: string; detail: string; href: string }
export type PaletteItem = { id: string; label: string; href: string; group: string; keywords?: string }

export function AppShell({
  nav,
  bottomNav,
  variant,
  orgName,
  orgSubtitle,
  logoUrl,
  userName,
  userEmail,
  notifications,
  paletteItems,
  profileHref,
  children,
}: {
  nav: ShellNavItem[]
  bottomNav: ShellNavItem[]
  variant: 'student' | 'portal'
  orgName: string
  orgSubtitle: string
  logoUrl?: string | null
  userName: string
  userEmail: string
  notifications: ShellNotification[]
  paletteItems: PaletteItem[]
  profileHref: string
  children: React.ReactNode
}) {
  const pathname = usePathname()
  const router = useRouter()
  const [collapsed, setCollapsed] = React.useState(false)
  const [paletteOpen, setPaletteOpen] = React.useState(false)
  const [sheetOpen, setSheetOpen] = React.useState(false)

  React.useEffect(() => {
    try {
      setCollapsed(window.localStorage.getItem('eep-sidebar') === 'collapsed')
    } catch {
      /* storage unavailable */
    }
  }, [])

  const toggleCollapsed = React.useCallback(() => {
    setCollapsed((prev) => {
      const next = !prev
      try {
        window.localStorage.setItem('eep-sidebar', next ? 'collapsed' : 'open')
      } catch {
        /* storage unavailable */
      }
      return next
    })
  }, [])

  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setPaletteOpen((v) => !v)
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])

  // Only main tabs are shown in the sidebar, sheet and bottom bar. The
  // active main tab's sub-options appear in the secondary tab bar
  // under the header (see below), so nothing is hidden, just staged.
  const activeMain = activeMainItem(nav, pathname)
  const activeSub = activeSubItem(activeMain, pathname)

  const navList = (onNavigate?: () => void) => (
    <nav aria-label="Main navigation" className="flex flex-col gap-1">
      {nav.map((item) => {
        const Icon = ICONS[item.icon]
        const active = navItemMatches(item as NavItemLike, pathname)
        const link = (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? 'page' : undefined}
            onClick={onNavigate}
            className={cn(
              'flex min-h-11 items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
              active
                ? 'bg-primary text-primary-foreground'
                : 'text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground',
              collapsed && 'justify-center px-0',
            )}
          >
            <Icon className="size-4 shrink-0" aria-hidden="true" />
            {!collapsed && <span className="truncate">{item.label}</span>}
            {!collapsed && item.children && item.children.length > 0 && (
              <ChevronRight className="text-sidebar-foreground/50 ml-auto size-4 shrink-0" aria-hidden="true" />
            )}
          </Link>
        )
        if (collapsed) {
          return (
            <Tooltip key={item.href} delayDuration={0}>
              <TooltipTrigger asChild>{link}</TooltipTrigger>
              <TooltipContent side="right">{item.label}</TooltipContent>
            </Tooltip>
          )
        }
        return link
      })}
    </nav>
  )

  return (
    <TooltipProvider>
      <div className="flex min-h-screen">
        {/* Left sidebar (desktop) */}
        <aside
          className={cn(
            'bg-sidebar text-sidebar-foreground sticky top-0 hidden h-screen shrink-0 flex-col border-r border-sidebar-border px-3 py-4 md:flex',
            collapsed ? 'w-16' : 'w-60',
          )}
        >
          <div className={cn('flex items-center gap-3 px-1', collapsed && 'justify-center')}>
            {logoUrl ? (
              <img src={logoUrl} alt="" className="h-10 w-10 shrink-0 rounded-lg bg-white object-contain" />
            ) : (
              <div className="bg-primary text-primary-foreground flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-base font-bold">
                E
              </div>
            )}
            {!collapsed && (
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold leading-tight">{orgName}</p>
                <p className="text-sidebar-foreground/70 truncate text-xs">{orgSubtitle}</p>
              </div>
            )}
          </div>
          <div className="mt-6 flex-1 overflow-y-auto">{navList()}</div>
          <div className="mt-4 flex flex-col gap-2">
            {!collapsed && (
              <p className="text-sidebar-foreground/70 px-1 text-xs">
                Signed in as {userName} ({userEmail})
              </p>
            )}
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={toggleCollapsed}
              className="text-sidebar-foreground/80 hover:text-sidebar-accent-foreground justify-start"
              aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            >
              <PanelLeft className="size-4" aria-hidden="true" />
              {!collapsed && <span>Collapse</span>}
            </Button>
          </div>
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          {/* Top bar */}
          <header className="bg-background/80 sticky top-0 z-40 border-b backdrop-blur">
            <div className="mx-auto flex h-14 w-full max-w-[1200px] items-center gap-2 px-4 md:px-6">
              {variant === 'portal' && (
                <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
                  <SheetTrigger asChild>
                    <Button type="button" variant="ghost" size="icon" className="md:hidden" aria-label="Open menu">
                      <Menu className="size-5" aria-hidden="true" />
                    </Button>
                  </SheetTrigger>
                  <SheetContent side="left" className="bg-sidebar text-sidebar-foreground w-72">
                    <SheetHeader>
                      <SheetTitle className="text-sidebar-foreground text-left">{orgName}</SheetTitle>
                    </SheetHeader>
                    <div className="px-4 pb-4">{navList(() => setSheetOpen(false))}</div>
                  </SheetContent>
                </Sheet>
              )}
              <span className="truncate text-sm font-semibold md:hidden">{orgName}</span>
              <div className="flex-1" />
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="text-muted-foreground hidden gap-2 sm:inline-flex"
                onClick={() => setPaletteOpen(true)}
              >
                <Search className="size-4" aria-hidden="true" />
                Search…
                <kbd className="bg-muted pointer-events-none flex h-5 items-center gap-1 rounded border px-1.5 font-mono text-[10px] font-medium opacity-100">
                  ⌘K
                </kbd>
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="sm:hidden"
                onClick={() => setPaletteOpen(true)}
                aria-label="Search"
              >
                <Search className="size-5" aria-hidden="true" />
              </Button>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button type="button" variant="ghost" size="icon" aria-label={`Notifications, ${notifications.length} unread`}>
                    <span className="relative">
                      <Bell className="size-5" aria-hidden="true" />
                      {notifications.length > 0 && (
                        <span className="bg-destructive absolute -top-1 -right-1 flex size-4 items-center justify-center rounded-full text-[10px] font-bold text-white tnum">
                          {notifications.length > 9 ? '9+' : notifications.length}
                        </span>
                      )}
                    </span>
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-80">
                  <DropdownMenuLabel>Notifications</DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  {notifications.length === 0 ? (
                    <p className="text-muted-foreground px-2 py-3 text-sm">Nothing needs your attention.</p>
                  ) : (
                    notifications.map((n) => (
                      <DropdownMenuItem key={n.id} asChild>
                        <Link href={n.href} className="flex flex-col items-start gap-0.5">
                          <span className="font-medium">{n.title}</span>
                          <span className="text-muted-foreground text-xs">{n.detail}</span>
                        </Link>
                      </DropdownMenuItem>
                    ))
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
              <ThemeToggle />
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button type="button" variant="ghost" className="gap-2 px-2" aria-label="User menu">
                    <Avatar className="size-8">
                      <AvatarFallback>{initialsOf(userName)}</AvatarFallback>
                    </Avatar>
                    <span className="hidden max-w-32 truncate text-sm font-medium lg:inline">{userName}</span>
                    <ChevronRight className="size-4 opacity-50" aria-hidden="true" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-56">
                  <DropdownMenuLabel>
                    <span className="block truncate">{userName}</span>
                    <span className="text-muted-foreground block truncate text-xs font-normal">{userEmail}</span>
                  </DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem asChild>
                    <Link href={profileHref}>Profile</Link>
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onClick={async () => {
                      await fetch('/api/users/logout', { method: 'POST' }).catch(() => undefined)
                      router.push('/login')
                      router.refresh()
                    }}
                  >
                    Sign out
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </header>

          {/* Secondary tab bar: only the active main tab's sub-options. */}
          {activeMain && activeMain.children && activeMain.children.length > 0 && (
            <nav
              aria-label={`${activeMain.label} sections`}
              className="bg-background/80 sticky top-14 z-30 border-b backdrop-blur"
            >
              <div className="mx-auto flex w-full max-w-[1200px] gap-1 overflow-x-auto px-4 py-2 md:px-6">
                {activeMain.children.map((child) => {
                  const childActive = activeSub?.href === child.href
                  return (
                    <Link
                      key={child.href}
                      href={child.href}
                      aria-current={childActive ? 'page' : undefined}
                      className={cn(
                        'shrink-0 rounded-full px-3 py-1.5 text-sm font-medium transition-colors',
                        childActive
                          ? 'bg-primary text-primary-foreground'
                          : 'text-muted-foreground hover:bg-accent hover:text-accent-foreground',
                      )}
                    >
                      {child.label}
                    </Link>
                  )
                })}
              </div>
            </nav>
          )}

          {/* Page content */}
          <main className="mx-auto w-full max-w-[1200px] flex-1 px-4 py-6 pb-24 md:px-6 md:py-8 md:pb-8">{children}</main>
        </div>
      </div>

      {/* Bottom tab bar (students, below 768px) */}
      {variant === 'student' && (
        <nav
          aria-label="Student sections"
          className="bg-background fixed inset-x-0 bottom-0 z-40 border-t md:hidden"
        >
          <ul className="grid" style={{ gridTemplateColumns: `repeat(${bottomNav.length}, minmax(0, 1fr))` }}>
            {bottomNav.map((item) => {
              const Icon = ICONS[item.icon]
              const active = navItemMatches(item as NavItemLike, pathname)
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    aria-current={active ? 'page' : undefined}
                    className={cn(
                      'flex min-h-14 flex-col items-center justify-center gap-0.5 text-[11px] font-medium',
                      active ? 'text-primary' : 'text-muted-foreground',
                    )}
                  >
                    <Icon className="size-5" aria-hidden="true" />
                    {item.label}
                  </Link>
                </li>
              )
            })}
          </ul>
        </nav>
      )}

      {/* Cmd+K palette */}
      <CommandDialog open={paletteOpen} onOpenChange={setPaletteOpen}>
        <CommandInput placeholder="Search topics, students, pages…" />
        <CommandList>
          <CommandEmpty>No results.</CommandEmpty>
          {(['Navigation', 'Topics', 'People', 'Classes'] as const).map((group) => {
            const items = paletteItems.filter((i) => i.group === group)
            if (items.length === 0) return null
            return (
              <CommandGroup key={group} heading={group}>
                {items.map((item) => (
                  <CommandItem
                    key={item.id}
                    value={`${item.label} ${item.keywords ?? ''}`}
                    onSelect={() => {
                      setPaletteOpen(false)
                      router.push(item.href)
                    }}
                  >
                    {item.label}
                  </CommandItem>
                ))}
              </CommandGroup>
            )
          })}
        </CommandList>
      </CommandDialog>
    </TooltipProvider>
  )
}
