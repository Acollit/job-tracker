import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router'
import {
  ChevronLeft,
  ChevronRight,
  Columns3,
  Inbox,
  ListOrdered,
  Plus,
  Search,
  SearchX,
  Table2,
  X,
} from 'lucide-react'
import { STATUSES, type Application, type ApplicationsFilters, type Status } from '../types'
import { STATUS_META, canTransition, transitionHint } from '../lib/statuses'
import {
  buildApplicationsQuery,
  DEFAULT_FILTERS,
  defaultOrderForSort,
  hasActiveFilters,
  parseFilters,
  resetFilterPatch,
  SEARCH_DEBOUNCE_MS,
  filtersToSearchParams,
} from '../lib/filters'
import { formatNumber, pluralize } from '../lib/format'
import { normalizeApiError } from '../lib/errors'
import { useChangeStatusMutation, useGetApplicationsQuery } from '../services/api'
import { useToast } from '../app/hooks'
import { cx } from '../lib/cx'
import { Button } from '../components/ui/Button'
import { buttonClasses } from '../components/ui/buttonStyles'
import { EmptyState } from '../components/ui/EmptyState'
import { ErrorState } from '../components/ui/ErrorState'
import { Input, Select } from '../components/ui/FormControls'
import { Skeleton } from '../components/ui/Skeleton'
import { ApplicationsTable } from '../components/applications/ApplicationsTable'
import { ApplicationsKanban } from '../components/applications/ApplicationsKanban'

function FilterChip({
  active,
  onClick,
  dot,
  children,
}: {
  active: boolean
  onClick: () => void
  dot?: string
  children: ReactNode
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cx(
        'inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-xs font-medium whitespace-nowrap ring-1 ring-inset transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600',
        active
          ? 'bg-indigo-600 text-white ring-indigo-600'
          : 'bg-white text-slate-600 ring-slate-200 hover:bg-slate-50 hover:text-slate-900',
      )}
    >
      {dot && <span className={cx('size-1.5 rounded-full', active ? 'bg-white/80' : dot)} aria-hidden="true" />}
      {children}
    </button>
  )
}

function ViewSwitch({
  view,
  onChange,
}: {
  view: ApplicationsFilters['view']
  onChange: (view: ApplicationsFilters['view']) => void
}) {
  const options = [
    { value: 'table' as const, label: 'Таблица', icon: Table2 },
    { value: 'kanban' as const, label: 'Канбан', icon: Columns3 },
  ]
  return (
    <div role="group" aria-label="Вид списка" className="inline-flex rounded-lg bg-slate-100 p-0.5">
      {options.map((option) => {
        const Icon = option.icon
        const active = view === option.value
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(option.value)}
            className={cx(
              'inline-flex h-9 items-center gap-1.5 rounded-md px-3 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600',
              active ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900',
            )}
          >
            <Icon className="size-4" aria-hidden="true" />
            {option.label}
          </button>
        )
      })}
    </div>
  )
}

function TableSkeleton() {
  return (
    <div aria-busy="true" aria-label="Загружаем отклики" className="space-y-2">
      <div className="hidden rounded-2xl border border-slate-200 bg-white md:block">
        {Array.from({ length: 6 }, (_, index) => (
          <div key={index} className="flex items-center gap-6 border-b border-slate-100 px-4 py-4 last:border-b-0">
            <div className="flex-1 space-y-2">
              <Skeleton className="h-4 w-40" />
              <Skeleton className="h-3 w-56" />
            </div>
            <Skeleton className="h-6 w-24 rounded-full" />
            <Skeleton className="h-4 w-24" />
            <Skeleton className="h-4 w-16" />
            <Skeleton className="h-4 w-20" />
          </div>
        ))}
      </div>
      <div className="space-y-2 md:hidden">
        {Array.from({ length: 4 }, (_, index) => (
          <div key={index} className="rounded-2xl border border-slate-200 bg-white p-3.5">
            <div className="flex items-start justify-between gap-3">
              <div className="flex-1 space-y-2">
                <Skeleton className="h-4 w-36" />
                <Skeleton className="h-3 w-48" />
              </div>
              <Skeleton className="h-6 w-20 rounded-full" />
            </div>
            <Skeleton className="mt-3 h-3 w-44" />
          </div>
        ))}
      </div>
    </div>
  )
}

