import { lazy } from 'react'
import { createBrowserRouter, createMemoryRouter, type InitialEntry, type RouteObject } from 'react-router'
import { AppLayout } from './components/layout/AppLayout'
import { AuthLayout } from './components/layout/AuthLayout'
import { PublicOnly } from './components/layout/PublicOnly'
import { RequireAuth } from './components/layout/RequireAuth'
import NotFoundPage from './pages/NotFoundPage'

// Тяжёлые страницы (дашборд с Recharts, таблицы, форма) грузятся отдельными чанками.
const DashboardPage = lazy(() => import('./pages/DashboardPage'))
const ApplicationsPage = lazy(() => import('./pages/ApplicationsPage'))
const ApplicationNewPage = lazy(() => import('./pages/ApplicationNewPage'))
const ApplicationDetailPage = lazy(() => import('./pages/ApplicationDetailPage'))
const SettingsPage = lazy(() => import('./pages/SettingsPage'))
const VacanciesPage = lazy(() => import('./pages/VacanciesPage'))
const LoginPage = lazy(() => import('./pages/LoginPage'))
const RegisterPage = lazy(() => import('./pages/RegisterPage'))

export const routes: RouteObject[] = [
  {
    element: <PublicOnly />,
    children: [
      {
        element: <AuthLayout />,
        children: [
          { path: 'login', element: <LoginPage /> },
          { path: 'register', element: <RegisterPage /> },
        ],
      },
    ],
  },
  {
    element: <RequireAuth />,
    children: [
      {
        element: <AppLayout />,
        children: [
          { index: true, element: <DashboardPage /> },
          { path: 'applications', element: <ApplicationsPage /> },
          { path: 'applications/new', element: <ApplicationNewPage /> },
          { path: 'applications/:id', element: <ApplicationDetailPage /> },
          { path: 'vacancies', element: <VacanciesPage /> },
          { path: 'settings', element: <SettingsPage /> },
          { path: '*', element: <NotFoundPage /> },
        ],
      },
    ],
  },
]

export const router = createBrowserRouter(routes)

/** Роутер для тестов: тот же набор маршрутов, но в памяти. */
export function createTestRouter(initialEntries: InitialEntry[] = ['/']) {
  return createMemoryRouter(routes, { initialEntries })
}
