import { ArrowRight } from 'lucide-react'
import type { HistoryEvent } from '../../types'
import { STATUS_META } from '../../lib/statuses'
import { formatDateTime } from '../../lib/format'
import { cx } from '../../lib/cx'

/** Лента истории статусов: новые события сверху. */
export function StatusHistory({ history }: { history: HistoryEvent[] }) {
  const events = [...history].reverse()

  return (
    <section
      aria-labelledby="status-history-title"
      className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5"
    >
      <h2 id="status-history-title" className="text-base font-semibold text-slate-900">
        История статусов
      </h2>
      <p className="mt-0.5 text-xs leading-relaxed text-slate-500">
        Все переходы сохраняются автоматически,{events.length > 0 ? ` событий: ${events.length}.` : '.'}
      </p>

      {events.length === 0 ? (
        <p className="mt-3 text-sm text-slate-500">Событий пока нет.</p>
      ) : (
        <ol className="mt-4">
          {events.map((event, index) => (
            <li key={event.id} className="relative flex gap-3 pb-4 last:pb-0">
              {index < events.length - 1 && (
                <span className="absolute top-4 bottom-0 left-[7px] w-px bg-slate-200" aria-hidden="true" />
              )}
              <span
                className={cx(
                  'relative mt-1.5 size-[15px] shrink-0 rounded-full ring-4 ring-white',
                  STATUS_META[event.toStatus].dot,
                )}
                aria-hidden="true"
              />
              <div className="min-w-0 flex-1">
                <p className="text-sm leading-relaxed text-slate-800">
                  {event.fromStatus === null ? (
                    <>
                      Создан со статусом{' '}
                      <span className="font-medium text-slate-900">{STATUS_META[event.toStatus].label}</span>
                    </>
                  ) : (
                    <>
                      <span className="text-slate-500">{STATUS_META[event.fromStatus].label}</span>{' '}
                      <ArrowRight className="inline size-3.5 text-slate-500" aria-label="переход в" />{' '}
                      <span className="font-medium text-slate-900">{STATUS_META[event.toStatus].label}</span>
                    </>
                  )}
                </p>
                {event.note && (
                  <p className="mt-1.5 rounded-lg bg-slate-50 px-2.5 py-1.5 text-sm leading-relaxed break-words text-slate-600">
                    {event.note}
                  </p>
                )}
                <p className="mt-1 text-xs text-slate-500">
                  <time dateTime={event.changedAt}>{formatDateTime(event.changedAt)}</time>
                </p>
              </div>
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}
