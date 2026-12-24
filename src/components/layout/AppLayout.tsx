import { Suspense } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router'
import {
  Briefcase,
  LayoutDashboard,
  ListChecks,
  LogOut,
  Plus,
  PlusCircle,
  Settings,
  Sparkles,
  type LucideIcon,
} from 'lucide-react'
import { useLogoutMutation } from '../../services/api'
import { useToast } from '../../app/hooks'
import { initials } from '../../lib/format'
import { cx } from '../../lib/cx'
import { useAuthUser } from './authContext'
import { BrandLink } from './Brand'
import { PageLoader } from '../ui/Skeleton'
import { buttonClasses } from '../ui/buttonStyles'

interface NavItem {
  to: string
  label: string
  mobileLabel?: string
  icon: LucideIcon
  end: boolean
}

const navItems: NavItem[] = [
  { to: '/', label: 'Дашборд', icon: LayoutDashboard, end: true },
  { to: '/applications', label: 'Отклики', icon: ListChecks, end: false },
  { to: '/vacancies', label: 'Вакансии hh.ru', mobileLabel: 'hh.ru', icon: Briefcase, end: false },
  { to: '/settings', label: 'Настройки', icon: Settings, end: false },
]

function DesktopNavLink({ item }: { item: NavItem }) {
  const Icon = item.icon
  return (
    <NavLink
      to={item.to}
      end={item.end}
      className={({ isActive }) =>
        cx(
          'inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
          isActive ? 'bg-indigo-50 text-indigo-700' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900',
        )
      }
    >
      <Icon className="size-4" aria-hidden="true" />
      {item.label}
    </NavLink>
  )
}

function MobileTab({ item }: { item: NavItem }) {
  const Icon = item.icon
  return (
    <NavLink
      to={item.to}
      end={item.end}
      className={({ isActive }) =>
        cx(
          'flex min-w-0 flex-col items-center justify-center gap-1 rounded-lg px-1 py-1.5 text-[11px] font-medium whitespace-nowrap transition-colors',
          isActive ? 'text-indigo-700' : 'text-slate-500 hover:text-slate-800',
        )
      }
    >
      <Icon className="size-5" aria-hidden="true" />
      {item.mobileLabel ?? item.label}
    </NavLink>
  )
}

export function AppLayout() {
  const user = useAuthUser()
  const { pathname } = useLocation()
  const notify = useToast().notify
  const [logout, { isLoading: loggingOut }] = useLogoutMutation()

  const handleLogout = async () => {
    try {
      await logout().unwrap()
      notify('info', 'Вы вышли из аккаунта')
    } catch {
      // Сессия уже могла истечь — клиент всё равно сбрасывает состояние и уходит на /login.
      notify('info', 'Вы вышли из аккаунта')
    }
  }

  return (
    <div className="flex min-h-dvh flex-col bg-slate-50">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-lg focus:bg-indigo-600 focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-white"
      >
        Перейти к содержимому
      </a>

      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/90 backdrop-blur supports-[backdrop-filter]:bg-white/75">
        <div className="mx-auto flex h-16 w-full max-w-7xl items-center gap-4 px-4 sm:px-6 lg:px-8">
          <NavLink to="/" aria-label="Отклики — на главную" className="rounded-lg">
            <BrandLink />
          </NavLink>

          <nav aria-label="Основная навигация" className="ml-4 hidden items-center gap-1 lg:flex">
            {navItems.map((item) => (
              <DesktopNavLink key={item.to} item={item} />
            ))}
          </nav>

          <div className="ml-auto flex items-center gap-2 sm:gap-3">
            <div className="hidden lg:block">
              <NavLink to="/applications/new" className={buttonClasses({ size: 'sm' })}>
                <Plus className="size-4" aria-hidden="true" />
                Добавить отклик
              </NavLink>
            </div>

            <div className="flex items-center gap-2 border-l border-slate-200 pl-2 sm:pl-3">
              <span
                className="flex size-9 items-center justify-center rounded-full bg-indigo-100 text-xs font-semibold text-indigo-700"
                title={user.email}
                aria-hidden="true"
              >
                {initials(user.name, user.email)}
              </span>
              <span className="hidden max-w-32 truncate text-sm font-medium text-slate-700 lg:block">
                {user.name || user.email}
              </span>
              <button
                type="button"
                onClick={() => void handleLogout()}
                disabled={loggingOut}
                aria-label="Выйти из аккаунта"
                title="Выйти из аккаунта"
                className="inline-flex size-9 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 disabled:opacity-50"
              >
                <LogOut className="size-[18px]" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      </header>

      {user.isDemo && (
        <div className="border-b border-indigo-100 bg-indigo-50/70">
          <div className="mx-auto flex w-full max-w-7xl flex-wrap items-center gap-x-2 gap-y-1 px-4 py-2 text-xs leading-relaxed text-indigo-900 sm:px-6 sm:text-[13px] lg:px-8">
            <Sparkles className="size-4 shrink-0 text-indigo-600" aria-hidden="true" />
            <p className="min-w-0 flex-1">
              <span className="font-semibold">Демо-аккаунт.</span> Данные синтетические и общие для всех
              посетителей — экспериментируйте без страха, их можно сбросить.
            </p>
            <NavLink
              to="/settings"
              className="font-medium text-indigo-700 underline decoration-indigo-300 underline-offset-2 hover:text-indigo-900"
            >
              Сбросить демо-данные
            </NavLink>
          </div>
        </div>
      )}

      <main id="main" className="mx-auto w-full max-w-7xl flex-1 px-4 pt-6 pb-28 sm:px-6 lg:px-8 lg:pt-8 lg:pb-12">
        <Suspense fallback={<PageLoader />}>
          <Outlet context={{ user }} />
        </Suspense>
      </main>

      <nav
        aria-label="Мобильная навигация"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden"
      >
        <div className="mx-auto grid max-w-lg grid-cols-5 items-center px-2.5 py-1.5">
          <MobileTab item={navItems[0]} />
          <MobileTab item={navItems[1]} />
          <NavLink
            to="/applications/new"
            className={({ isActive }) =>
              cx(
                'flex flex-col items-center justify-center gap-1 rounded-lg px-2 py-1.5 text-[11px] font-medium transition-colors',
                isActive || pathname === '/applications/new'
                  ? 'text-indigo-700'
                  : 'text-slate-500 hover:text-slate-800',
              )
            }
          >
            <span className="flex size-9 items-center justify-center rounded-full bg-indigo-600 text-white shadow-sm shadow-indigo-600/30">
              <PlusCircle className="size-5" aria-hidden="true" />
            </span>
            Добавить
          </NavLink>
          <MobileTab item={navItems[2]} />
          <MobileTab item={navItems[3]} />
        </div>
      </nav>
    </div>
  )
}
