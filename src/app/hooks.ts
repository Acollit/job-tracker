import { useMemo } from 'react'
import { useDispatch, useSelector } from 'react-redux'
import type { AppDispatch, RootState } from './store'
import { toastShown, type ToastKind } from './uiSlice'

export const useAppDispatch = useDispatch.withTypes<AppDispatch>()
export const useAppSelector = useSelector.withTypes<RootState>()

export function useToast() {
  const dispatch = useAppDispatch()
  return useMemo(
    () => ({
      notify: (kind: ToastKind, message: string) => {
        dispatch(toastShown({ kind, message }))
      },
    }),
    [dispatch],
  )
}
