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
      <Sidebar
        items={navItems}
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
        defaultCollapsed={isFullWidthPage}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <Header onOpenMobileMenu={() => setMobileOpen(true)} />
        <main
          className={
            isFullWidthPage
              ? 'w-full flex-1 px-4 py-6 sm:px-6'
              : 'mx-auto w-full max-w-6xl flex-1 px-5 py-6 sm:px-8 sm:py-7'
          }
        >
          <Outlet />
        </main>
      </div>
    </div>
  )
}
