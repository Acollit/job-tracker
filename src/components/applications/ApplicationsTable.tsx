import { useMemo } from 'react'
import { Link, useNavigate } from 'react-router'
import {
  flexRender,
  getCoreRowModel,
  useReactTable,
  type ColumnDef,
  type RowData,
} from '@tanstack/react-table'
import { ArrowDown, ArrowUp, ArrowUpDown, Clock } from 'lucide-react'
import type { Application, SortField, SortOrder, Status } from '../../types'
import { ACTIVE_STATUSES } from '../../lib/statuses'
import { formatDate, formatSalary, localTodayIso } from '../../lib/format'
import { cx } from '../../lib/cx'
import { StatusBadge } from '../ui/StatusBadge'
import { HighlightedText } from '../ui/HighlightedText'
import { NotesSnippet } from './NotesSnippet'

declare module '@tanstack/react-table' {
  // Мета колонок: подпись для сортируемой колонки и выравнивание.
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  interface ColumnMeta<TData extends RowData, TValue> {
    sortField?: SortField
    align?: 'right'
  }
}

interface ApplicationsTableProps {
  items: Application[]
  sort: SortField
  order: SortOrder
  onSort: (field: SortField) => void
  searchTerms?: readonly string[]
  searchSnippets?: Record<string, string>
}

const EMPTY_TERMS: readonly string[] = []
const EMPTY_SNIPPETS: Record<string, string> = {}

function createColumns(
  searchTerms: readonly string[],
  searchSnippets: Record<string, string>,
): ColumnDef<Application>[] {
  return [
  {
    id: 'company',
    accessorKey: 'company',
    header: 'Компания и должность',
    meta: { sortField: 'company' },
    cell: ({ row }) => {
      const application = row.original
      const snippet = searchSnippets[application.id]
      return (
        <div className="max-w-[280px] min-w-0">
          <Link
            to={`/applications/${application.id}`}
            className="rounded-sm font-medium text-slate-900 underline-offset-2 transition-colors hover:text-indigo-700 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
          >
            <HighlightedText text={application.company} terms={searchTerms} />
          </Link>
          <p className="mt-0.5 truncate text-xs text-slate-500">
            <HighlightedText text={application.position} terms={searchTerms} />
          </p>
          {application.location !== '' && (
            <p className="mt-0.5 truncate text-xs text-slate-500">
              <HighlightedText text={application.location} terms={searchTerms} />
            </p>
          )}
          {snippet && <NotesSnippet text={snippet} terms={searchTerms} className="mt-1 line-clamp-2" />}
        </div>
      )
    },
  },
  {
    id: 'status',
    accessorKey: 'status',
    header: 'Статус',
    meta: { sortField: 'status' },
    cell: ({ getValue }) => <StatusBadge status={getValue<Status>()} size="sm" />,
  },
  {
    id: 'salary',
    header: 'Зарплата',
    meta: { sortField: 'salaryMin', align: 'right' },
    cell: ({ row }) => {
      const application = row.original
      const text = formatSalary(application.salaryMin, application.salaryMax, application.currency)
      return (
        <span
          className={cx(
            'block text-right text-[13px] whitespace-nowrap tabular-nums',
            text === '—' ? 'text-slate-500' : 'text-slate-700',
          )}
        >
          {text}
        </span>
      )
    },
  },
  {
    id: 'source',
    accessorKey: 'source',
    header: 'Источник',
    cell: ({ getValue }) => {
      const source = getValue<string>()
      return source === '' ? (
        <span className="text-slate-500">—</span>
      ) : (
        <span className="inline-flex max-w-[140px] truncate rounded-md bg-slate-100 px-2 py-0.5 text-xs text-slate-600">
          <HighlightedText text={source} terms={searchTerms} />
        </span>
      )
    },
  },
  {
    id: 'nextActionAt',
    accessorKey: 'nextActionAt',
    header: 'Напоминание',
    meta: { sortField: 'nextActionAt' },
    cell: ({ row }) => {
      const application = row.original
      if (application.nextActionAt === null) {
        return <span className="text-slate-500">—</span>
      }
      const overdue =
        ACTIVE_STATUSES.includes(application.status) && application.nextActionAt < localTodayIso()
      return (
        <div className="max-w-[200px]">
          <p
            className={cx(
              'inline-flex items-center gap-1 text-[13px] whitespace-nowrap tabular-nums',
              overdue ? 'font-medium text-rose-700' : 'text-slate-700',
            )}
          >
            <Clock className="size-3.5 shrink-0" aria-hidden="true" />
            {formatDate(application.nextActionAt)}
            {overdue && <span className="sr-only">(просрочено)</span>}
          </p>
          {application.nextActionNote !== '' && (
            <p className="mt-0.5 truncate text-xs text-slate-500" title={application.nextActionNote}>
              {application.nextActionNote}
            </p>
          )}
        </div>
      )
    },
  },
  {
    id: 'updatedAt',
    accessorKey: 'updatedAt',
    header: 'Обновлён',
    meta: { sortField: 'updatedAt' },
    cell: ({ getValue }) => (
      <span className="text-[13px] whitespace-nowrap text-slate-600 tabular-nums">
        {formatDate(getValue<string>())}
      </span>
    ),
  },
  ]
}

