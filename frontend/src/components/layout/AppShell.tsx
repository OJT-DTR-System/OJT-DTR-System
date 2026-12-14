import { useState } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import { Header } from '@/components/layout/Header'
import type { NavItem } from '@/components/layout/navItems'
import { Sidebar } from '@/components/layout/Sidebar'

interface AppShellProps {
  navItems: NavItem[]
}

export function AppShell({ navItems }: AppShellProps) {
  const [mobileOpen, setMobileOpen] = useState(false)
  const { pathname } = useLocation()
  const isFullWidthPage = pathname.startsWith('/admin/holidays')

  return (
    <div className="flex min-h-screen bg-background text-foreground">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-primary focus:px-3 focus:py-2 focus:text-xs focus:font-medium focus:text-primary-foreground focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2"
      >
        Skip to main content
      </a>
      <Sidebar
        items={navItems}
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
        defaultCollapsed={isFullWidthPage}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <Header onOpenMobileMenu={() => setMobileOpen(true)} />
        <main
          id="main-content"
          tabIndex={-1}
          className={
            isFullWidthPage
              ? 'w-full flex-1 px-4 py-6 outline-none sm:px-6'
              : 'mx-auto w-full max-w-6xl flex-1 px-5 py-6 outline-none sm:px-8 sm:py-7'
          }
        >
          <Outlet />
        </main>
      </div>
    </div>
  )
}
