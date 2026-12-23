import { cx } from '../../lib/cx'

export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden="true" className={cx('animate-pulse rounded-md bg-slate-200/80', className)} />
}

export function PageLoader({ label = 'Загружаем данные…' }: { label?: string }) {
  return (
    <div role="status" aria-live="polite" className="flex min-h-[50vh] flex-col items-center justify-center gap-3 text-slate-500">
      <span className="size-8 animate-spin rounded-full border-2 border-slate-200 border-t-indigo-600" aria-hidden="true" />
      <span className="text-sm">{label}</span>
    </div>
  )
}