export default function ApplicationsPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const filters = useMemo(() => parseFilters(searchParams), [searchParams])
  const query = useMemo(() => buildApplicationsQuery(filters), [filters])

  const { data, currentData, isLoading, isFetching, isError, error, refetch } = useGetApplicationsQuery(query)
  const [changeStatus] = useChangeStatusMutation()
  const notify = useToast().notify

  const [searchText, setSearchText] = useState(filters.q)
  const lastPushedSearch = useRef<string | null>(filters.q)

  const updateFilters = useCallback(
    (patch: Partial<ApplicationsFilters>, options: { replace?: boolean } = {}) => {
      const next = { ...filters, ...patch }
      setSearchParams(filtersToSearchParams(next), { replace: options.replace ?? false })
    },
    [filters, setSearchParams],
  )

  // Внешнее изменение q (кнопка «назад», сброс фильтров, ссылка) синхронизируем с полем поиска.
  useEffect(() => {
    if (lastPushedSearch.current === filters.q) return
    lastPushedSearch.current = filters.q
    setSearchText(filters.q)
  }, [filters.q])

  // Поиск с debounce: в URL попадает только итоговая строка.
  useEffect(() => {
    const trimmed = searchText.trim()
    if (trimmed === filters.q) return
    const timer = window.setTimeout(() => {
      lastPushedSearch.current = trimmed
      const patch: Partial<ApplicationsFilters> = { q: trimmed, page: 1 }
      // Поиск по умолчанию сортирует по релевантности; очистка возвращает сортировку по дате.
      if (trimmed !== '' && filters.sort === DEFAULT_FILTERS.sort) {
        patch.sort = 'relevance'
        patch.order = defaultOrderForSort('relevance')
      } else if (trimmed === '' && filters.sort === 'relevance') {
        patch.sort = DEFAULT_FILTERS.sort
        patch.order = defaultOrderForSort(DEFAULT_FILTERS.sort)
      }
      updateFilters(patch, { replace: true })
    }, SEARCH_DEBOUNCE_MS)
    return () => window.clearTimeout(timer)
  }, [searchText, filters.q, filters.sort, updateFilters])

  // Сервер мог ограничить номер страницы (например, после удаления последнего элемента).
  // Сверяемся с currentData: data может ещё хранить ответ для предыдущих фильтров,
  // иначе переход на следующую страницу откатывался бы назад до прихода нового ответа.
  useEffect(() => {
    if (
      currentData &&
      filters.view === 'table' &&
      currentData.page !== filters.page &&
      currentData.page < filters.page
    ) {
      updateFilters({ page: currentData.page }, { replace: true })
    }
  }, [currentData, filters.view, filters.page, updateFilters])

  const resetAllFilters = () => {
    lastPushedSearch.current = ''
    setSearchText('')
    updateFilters(resetFilterPatch(filters))
  }

  const clearSearch = () => {
    lastPushedSearch.current = ''
    setSearchText('')
    const patch: Partial<ApplicationsFilters> = { q: '', page: 1 }
    if (filters.sort === 'relevance') {
      patch.sort = DEFAULT_FILTERS.sort
      patch.order = defaultOrderForSort(DEFAULT_FILTERS.sort)
    }
    updateFilters(patch, { replace: true })
  }

  const handleSort = (field: ApplicationsFilters['sort']) => {
    if (filters.sort === field) {
      updateFilters({ order: filters.order === 'asc' ? 'desc' : 'asc', page: 1 })
    } else {
      updateFilters({ sort: field, order: defaultOrderForSort(field), page: 1 })
    }
  }

  const handleMove = async (application: Application, target: Status) => {
    if (!canTransition(application.status, target)) {
      notify('error', transitionHint(application.status, target) || 'Этот переход статуса недоступен')
      return
    }
    try {
      await changeStatus({ id: application.id, status: target }).unwrap()
      notify('success', `«${application.company}»: статус «${STATUS_META[target].label}»`)
    } catch (moveError) {
      notify('error', normalizeApiError(moveError).message)
    }
  }

  const sources = useMemo(() => {
    const list = data?.facets.sources ?? []
    return filters.source !== '' && !list.includes(filters.source) ? [filters.source, ...list] : list
  }, [data?.facets.sources, filters.source])

  const filtersActive = hasActiveFilters(filters)
  const queryActive = filters.q !== '' || filters.status !== '' || filters.source !== ''
  const total = data?.total ?? 0
  const pages = data?.pages ?? 1
  const page = filters.page
  const from = total === 0 ? 0 : (page - 1) * (data?.perPage ?? 10) + 1
  const to = Math.min(total, page * (data?.perPage ?? 10))

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 sm:text-[28px]">Отклики</h1>
          <p className="mt-1 max-w-2xl text-sm leading-relaxed text-slate-600">
            Все вакансии, на которые вы откликнулись или планируете. Фильтры, поиск, сортировка и вид списка
            сохраняются в адресе страницы — ссылкой можно поделиться или вернуться к ней позже.
          </p>
        </div>
        <div className="hidden shrink-0 sm:block">
          <Link to="/applications/new" className={buttonClasses({ size: 'sm' })}>
            <Plus className="size-4" aria-hidden="true" />
            Добавить отклик
          </Link>
        </div>
      </div>

      <section
        aria-label="Поиск и фильтры"
        className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5"
      >
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
          <div className="relative min-w-0 flex-1">
            <label htmlFor="applications-search" className="sr-only">
              Поиск по откликам
            </label>
            <Search
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-500"
              aria-hidden="true"
            />
            <Input
              id="applications-search"
              type="search"
              value={searchText}
              onChange={(event) => setSearchText(event.target.value)}
              placeholder="Поиск: компания, должность, стек, заметки…"
              maxLength={100}
              className="pr-9 pl-9"
              autoComplete="off"
            />
            {searchText !== '' && (
              <button
                type="button"
                onClick={clearSearch}
                aria-label="Очистить поиск"
                className="absolute top-1/2 right-2 inline-flex size-7 -translate-y-1/2 items-center justify-center rounded-md text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
              >
                <X className="size-4" aria-hidden="true" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {filters.q !== '' && (
              <button
                type="button"
                aria-pressed={filters.sort === 'relevance'}
                onClick={() => {
                  const active = filters.sort === 'relevance'
                  updateFilters(
                    active
                      ? {
                          sort: DEFAULT_FILTERS.sort,
                          order: defaultOrderForSort(DEFAULT_FILTERS.sort),
                          page: 1,
                        }
                      : { sort: 'relevance', order: defaultOrderForSort('relevance'), page: 1 },
                  )
                }}
                title={
                  filters.sort === 'relevance'
                    ? 'Показать сначала недавно обновлённые'
                    : 'Сортировать по релевантности'
                }
                className={cx(
                  'inline-flex h-10 shrink-0 items-center gap-1.5 rounded-lg px-3 text-sm font-medium ring-1 transition-colors ring-inset focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600',
                  filters.sort === 'relevance'
                    ? 'bg-indigo-50 text-indigo-700 ring-indigo-200'
                    : 'bg-white text-slate-600 ring-slate-200 hover:bg-slate-50 hover:text-slate-900',
                )}
              >
                <ListOrdered className="size-4" aria-hidden="true" />
                По релевантности
              </button>
            )}
            <label htmlFor="applications-source" className="sr-only">
              Источник
            </label>
            <Select
              id="applications-source"
              value={filters.source}
              onChange={(event) => updateFilters({ source: event.target.value, page: 1 })}
              className="h-10 w-full min-w-0 sm:w-44"
            >
              <option value="">Все источники</option>
              {sources.map((source) => (
                <option key={source} value={source}>
                  {source}
                </option>
              ))}
            </Select>

            <ViewSwitch view={filters.view} onChange={(view) => updateFilters({ view, page: 1 })} />
          </div>
        </div>

        <div className="mt-4 flex items-center gap-2">
          <div
            role="group"
            aria-label="Фильтр по статусу"
            className="-mx-4 flex min-w-0 flex-1 gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0"
          >
            <FilterChip
              active={filters.status === ''}
              onClick={() => updateFilters({ status: '', page: 1 })}
            >
              Все статусы
            </FilterChip>
            {STATUSES.map((status) => (
              <FilterChip
                key={status}
                active={filters.status === status}
                dot={STATUS_META[status].dot}
                onClick={() => updateFilters({ status: filters.status === status ? '' : status, page: 1 })}
              >
                {STATUS_META[status].label}
              </FilterChip>
            ))}
          </div>
        </div>

        {filtersActive && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
            <p className="text-xs leading-relaxed text-slate-500">
              {filters.view === 'kanban'
                ? 'В канбане фильтр по статусу подсвечивает колонку, а поиск и источник ограничивают карточки.'
                : filters.q !== ''
                  ? 'Поиск идёт по словам и их началу; все слова должны встретиться. По релевантности выше совпадения в компании и должности, ниже — в заметках.'
                  : 'Сортировка и фильтры применяются на сервере; номер страницы сбрасывается при их изменении.'}
            </p>
            <button
              type="button"
              onClick={resetAllFilters}
              className="inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-xs font-medium text-indigo-700 transition-colors hover:bg-indigo-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
            >
              <X className="size-3.5" aria-hidden="true" />
              Сбросить фильтры и сортировку
            </button>
          </div>
        )}
      </section>

      {isLoading ? (
        <TableSkeleton />
      ) : isError ? (
        <ErrorState
          title="Не удалось загрузить отклики"
          message={normalizeApiError(error).message}
          onRetry={() => void refetch()}
          retrying={isFetching}
        />
      ) : data ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm text-slate-600" aria-live="polite">
              {filters.view === 'table' ? (
                <>
                  Найдено: <span className="font-medium text-slate-900">{formatNumber(total)}</span>{' '}
                  {pluralize(total, ['отклик', 'отклика', 'откликов'])}
                  {queryActive && ' по выбранным условиям'}
                </>
              ) : (
                <>
                  В канбане:{' '}
                  <span className="font-medium text-slate-900">
                    {formatNumber(data.items.length)}
                  </span>{' '}
                  {pluralize(data.items.length, ['отклик', 'отклика', 'откликов'])}
                  {queryActive && total > data.items.length && ` из ${formatNumber(total)} найденных`}
                </>
              )}
              {isFetching && (
                <span className="ml-2 inline-flex items-center gap-1.5 text-xs text-slate-500">
                  <span
                    className="size-3 animate-spin rounded-full border-2 border-slate-200 border-t-indigo-600"
                    aria-hidden="true"
                  />
                  обновляем…
                </span>
              )}
            </p>
            {filters.view === 'kanban' && data.items.length < total && (
              <p className="text-xs text-slate-500">
                Показаны первые {formatNumber(data.items.length)} из {formatNumber(total)} — канбан загружает до 200
                откликов за раз.
              </p>
            )}
          </div>

          {data.items.length === 0 ? (
            queryActive ? (
              <EmptyState
                icon={SearchX}
                title="Ничего не найдено"
                description="Попробуйте изменить запрос или сбросить фильтры — возможно, отклики есть, но не подходят под условия."
                action={
                  <Button variant="secondary" onClick={resetAllFilters}>
                    <X className="size-4" aria-hidden="true" />
                    Сбросить фильтры и сортировку
                  </Button>
                }
              />
            ) : (
              <EmptyState
                icon={Inbox}
                title="Пока нет ни одного отклика"
                description="Добавьте первую вакансию: статус, дату отклика, напоминание и заметки можно заполнить сразу или вернуться к ним позже."
                action={
                  <Link to="/applications/new" className={buttonClasses({ size: 'md' })}>
                    <Plus className="size-4" aria-hidden="true" />
                    Добавить первый отклик
                  </Link>
                }
              />
            )
          ) : filters.view === 'table' ? (
            <>
              <ApplicationsTable
                items={data.items}
                sort={filters.sort}
                order={filters.order}
                onSort={handleSort}
                searchTerms={data.search?.terms}
                searchSnippets={data.search?.snippets}
              />

              <nav
                aria-label="Пагинация списка откликов"
                className="flex flex-col items-center justify-between gap-3 sm:flex-row"
              >
                <p className="text-sm text-slate-600">
                  Показано{' '}
                  <span className="font-medium text-slate-900 tabular-nums">
                    {from}–{to}
                  </span>{' '}
                  из <span className="font-medium text-slate-900 tabular-nums">{formatNumber(total)}</span>
                </p>
                <div className="flex items-center gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => updateFilters({ page: page - 1 })}
                    disabled={page <= 1}
                  >
                    <ChevronLeft className="size-4" aria-hidden="true" />
                    Назад
                  </Button>
                  <span className="px-1 text-sm text-slate-600 tabular-nums" aria-current="page">
                    Стр. {page} из {pages}
                  </span>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => updateFilters({ page: page + 1 })}
                    disabled={page >= pages}
                  >
                    Вперёд
                    <ChevronRight className="size-4" aria-hidden="true" />
                  </Button>
                </div>
              </nav>
            </>
          ) : (
            <ApplicationsKanban
              items={data.items}
              highlightedStatus={filters.status}
              onMove={(application, target) => void handleMove(application, target)}
            />
          )}
        </div>
      ) : null}
    </div>
  )
}
