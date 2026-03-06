import { useState } from 'react'
import {
  Beaker,
  BookOpen,
  ChevronRight,
  Droplets,
  FlaskConical,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Package,
  ShoppingCart,
  Sun,
  X,
  Zap,
} from 'lucide-react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { toast } from 'sonner'

import { useAuth } from '@/contexts/auth-context'
import { useTheme } from '@/contexts/theme-context'
import { logError } from '@/lib/logger'

const navItems = [
  { to: '/', icon: LayoutDashboard, label: 'Dashboard' },
  { to: '/inventory', icon: Package, label: 'Inventory' },
  { to: '/recipes', icon: BookOpen, label: 'Recipes' },
  { to: '/brew', icon: FlaskConical, label: 'Brew Day' },
  { to: '/yeast-bank', icon: Beaker, label: 'Yeast Bank' },
  { to: '/water-chem', icon: Droplets, label: 'Water & Chem' },
  { to: '/cart', icon: ShoppingCart, label: 'Shopping Cart' },
] as const

export function AppShell() {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const { theme, toggleTheme } = useTheme()
  const { signOut, user } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()

  const currentPage = navItems.find((item) => item.to === location.pathname)?.label ?? 'BrewerOS'

  const handleLogout = async () => {
    try {
      await signOut()
      toast.success('Logged out successfully.')
      navigate('/login', { replace: true })
    } catch (error) {
      logError(error, {
        feature: 'auth-logout',
        details: { route: location.pathname },
      })
      toast.error('Logout failed. Try again.')
    }
  }

  return (
    <div className="flex min-h-screen bg-background">
      <aside className="fixed z-30 hidden h-full w-64 shrink-0 flex-col border-r border-border bg-card lg:flex">
        <div className="flex items-center gap-3 border-b border-border px-6 py-5">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-teal-500 to-sky-600 shadow-sm">
            <Zap size={16} className="text-white" />
          </div>
          <div>
            <span className="text-foreground" style={{ fontSize: '1rem', fontWeight: 600, letterSpacing: '-0.02em' }}>
              BrewerOS
            </span>
            <div className="text-muted-foreground" style={{ fontSize: '0.7rem' }}>
              Brewing Management
            </div>
          </div>
        </div>

        <nav className="flex-1 space-y-0.5 overflow-y-auto px-3 py-4">
          {navItems.map(({ to, icon: Icon, label }) => (
            <NavLink
              key={to}
              to={to}
              end={to === '/'}
              className={({ isActive }) =>
                `group flex items-center gap-3 rounded-xl px-3 py-2.5 transition-all ${
                  isActive
                    ? 'bg-teal-500/10 text-teal-600 dark:text-teal-400'
                    : 'text-muted-foreground hover:bg-accent hover:text-foreground'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  <Icon size={18} className={isActive ? 'text-teal-500' : 'text-muted-foreground group-hover:text-foreground'} />
                  <span style={{ fontSize: '0.875rem', fontWeight: isActive ? 500 : 400 }}>{label}</span>
                  {isActive && <ChevronRight size={14} className="ml-auto text-teal-500" />}
                </>
              )}
            </NavLink>
          ))}
        </nav>

        <div className="space-y-0.5 border-t border-border px-3 py-4">
          <div className="rounded-xl bg-muted/60 px-3 py-2.5">
            <p className="truncate text-foreground" style={{ fontSize: '0.82rem', fontWeight: 500 }}>
              {user?.displayName ?? 'Brewer'}
            </p>
            <p className="truncate text-muted-foreground" style={{ fontSize: '0.72rem' }}>
              {user?.email ?? 'No email'}
            </p>
          </div>
          <button
            onClick={toggleTheme}
            className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-muted-foreground transition-all hover:bg-accent hover:text-foreground"
          >
            {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
            <span style={{ fontSize: '0.875rem' }}>{theme === 'dark' ? 'Light Mode' : 'Dark Mode'}</span>
          </button>
          <button
            onClick={handleLogout}
            className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-muted-foreground transition-all hover:bg-accent hover:text-foreground"
          >
            <LogOut size={18} />
            <span style={{ fontSize: '0.875rem' }}>Logout</span>
          </button>
        </div>
      </aside>

      <div className="fixed left-0 right-0 top-0 z-40 flex h-14 items-center justify-between border-b border-border bg-card px-4 lg:hidden">
        <div className="flex items-center gap-2">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-gradient-to-br from-teal-500 to-sky-600">
            <Zap size={14} className="text-white" />
          </div>
          <span className="text-foreground" style={{ fontWeight: 600, fontSize: '0.95rem' }}>
            {currentPage}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={toggleTheme} className="rounded-lg p-2 text-muted-foreground transition-colors hover:bg-accent">
            {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
          </button>
          <button
            onClick={() => setMobileMenuOpen((open) => !open)}
            className="rounded-lg p-2 text-muted-foreground transition-colors hover:bg-accent"
          >
            {mobileMenuOpen ? <X size={20} /> : <Menu size={20} />}
          </button>
        </div>
      </div>

      {mobileMenuOpen && <div className="fixed inset-0 z-50 bg-black/50 lg:hidden" onClick={() => setMobileMenuOpen(false)} />}

      <div
        className={`fixed right-0 top-0 z-50 h-full w-72 transform border-l border-border bg-card transition-transform duration-300 lg:hidden ${
          mobileMenuOpen ? 'translate-x-0' : 'translate-x-full'
        }`}
      >
        <div className="flex items-center justify-between border-b border-border px-5 py-4">
          <span style={{ fontWeight: 600 }}>Navigation</span>
          <button onClick={() => setMobileMenuOpen(false)} className="rounded-lg p-1.5 hover:bg-accent">
            <X size={18} />
          </button>
        </div>
        <nav className="space-y-0.5 p-3">
          {navItems.map(({ to, icon: Icon, label }) => (
            <NavLink
              key={to}
              to={to}
              end={to === '/'}
              onClick={() => setMobileMenuOpen(false)}
              className={({ isActive }) =>
                `flex items-center gap-3 rounded-xl px-3 py-3 transition-all ${
                  isActive
                    ? 'bg-teal-500/10 text-teal-600 dark:text-teal-400'
                    : 'text-muted-foreground hover:bg-accent hover:text-foreground'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  <Icon size={20} className={isActive ? 'text-teal-500' : 'text-muted-foreground'} />
                  <span style={{ fontWeight: isActive ? 500 : 400 }}>{label}</span>
                </>
              )}
            </NavLink>
          ))}
          <button
            onClick={handleLogout}
            className="mt-2 flex w-full items-center gap-3 rounded-xl px-3 py-3 text-muted-foreground transition-all hover:bg-accent hover:text-foreground"
          >
            <LogOut size={20} />
            <span style={{ fontWeight: 500 }}>Logout</span>
          </button>
        </nav>
      </div>

      <main className="min-h-screen flex-1 lg:ml-64">
        <div className="h-14 lg:hidden" />

        <div className="fixed bottom-0 left-0 right-0 z-30 flex items-center justify-around border-t border-border bg-card px-1 py-2 lg:hidden">
          {navItems.slice(0, 6).map(({ to, icon: Icon, label }) => (
            <NavLink
              key={to}
              to={to}
              end={to === '/'}
              className={({ isActive }) =>
                `flex min-w-[52px] flex-col items-center gap-0.5 rounded-xl px-2 py-1.5 transition-all ${
                  isActive ? 'text-teal-500' : 'text-muted-foreground'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  <Icon size={20} strokeWidth={isActive ? 2.5 : 1.8} />
                  <span style={{ fontSize: '0.6rem', fontWeight: isActive ? 600 : 400 }}>{label.split(' ')[0]}</span>
                </>
              )}
            </NavLink>
          ))}
        </div>

        <div className="pb-20 lg:pb-0">
          <Outlet />
        </div>
      </main>
    </div>
  )
}
