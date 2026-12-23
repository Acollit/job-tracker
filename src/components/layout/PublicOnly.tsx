import { Navigate, Outlet, useLocation } from 'react-router'
import { useGetMeQuery } from '../../services/api'

/**
 * Маршруты входа и регистрации: авторизованного пользователя сразу уводим внутрь приложения.
 */
export function PublicOnly() {
  const { data: user } = useGetMeQuery()
  const location = useLocation()

  if (user) {
    const state = location.state as { from?: unknown } | null
    const from = typeof state?.from === 'string' && state.from.startsWith('/') ? state.from : '/'
    return <Navigate to={from} replace />
  }

  return <Outlet />
}
