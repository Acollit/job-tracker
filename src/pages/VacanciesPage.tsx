import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Briefcase,
  Check,
  Clock,
  ExternalLink,
  MapPin,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  SearchX,
  WifiOff,
} from 'lucide-react'
import type { HhVacancy } from '../types'
import {
  emptyHhSearchFormValues,
  formatVacancySalary,
  HH_EXPERIENCE_OPTIONS,
  hhFiltersToSearchParams,
  HH_MAX_PAGE,
  hhQueryFromFilters,
  hhSearchFormSchema,
  hhVacancyToApplication,
  parseHhSearchParams,
  type HhSearchFormValues,
} from '../lib/hh'
import { formatCount, formatDate } from '../lib/format'
import { normalizeApiError } from '../lib/errors'
import type { NormalizedApiError } from '../lib/errors'
import { cx } from '../lib/cx'
import { useToast } from '../app/hooks'
import {
  useCreateApplicationMutation,
  useSearchHhVacanciesQuery,
} from '../services/api'
import { Button } from '../components/ui/Button'
import { buttonClasses } from '../components/ui/buttonStyles'
import { EmptyState } from '../components/ui/EmptyState'
import { ErrorState } from '../components/ui/ErrorState'
import { Field, Input, Select } from '../components/ui/FormControls'
import { Skeleton } from '../components/ui/Skeleton'

const VACANCY_WORDS: [string, string, string] = ['вакансия', 'вакансии', 'вакансий']

function HhSearchSkeleton() {
  return (
    <div role="status" aria-live="polite" className="space-y-3">
      <span className="sr-only">Ищем вакансии на hh.ru…</span>
      {[0, 1, 2].map((key) => (
        <div
          key={key}
          aria-hidden="true"
          className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 flex-1 space-y-2">
              <Skeleton className="h-5 w-2/3" />
              <Skeleton className="h-4 w-1/3" />
            </div>
            <Skeleton className="h-7 w-40" />
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <Skeleton className="h-5 w-24" />
            <Skeleton className="h-5 w-28" />
            <Skeleton className="h-5 w-32" />
          </div>
          <Skeleton className="mt-4 h-4 w-full" />
          <Skeleton className="mt-2 h-4 w-4/5" />
        </div>
      ))}
    </div>
  )
}

interface HhErrorStateProps {
  error: NormalizedApiError
  onRetry: () => void
  retrying: boolean
}

