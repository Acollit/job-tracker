import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from '@dnd-kit/core'
import { CSS } from '@dnd-kit/utilities'
import { Clock, GripVertical } from 'lucide-react'
import { STATUSES, type Application, type Status } from '../../types'
import { ACTIVE_STATUSES, isStatus, STATUS_META } from '../../lib/statuses'
import { formatSalary, formatShortDate, localTodayIso } from '../../lib/format'
import { cx } from '../../lib/cx'
import { HighlightedText } from '../ui/HighlightedText'
import { NotesSnippet } from './NotesSnippet'

const EMPTY_TERMS: readonly string[] = []
const EMPTY_SNIPPETS: Record<string, string> = {}

interface ApplicationsKanbanProps {
  items: Application[]
  /** Статус, выбранный в фильтре: колонка подсвечивается, но все колонки остаются доступны. */
  highlightedStatus: Status | ''
  onMove: (application: Application, target: Status) => void
  searchTerms?: readonly string[]
  searchSnippets?: Record<string, string>
}

function KanbanCard({
  application,
  today,
  overlay = false,
  searchTerms = EMPTY_TERMS,
  snippet,
}: {
  application: Application
  today: string
  overlay?: boolean
  searchTerms?: readonly string[]
  snippet?: string
}) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, isDragging } = useDraggable({
    id: application.id,
    data: { status: application.status },
    disabled: overlay,
  })
  const style = transform ? { transform: CSS.Translate.toString(transform) } : undefined
  const salary = formatSalary(application.salaryMin, application.salaryMax, application.currency)
  const overdue =
    ACTIVE_STATUSES.includes(application.status) &&
    application.nextActionAt !== null &&
    application.nextActionAt < today

  return (
    <article
      ref={setNodeRef}
      style={style}
      className={cx(
        'rounded-xl border border-slate-200 bg-white p-3 shadow-xs transition-[box-shadow,opacity] duration-150',
        isDragging && 'relative z-10 opacity-50',
        overlay && 'rotate-2 border-indigo-300 shadow-xl shadow-indigo-900/10',
        !isDragging && !overlay && 'hover:shadow-md',
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <Link
          to={`/applications/${application.id}`}
          className="min-w-0 rounded-sm text-sm font-medium break-words text-slate-900 underline-offset-2 hover:text-indigo-700 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
        >
          <HighlightedText text={application.company} terms={searchTerms} />
        </Link>
        {!overlay && (
          <button
            ref={setActivatorNodeRef}
            type="button"
            {...listeners}
            {...attributes}
            aria-label={`Перетащить отклик «${application.company}»`}
            className="-m-1.5 shrink-0 cursor-grab touch-none rounded-lg p-1.5 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 active:cursor-grabbing"
          >
            <GripVertical className="size-4" aria-hidden="true" />
          </button>
        )}
      </div>
      <p className="mt-0.5 line-clamp-2 text-xs leading-relaxed text-slate-500">
        <HighlightedText text={application.position} terms={searchTerms} />
      </p>
      {snippet && <NotesSnippet text={snippet} terms={searchTerms} className="mt-1.5 line-clamp-2" />}

      {(salary !== '—' || application.nextActionAt !== null) && (
        <div className="mt-2.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-500">
          {salary !== '—' && <span className="tabular-nums text-slate-700">{salary}</span>}
          {application.nextActionAt !== null && (
            <span
              className={cx(
                'inline-flex items-center gap-1 tabular-nums',
                overdue && 'font-medium text-rose-700',
              )}
            >
              <Clock className="size-3.5" aria-hidden="true" />
              {formatShortDate(application.nextActionAt)}
            </span>
          )}
        </div>
      )}
    </article>
  )
}

function KanbanColumn({
  status,
  items,
  highlighted,
  today,
  searchTerms,
  searchSnippets,
}: {
  status: Status
  items: Application[]
  highlighted: boolean
  today: string
  searchTerms: readonly string[]
  searchSnippets: Record<string, string>
}) {
  const { setNodeRef, isOver } = useDroppable({ id: status })
  const meta = STATUS_META[status]

  return (
    <section
      aria-label={`${meta.label}: ${items.length}`}
      className={cx(
        'flex w-[264px] shrink-0 flex-col rounded-2xl border bg-slate-100/70 p-2.5 transition-shadow',
        highlighted ? 'border-indigo-300 ring-2 ring-indigo-200' : 'border-slate-200',
      )}
    >
      <header className="flex items-center justify-between gap-2 px-1.5 py-1">
        <h2 className="flex min-w-0 items-center gap-2 text-sm font-semibold text-slate-800">
          <span className={cx('size-2 shrink-0 rounded-full', meta.dot)} aria-hidden="true" />
          <span className="truncate">{meta.label}</span>
        </h2>
        <span className="shrink-0 rounded-full bg-white px-2 py-0.5 text-xs font-medium text-slate-600 tabular-nums ring-1 ring-slate-200">
          {items.length}
        </span>
      </header>

      <div
        ref={setNodeRef}
        className={cx(
          'mt-1 flex min-h-[12rem] flex-1 flex-col gap-2 rounded-xl p-1 transition-colors',
          isOver && 'bg-indigo-50 ring-2 ring-indigo-300 ring-inset',
        )}
      >
        {items.length === 0 ? (
          <p className="flex flex-1 items-center justify-center rounded-lg border border-dashed border-slate-300 px-2 py-6 text-center text-xs leading-relaxed text-slate-500">
            Перетащите отклик сюда
          </p>
        ) : (
          items.map((application) => (
            <KanbanCard
              key={application.id}
              application={application}
              today={today}
              searchTerms={searchTerms}
              snippet={searchSnippets[application.id]}
            />
          ))
        )}
      </div>
    </section>
  )
}

/**
 * Канбан по статусам на dnd-kit: карточки перетаскиваются за ручку (мышь, палец, клавиатура).
 * Перенос между колонками передаёт onMove; допустимость перехода проверяют страница и сервер.
 */
export function ApplicationsKanban({
  items,
  highlightedStatus,
  onMove,
  searchTerms = EMPTY_TERMS,
  searchSnippets = EMPTY_SNIPPETS,
}: ApplicationsKanbanProps) {
  const [activeId, setActiveId] = useState<number | null>(null)
  const today = localTodayIso()

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 8 } }),
    useSensor(KeyboardSensor),
  )

  const groups = useMemo(() => {
    const map = Object.fromEntries(STATUSES.map((status) => [status, [] as Application[]])) as Record<
      Status,
      Application[]
    >
    for (const item of items) {
      map[item.status].push(item)
    }
    return map
  }, [items])

  const activeApplication = activeId === null ? null : (items.find((item) => item.id === activeId) ?? null)

  const handleDragStart = (event: DragStartEvent) => {
    setActiveId(Number(event.active.id))
  }

  const handleDragEnd = (event: DragEndEvent) => {
    const id = Number(event.active.id)
    setActiveId(null)
    const target = event.over?.id
    if (typeof target !== 'string' || !isStatus(target)) return
    const application = items.find((item) => item.id === id)
    if (!application || application.status === target) return
    onMove(application, target)
  }

  return (
    <div>
      <DndContext
        sensors={sensors}
        onDragStart={handleDragStart}
        onDragEnd={handleDragEnd}
        onDragCancel={() => setActiveId(null)}
        accessibility={{
          screenReaderInstructions: {
            draggable:
              'Чтобы взять карточку отклика, нажмите Пробел или Enter на ручке перетаскивания. Стрелками выберите колонку статуса, Пробел или Enter — отпустить карточку, Escape — отменить.',
          },
        }}
      >
        <div className="-mx-4 flex snap-x gap-3 overflow-x-auto px-4 pt-1 pb-4 sm:mx-0 sm:px-0">
          {STATUSES.map((status) => (
            <KanbanColumn
              key={status}
              status={status}
              items={groups[status]}
              highlighted={highlightedStatus === status}
              today={today}
              searchTerms={searchTerms}
              searchSnippets={searchSnippets}
            />
          ))}
        </div>

        <DragOverlay dropAnimation={null}>
          {activeApplication ? (
            <KanbanCard
              application={activeApplication}
              today={today}
              overlay
              searchTerms={searchTerms}
              snippet={searchSnippets[activeApplication.id]}
            />
          ) : null}
        </DragOverlay>
      </DndContext>

      <p className="text-xs leading-relaxed text-slate-500">
        Перетаскивайте карточки за ручку рядом с названием компании — мышью, пальцем (удерживайте) или с
        клавиатуры (Пробел на ручке, стрелки, Пробел). Недоступные переходы сервер отклонит, а карточка вернётся
        на место. Полный набор статусов и комментарии — в карточке отклика.
      </p>
    </div>
  )
}
