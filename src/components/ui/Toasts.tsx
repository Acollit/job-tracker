import { useEffect } from 'react'
import { CheckCircle2, Info, X, XCircle } from 'lucide-react'
import { useAppDispatch, useAppSelector } from '../../app/hooks'
import { toastDismissed, type Toast, type ToastKind } from '../../app/uiSlice'
import { cx } from '../../lib/cx'

const kindStyles: Record<ToastKind, { wrapper: string; icon: string; Icon: typeof Info }> = {
  success: { wrapper: 'border-emerald-200', icon: 'text-emerald-600', Icon: CheckCircle2 },
  error: { wrapper: 'border-rose-200', icon: 'text-rose-600', Icon: XCircle },
  info: { wrapper: 'border-sky-200', icon: 'text-sky-600', Icon: Info },
}

function ToastItem({ toast }: { toast: Toast }) {
  const dispatch = useAppDispatch()
  const { wrapper, icon, Icon } = kindStyles[toast.kind]

  useEffect(() => {
    const timer = window.setTimeout(() => dispatch(toastDismissed(toast.id)), toast.kind === 'error' ? 6000 : 4000)
    return () => window.clearTimeout(timer)
  }, [dispatch, toast.id, toast.kind])

  return (
    <div
      role={toast.kind === 'error' ? 'alert' : 'status'}
      className={cx(
        'pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-xl border bg-white p-3.5 shadow-lg shadow-slate-900/10 animate-toast-in',
        wrapper,
      )}
    >
      <Icon className={cx('mt-0.5 size-5 shrink-0', icon)} aria-hidden="true" />
      <p className="min-w-0 flex-1 text-sm leading-relaxed text-slate-700">{toast.message}</p>
      <button
        type="button"
        onClick={() => dispatch(toastDismissed(toast.id))}
        className="-m-1 rounded-md p-1 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-600 focus-visible:outline-2 focus-visible:outline-indigo-600"
        aria-label="Закрыть уведомление"
      >
        <X className="size-4" aria-hidden="true" />
      </button>
    </div>
  )
}

export function Toasts() {
  const toasts = useAppSelector((state) => state.ui.toasts)
  return (
    <div
      className="pointer-events-none fixed inset-x-0 bottom-4 z-50 flex flex-col items-center gap-2 px-4 sm:inset-x-auto sm:right-6 sm:bottom-6 sm:items-end sm:px-0"
      aria-live="polite"
      aria-atomic="false"
    >
      {toasts.map((toast) => (
        <ToastItem key={toast.id} toast={toast} />
      ))}
    </div>
  )
}