function HhErrorState({ error, onRetry, retrying }: HhErrorStateProps) {
  if (error.code === 'HH_NOT_CONFIGURED') {
    return (
      <div
        role="status"
        className="rounded-2xl border border-amber-200 bg-amber-50/70 px-5 py-6 text-center sm:px-8 sm:py-8"
      >
        <span className="mx-auto flex size-12 items-center justify-center rounded-full bg-amber-100 text-amber-700">
          <WifiOff className="size-6" aria-hidden="true" />
        </span>
        <h2 className="mt-4 text-base font-semibold text-slate-900">Поиск hh.ru пока не подключён</h2>
        <p className="mx-auto mt-2 max-w-xl text-sm leading-relaxed text-slate-600">
          Интеграция уже в трекере, но у API нет ключей приложения hh.ru. Чтобы включить поиск,
          администратору нужно зарегистрировать приложение на{' '}
          <a
            href="https://dev.hh.ru/"
            target="_blank"
            rel="noopener noreferrer"
            className="font-medium text-indigo-700 underline decoration-indigo-300 underline-offset-2 hover:text-indigo-900"
          >
            dev.hh.ru
          </a>{' '}
          и задать переменные окружения <code className="rounded bg-white/80 px-1 py-0.5 text-xs">HH_CLIENT_ID</code> и{' '}
          <code className="rounded bg-white/80 px-1 py-0.5 text-xs">HH_CLIENT_SECRET</code> или готовый{' '}
          <code className="rounded bg-white/80 px-1 py-0.5 text-xs">HH_ACCESS_TOKEN</code>.
        </p>
        <p className="mx-auto mt-2 max-w-xl text-sm leading-relaxed text-slate-600">
          Остальные разделы работают как обычно: до подключения вакансии можно добавлять в трекер вручную.
        </p>
        <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
          <Button
            variant="secondary"
            onClick={onRetry}
            loading={retrying}
            leftIcon={<RefreshCw className="size-4" aria-hidden="true" />}
          >
            Проверить снова
          </Button>
          <Link to="/applications/new" className={buttonClasses({ variant: 'ghost', size: 'md' })}>
            Добавить отклик вручную
          </Link>
        </div>
      </div>
    )
  }

  if (error.code === 'HH_AUTH_FAILED') {
    return (
      <div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50/70 px-5 py-6 text-center sm:px-8 sm:py-8">
        <span className="mx-auto flex size-12 items-center justify-center rounded-full bg-rose-100 text-rose-600">
          <AlertTriangle className="size-6" aria-hidden="true" />
        </span>
        <h2 className="mt-4 text-base font-semibold text-slate-900">hh.ru не принял ключи приложения</h2>
        <p className="mx-auto mt-2 max-w-xl text-sm leading-relaxed text-slate-600">{error.message}</p>
        <p className="mx-auto mt-2 max-w-xl text-sm leading-relaxed text-slate-600">
          Сверьте ключи приложения в личном кабинете dev.hh.ru с переменными окружения API трекера и попробуйте снова.
        </p>
        <Button
          variant="secondary"
          className="mt-5"
          onClick={onRetry}
          loading={retrying}
          leftIcon={<RefreshCw className="size-4" aria-hidden="true" />}
        >
          Повторить запрос
        </Button>
      </div>
    )
  }

  let title = 'Не удалось получить вакансии'
  if (error.code === 'HH_RATE_LIMITED' || error.code === 'RATE_LIMITED') title = 'hh.ru ограничил частоту запросов'
  else if (error.code === 'HH_UNAVAILABLE') title = 'hh.ru временно недоступен'
  else if (error.code === 'HH_BAD_REQUEST') title = 'hh.ru не принял параметры поиска'
  else if (error.code === 'VALIDATION_ERROR') title = 'Проверьте параметры поиска'

  return <ErrorState title={title} message={error.message} onRetry={onRetry} retrying={retrying} />
}

interface VacancyCardProps {
  vacancy: HhVacancy
  trackedId: number | null
  adding: boolean
  addDisabled: boolean
  onAdd: (vacancy: HhVacancy) => void
}