function SortIcon({ active, order }: { active: boolean; order: SortOrder }) {
  if (!active) return <ArrowUpDown className="size-3.5 text-slate-500" aria-hidden="true" />
  return order === 'asc' ? (
    <ArrowUp className="size-3.5 text-indigo-600" aria-hidden="true" />
  ) : (
    <ArrowDown className="size-3.5 text-indigo-600" aria-hidden="true" />
  )
}

/**
 * Таблица откликов на TanStack Table: колонки, сортировка (серверная, через URL),
 * на десктопе — таблица, на мобильных — компактные карточки.
 */
export function ApplicationsTable({
  items,
  sort,
  order,
  onSort,
  searchTerms = EMPTY_TERMS,
  searchSnippets = EMPTY_SNIPPETS,
}: ApplicationsTableProps) {
  const navigate = useNavigate()
  const data = useMemo(() => items, [items])
  const columns = useMemo(
    () => createColumns(searchTerms, searchSnippets),
    [searchTerms, searchSnippets],
  )
  const table = useReactTable({
    data,
    columns,
    getCoreRowModel: getCoreRowModel(),
    manualSorting: true,
    manualPagination: true,
    getRowId: (row) => String(row.id),
  })

  const today = localTodayIso()
  const rows = table.getRowModel().rows

  return (
    <>
      {/* Десктоп: таблица */}
      <div className="hidden overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs md:block">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[860px] text-left text-sm">
            <caption className="sr-only">
              Список откликов. Нажмите на название компании, чтобы открыть карточку, или на заголовок колонки,
              чтобы изменить сортировку.
            </caption>
            <thead className="border-b border-slate-200 bg-slate-50/80">
              {table.getHeaderGroups().map((headerGroup) => (
                <tr key={headerGroup.id}>
                  {headerGroup.headers.map((header) => {
                    const meta = header.column.columnDef.meta
                    const sortField = meta?.sortField
                    const active = sortField !== undefined && sort === sortField
                    const ariaSort = active ? (order === 'asc' ? 'ascending' : 'descending') : undefined
                    return (
                      <th
                        key={header.id}
                        scope="col"
                        aria-sort={ariaSort}
                        className={cx(
                          'px-4 py-3 text-xs font-semibold tracking-wide text-slate-500 uppercase',
                          meta?.align === 'right' && 'text-right',
                        )}
                      >
                        {header.isPlaceholder ? null : sortField ? (
                          <button
                            type="button"
                            onClick={() => onSort(sortField)}
                            className={cx(
                              'inline-flex items-center gap-1.5 rounded-md text-xs font-semibold tracking-wide uppercase transition-colors hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600',
                              active ? 'text-indigo-700' : 'text-slate-500',
                              meta?.align === 'right' && 'w-full justify-end',
                            )}
                            title={`Сортировать: ${String(header.column.columnDef.header)}`}
                          >
                            {flexRender(header.column.columnDef.header, header.getContext())}
                            <SortIcon active={active} order={order} />
                          </button>
                        ) : (
                          flexRender(header.column.columnDef.header, header.getContext())
                        )}
                      </th>
                    )
                  })}
                </tr>
              ))}
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((row) => (
                <tr
                  key={row.id}
                  onClick={(event) => {
                    if ((event.target as HTMLElement).closest('a, button')) return
                    navigate(`/applications/${row.original.id}`)
                  }}
                  className="cursor-pointer transition-colors hover:bg-indigo-50/30"
                >
                  {row.getVisibleCells().map((cell) => (
                    <td key={cell.id} className="px-4 py-3 align-top">
                      {flexRender(cell.column.columnDef.cell, cell.getContext())}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Мобильные: карточки */}
      <ul className="space-y-2 md:hidden">
        {items.map((application) => {
          const overdue =
            ACTIVE_STATUSES.includes(application.status) &&
            application.nextActionAt !== null &&
            application.nextActionAt < today
          const salary = formatSalary(application.salaryMin, application.salaryMax, application.currency)
          const snippet = searchSnippets[application.id]
          return (
            <li key={application.id}>
              <Link
                to={`/applications/${application.id}`}
                className="block rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs transition-colors hover:border-indigo-200 hover:bg-indigo-50/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-slate-900">
                      <HighlightedText text={application.company} terms={searchTerms} />
                    </p>
                    <p className="mt-0.5 truncate text-xs text-slate-500">
                      <HighlightedText text={application.position} terms={searchTerms} />
                    </p>
                  </div>
                  <StatusBadge status={application.status} size="sm" className="shrink-0" />
                </div>
                {snippet && <NotesSnippet text={snippet} terms={searchTerms} className="mt-1.5 line-clamp-2" />}
                <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                  {salary !== '—' && <span className="text-slate-700 tabular-nums">{salary}</span>}
                  {application.source !== '' && (
                    <span>
                      <HighlightedText text={application.source} terms={searchTerms} />
                    </span>
                  )}
                  {application.nextActionAt !== null && (
                    <span
                      className={cx(
                        'inline-flex items-center gap-1 tabular-nums',
                        overdue && 'font-medium text-rose-700',
                      )}
                    >
                      <Clock className="size-3.5" aria-hidden="true" />
                      {formatDate(application.nextActionAt)}
                      {overdue && <span className="sr-only">(просрочено)</span>}
                    </span>
                  )}
                  <span className="ml-auto text-slate-500">обновлён {formatDate(application.updatedAt)}</span>
                </div>
              </Link>
            </li>
          )
        })}
      </ul>
    </>
  )
}
