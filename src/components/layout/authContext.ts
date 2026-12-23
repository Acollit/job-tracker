import { useOutletContext } from 'react-router'
import type { User } from '../../types'

/** Текущий пользователь из контекста защищённого layout'а (RequireAuth). */
export function useAuthUser(): User {
  return useOutletContext<{ user: User }>().user
}