function VacancyCard({ vacancy, trackedId, adding, addDisabled, onAdd }: VacancyCardProps) {
  const titleId = `hh-vacancy-${vacancy.id}-title`
  const hasSalary =
    vacancy.currency !== null && (vacancy.salaryFrom !== null || vacancy.salaryTo !== null)
  const hasMeta = vacancy.area !== '' || vacancy.experience !== '' || vacancy.employment !== '' || vacancy.workFormat !== ''
  const hasSnippet = vacancy.snippetRequirement !== '' || vacancy.snippetResponsibility !== ''

  return (
    <article
      aria-labelledby={titleId}
      className="flex min-w-0 flex-col rounded-2xl border border-slate-200 bg-white p-4 shadow-xs transition-shadow hover:shadow-md sm:p-5"
    >
      <div className="flex min-w-0 flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="min-w-0 flex-1 basis-56">
          <h3 id={titleId} className="text-base leading-snug font-semibold text-slate-900">
            <a
              href={vacancy.url}
              target="_blank"
              rel="noopener noreferrer"
              className="break-words rounded-sm transition-colors hover:text-indigo-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
            >
              {vacancy.name}
              <ExternalLink className="ml-1 inline size-3.5 align-baseline text-slate-400" aria-hidden="true" />
              <span className="sr-only"> (открыть на hh.ru в новой вкладке)</span>
            </a>
          </h3>
          <p className="mt-1 text-sm font-medium break-words text-slate-700">{vacancy.company}</p>
        </div>
        <p
          className={cx(
            'max-w-full rounded-lg px-2.5 py-1 text-sm break-words',
            hasSalary ? 'bg-emerald-50 font-semibold text-emerald-800' : 'bg-slate-100 text-slate-500',
          )}
        >
          {formatVacancySalary(vacancy)}
        </p>
      </div>

      {hasMeta && (
        <ul aria-label="Условия вакансии" className="mt-3 flex flex-wrap gap-1.5 text-xs text-slate-600">
          {vacancy.area !== '' && (
            <li className="inline-flex max-w-full items-center gap-1 rounded-md bg-slate-100 px-2 py-1">
              <MapPin className="size-3.5 shrink-0 text-slate-400" aria-hidden="true" />
              <span className="min-w-0 break-words">{vacancy.area}</span>
            </li>
          )}
          {vacancy.experience !== '' && (
            <li className="inline-flex max-w-full items-center gap-1 rounded-md bg-slate-100 px-2 py-1">
              <Clock className="size-3.5 shrink-0 text-slate-400" aria-hidden="true" />
              <span className="min-w-0 break-words">{vacancy.experience}</span>
            </li>
          )}
          {vacancy.employment !== '' && (
            <li className="inline-flex max-w-full items-center gap-1 rounded-md bg-slate-100 px-2 py-1">
              <Briefcase className="size-3.5 shrink-0 text-slate-400" aria-hidden="true" />
              <span className="min-w-0 break-words">{vacancy.employment}</span>
            </li>
          )}
          {vacancy.workFormat !== '' && (
            <li className="inline-flex max-w-full items-center gap-1 rounded-md bg-slate-100 px-2 py-1">
              <span className="min-w-0 break-words">{vacancy.workFormat}</span>
            </li>
          )}
        </ul>
      )}

      {hasSnippet && (
        <dl className="mt-3 space-y-1.5 text-sm leading-relaxed text-slate-600">
          {vacancy.snippetRequirement !== '' && (
            <div className="break-words">
              <dt className="inline font-medium text-slate-800">Требования: </dt>
              <dd className="inline">{vacancy.snippetRequirement}</dd>
            </div>
          )}
          {vacancy.snippetResponsibility !== '' && (
            <div className="break-words">
              <dt className="inline font-medium text-slate-800">Обязанности: </dt>
              <dd className="inline">{vacancy.snippetResponsibility}</dd>
            </div>
          )}
        </dl>
      )}

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
        <p className="text-xs text-slate-500">
          {vacancy.publishedAt !== '' ? `Опубликовано ${formatDate(vacancy.publishedAt)}` : 'Источник: hh.ru'}
        </p>
        {trackedId !== null ? (
          <Link
            to={`/applications/${trackedId}`}
            aria-label={`В трекере: ${vacancy.name}`}
            title="Открыть отклик в трекере"
            className={buttonClasses({ variant: 'secondary', size: 'sm' })}
          >
            <Check className="size-4 text-emerald-600" aria-hidden="true" />
            В трекере
          </Link>
        ) : (
          <Button
            size="sm"
            onClick={() => onAdd(vacancy)}
            loading={adding}
            disabled={addDisabled}
            aria-label={`Добавить в трекер: ${vacancy.name}`}
            leftIcon={<Plus className="size-4" aria-hidden="true" />}
          >
            Добавить в трекер
          </Button>
        )}
      </div>
    </article>
  )
}

interface HhPaginationProps {
  page: number
  pages: number
  onChange: (page: number) => void
}

function HhPagination({ page, pages, onChange }: HhPaginationProps) {
  return (
    <nav
      aria-label="Пагинация вакансий hh.ru"
      className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-3 py-2.5 sm:px-4"
    >
      <Button
        variant="secondary"
        size="sm"
        onClick={() => onChange(page - 1)}
        disabled={page <= 1}
        leftIcon={<ArrowLeft className="size-4" aria-hidden="true" />}
      >
        Назад
      </Button>
      <span className="text-sm text-slate-600">
        Страница {page} из {pages}
      </span>
      <Button
        variant="secondary"
        size="sm"
        onClick={() => onChange(page + 1)}
        disabled={page >= pages}
      >
        Вперёд
        <ArrowRight className="size-4" aria-hidden="true" />
      </Button>
    </nav>
  )
}

