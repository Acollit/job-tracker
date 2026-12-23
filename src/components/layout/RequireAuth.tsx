import { Navigate, Outlet, useLocation } from 'react-router'
import { useGetMeQuery } from '../../services/api'
import { normalizeApiError } from '../../lib/errors'
import { PageLoader } from '../ui/Skeleton'
import { ErrorState } from '../ui/ErrorState'

const AUTH_ERROR_STATUSES = new Set([401, 403])

/**
 * Guard защищённых маршрутов: пока сессия проверяется — лоадер, при 401 — на /login
 * с запоминанием исходного адреса, при сетевой ошибке — понятный экран с повтором.
 */
export function RequireAuth() {
  const location = useLocation()
  const { data: user, isError, error, isFetching, refetch } = useGetMeQuery()

  if (user) {
    return <Outlet context={{ user }} />
  }

  if (isError) {
    const normalized = normalizeApiError(error)
    if (AUTH_ERROR_STATUSES.has(normalized.status)) {
      const from = location.pathname + location.search
      return <Navigate to="/login" replace state={{ from: from === '/' ? '/' : from }} />
    }

    return (
      <div className="mx-auto flex min-h-dvh w-full max-w-lg items-center px-4">
        <ErrorState
          title="Не удалось проверить сессию"
          message={normalized.message}
          onRetry={() => void refetch()}
          retrying={isFetching}
        />
      </div>
    )
  }

  return <PageLoader label="Проверяем сессию…" />
}
