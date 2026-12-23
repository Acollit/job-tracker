import { useState } from 'react'
import { Loader2 } from 'lucide-react'
import type { ApplicationWithHistory, Status } from '../../types'
import { nextStatuses, STATUS_META, transitionHint } from '../../lib/statuses'
import { useChangeStatusMutation } from '../../services/api'
import { useToast } from '../../app/hooks'
import { normalizeApiError } from '../../lib/errors'
import { cx } from '../../lib/cx'
import { Textarea } from '../ui/FormControls'

const CLOSING_STATUSES: Status[] = ['rejected', 'withdrawn']
const NOTE_ID = 'status-change-note'

/**
 * Переходы статуса с необязательным комментарием к событию истории.
 * Доступные кнопки считаются по тем же правилам, что и на сервере; сервер остаётся авторитетным.
 */
export function StatusChanger({ application }: { application: ApplicationWithHistory }) {
  const notify = useToast().notify
  const [changeStatus] = useChangeStatusMutation()
  const [note, setNote] = useState('')
  const [pending, setPending] = useState<Status | null>(null)

  const options = nextStatuses(application.status)
  const hint =
    application.status === 'offer'
      ? transitionHint('offer', 'withdrawn')
      : application.status === 'rejected' || application.status === 'withdrawn'
        ? 'Отклик закрыт: можно возобновить работу, выбрав активный статус.'
        : 'Доступные следующие шаги для текущего статуса. Неверный переход сервер отклонит.'

  const handleChange = async (target: Status) => {
    if (pending !== null) return
    setPending(target)
    try {
      const updated = await changeStatus({
        id: application.id,
        status: target,
        note: note.trim() === '' ? undefined : note.trim(),
      }).unwrap()
      setNote('')
      notify('success', `Статус изменён на «${STATUS_META[updated.status].label}»`)
    } catch (error) {
      notify('error', normalizeApiError(error).message)
    } finally {
      setPending(null)
    }
  }

  return (
    <section
      aria-labelledby="status-changer-title"
      className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5"
    >
      <h2 id="status-changer-title" className="text-base font-semibold text-slate-900">
        Сменить статус
      </h2>
      <p className="mt-0.5 text-xs leading-relaxed text-slate-500">{hint}</p>

      <div className="mt-3">
        <label htmlFor={NOTE_ID} className="mb-1.5 block text-sm font-medium text-slate-700">
          Комментарий к событию{' '}
          <span className="font-normal text-slate-500">(необязательно)</span>
        </label>
        <Textarea
          id={NOTE_ID}
          rows={2}
          maxLength={300}
          value={note}
          onChange={(event) => setNote(event.target.value)}
          placeholder="Например: назначили техническое интервью на четверг"
          disabled={pending !== null}
        />
      </div>

      {options.length === 0 ? (
        <p className="mt-3 rounded-xl bg-slate-50 px-3.5 py-3 text-sm leading-relaxed text-slate-600">
          Доступных переходов нет.
        </p>
      ) : (
        <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Доступные статусы">
          {options.map((target) => {
            const closing = CLOSING_STATUSES.includes(target)
            return (
              <button
                key={target}
                type="button"
                onClick={() => void handleChange(target)}
                disabled={pending !== null}
                aria-busy={pending === target || undefined}
                className={cx(
                  'inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-sm font-medium ring-1 ring-inset transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 disabled:cursor-not-allowed disabled:opacity-60',
                  closing
                    ? 'bg-white text-slate-700 ring-slate-300 hover:bg-slate-50 active:bg-slate-100'
                    : 'bg-indigo-600 text-white ring-indigo-600 hover:bg-indigo-700 active:bg-indigo-800',
                )}
              >
                {pending === target ? (
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                ) : (
                  <span
                    className={cx('size-1.5 rounded-full', closing ? STATUS_META[target].dot : 'bg-white/80')}
                    aria-hidden="true"
                  />
                )}
                {STATUS_META[target].label}
              </button>
            )
          })}
        </div>
      )}
    </section>
  )
}