export default function VacanciesPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const notify = useToast().notify
  const parsed = useMemo(() => parseHhSearchParams(searchParams), [searchParams])
  const { filters: urlFilters, page, active } = parsed

  const query = useMemo(
    () => (active ? hhQueryFromFilters(urlFilters, page) : null),
    [active, page, urlFilters],
  )

  const form = useForm<HhSearchFormValues>({
    resolver: zodResolver(hhSearchFormSchema),
    defaultValues: emptyHhSearchFormValues(),
    values: urlFilters,
  })
  const watched = form.watch()
  const hasAnyFilter =
    watched.text !== '' ||
    watched.area !== '' ||
    watched.salary !== '' ||
    watched.experience !== '' ||
    watched.onlyWithSalary

  const search = useSearchHhVacanciesQuery(query ?? { text: '' }, { skip: query === null })
  const [createApplication] = useCreateApplicationMutation()
  const [addingId, setAddingId] = useState<string | null>(null)
  const [addedIds, setAddedIds] = useState<Record<string, number>>({})
  const resultsRef = useRef<HTMLElement>(null)
  const previousPageRef = useRef(page)

  useEffect(() => {
    if (previousPageRef.current === page) return
    previousPageRef.current = page
    const node = resultsRef.current
    if (!node) return
    const reduceMotion =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    node.scrollIntoView?.({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' })
  }, [page])

  const onSubmit = (values: HhSearchFormValues) => {
    const params = hhFiltersToSearchParams(values, 1)
    form.reset(parseHhSearchParams(params).filters)
    setSearchParams(params)
  }

  const handleReset = () => {
    form.reset(emptyHhSearchFormValues())
    setSearchParams(new URLSearchParams())
  }

  const goToPage = (nextPage: number) => {
    const next = Math.min(HH_MAX_PAGE, Math.max(1, Math.trunc(nextPage)))
    const params = new URLSearchParams(searchParams)
    if (next <= 1) params.delete('page')
    else params.set('page', String(next))
    setSearchParams(params)
  }

  const handleAdd = async (vacancy: HhVacancy) => {
    if (addingId !== null) return
    setAddingId(vacancy.id)
    try {
      const created = await createApplication(hhVacancyToApplication(vacancy)).unwrap()
      setAddedIds((current) => ({ ...current, [vacancy.id]: created.id }))
      notify('success', 'Вакансия добавлена в трекер')
    } catch (error) {
      notify('error', normalizeApiError(error).message)
    } finally {
      setAddingId(null)
    }
  }

  const data = search.data
  const normalizedError = search.isError ? normalizeApiError(search.error) : null
  const retry = () => {
    void search.refetch()
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <header>
        <p className="text-xs font-semibold tracking-wide text-indigo-600 uppercase">Интеграция с hh.ru</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900 sm:text-[28px]">
          Поиск вакансий на hh.ru
        </h1>
        <p className="mt-1 max-w-3xl text-sm leading-relaxed text-slate-600">
          Ищите вакансии через официальный API hh.ru и сохраняйте подходящие в трекер одним нажатием:
          компания, должность, зарплата, регион и требования перенесутся в отклик.
        </p>
      </header>

      <section
        aria-labelledby="hh-search-form-title"
        className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="hh-search-form-title" className="text-base font-semibold text-slate-900">
            Параметры поиска
          </h2>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-600">
            <span className="size-1.5 rounded-full bg-rose-500" aria-hidden="true" />
            hh.ru API
          </span>
        </div>

        <form onSubmit={form.handleSubmit(onSubmit)} noValidate className="mt-4 space-y-4">
          <Field
            id="hh-text"
            label="Запрос"
            error={form.formState.errors.text?.message}
            hint="Должность, технология или ключевые слова — минимум 2 символа"
            required
          >
            <Input
              id="hh-text"
              type="search"
              autoComplete="off"
              enterKeyHint="search"
              placeholder="Например, React-разработчик"
              {...form.register('text')}
            />
          </Field>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Field
              id="hh-area"
              label="Регион"
              error={form.formState.errors.area?.message}
              hint="id региона hh.ru: 1 — Москва, 2 — Санкт-Петербург, 113 — Россия"
            >
              <Input
                id="hh-area"
                inputMode="numeric"
                autoComplete="off"
                placeholder="Например, 1"
                {...form.register('area')}
              />
            </Field>

            <Field
              id="hh-salary"
              label="Зарплата от, ₽"
              error={form.formState.errors.salary?.message}
              hint="Покажем вакансии с зарплатой не ниже суммы"
            >
              <Input
                id="hh-salary"
                inputMode="numeric"
                autoComplete="off"
                placeholder="Например, 150000"
                {...form.register('salary')}
              />
            </Field>

            <Field
              id="hh-experience"
              label="Опыт работы"
              error={form.formState.errors.experience?.message}
            >
              <Select id="hh-experience" {...form.register('experience')}>
                <option value="">Любой опыт</option>
                {HH_EXPERIENCE_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </Select>
            </Field>
          </div>

          <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
            <label htmlFor="hh-only-salary" className="inline-flex items-center gap-2 text-sm text-slate-700">
              <input
                id="hh-only-salary"
                type="checkbox"
                className="size-4 shrink-0 rounded border-slate-300 accent-indigo-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
                {...form.register('onlyWithSalary')}
              />
              Только вакансии с указанной зарплатой
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-4">
            <Button
              type="submit"
              loading={query !== null && search.isFetching}
              leftIcon={<Search className="size-4" aria-hidden="true" />}
            >
              Найти вакансии
            </Button>
            {hasAnyFilter && (
              <Button
                variant="ghost"
                onClick={handleReset}
                leftIcon={<RotateCcw className="size-4" aria-hidden="true" />}
              >
                Сбросить
              </Button>
            )}
          </div>
        </form>
      </section>

      <section ref={resultsRef} aria-labelledby="hh-results-title" className="scroll-mt-24">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 id="hh-results-title" className="text-lg font-semibold tracking-tight text-slate-900">
              Вакансии hh.ru
            </h2>
            {query !== null && data && !search.isLoading && !search.isError && (
              <p role="status" aria-live="polite" className="mt-0.5 text-sm text-slate-600">
                Найдено: {formatCount(data.found, VACANCY_WORDS)}
              </p>
            )}
          </div>
        </div>

        <div className="mt-3">
          {query === null ? (
            <EmptyState
              icon={Briefcase}
              title="Начните с поискового запроса"
              description="Введите должность или технологию и при желании укажите регион, зарплату и опыт. Результаты придут напрямую из API hh.ru, а понравившуюся вакансию можно сразу добавить в трекер."
            />
          ) : search.isLoading ? (
            <HhSearchSkeleton />
          ) : search.isError && normalizedError ? (
            <HhErrorState error={normalizedError} onRetry={retry} retrying={search.isFetching} />
          ) : data ? (
            data.items.length === 0 ? (
              <EmptyState
                icon={SearchX}
                title={data.found === 0 ? 'По запросу ничего не найдено' : 'На этой странице вакансий нет'}
                description={
                  data.found === 0
                    ? 'Попробуйте изменить запрос, регион или зарплату — hh.ru не нашёл подходящих вакансий.'
                    : 'Возможно, страница устарела или hh.ru не вернул вакансии для неё. Вернитесь к началу списка.'
                }
                action={
                  data.found > 0 && page > 1 ? (
                    <Button variant="secondary" onClick={() => goToPage(1)}>
                      К первой странице
                    </Button>
                  ) : undefined
                }
              />
            ) : (
              <>
                <div className="grid gap-3">
                  {data.items.map((vacancy) => (
                    <VacancyCard
                      key={vacancy.id}
                      vacancy={vacancy}
                      trackedId={addedIds[vacancy.id] ?? vacancy.trackedApplicationId}
                      adding={addingId === vacancy.id}
                      addDisabled={addingId !== null}
                      onAdd={(item) => void handleAdd(item)}
                    />
                  ))}
                </div>
                {data.pages > 1 && (
                  <HhPagination page={page} pages={data.pages} onChange={goToPage} />
                )}
              </>
            )
          ) : null}
        </div>
      </section>
    </div>
  )
}
