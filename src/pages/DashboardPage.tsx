import type { ReactNode } from 'react'
import { Link } from 'react-router'
import {
  Award,
  Bell,
  ChevronRight,
  Clock,
  Inbox,
  MessageSquare,
  Plus,
  Send,
  TrendingUp,
  type LucideIcon,
} from 'lucide-react'
import { useGetDashboardQuery } from '../services/api'
import { useAuthUser } from '../components/layout/authContext'
import { funnelToBars } from '../lib/dashboard'
import { daysUntilLabel, formatCount, formatDate, formatDays, formatNumber, formatPercent } from '../lib/format'
import { normalizeApiError } from '../lib/errors'
import { STATUS_META } from '../lib/statuses'
import { cx } from '../lib/cx'
import { buttonClasses } from '../components/ui/buttonStyles'
import { EmptyState } from '../components/ui/EmptyState'
import { ErrorState } from '../components/ui/ErrorState'
import { Skeleton } from '../components/ui/Skeleton'
import { StatusBadge } from '../components/ui/StatusBadge'
import { WeeklyChart } from '../components/dashboard/WeeklyChart'

function StatCard({
  icon: Icon,
  label,
  value,
  hint,
  tone = 'indigo',
}: {
  icon: LucideIcon
  label: string
  value: string
  hint: string
  tone?: 'indigo' | 'sky' | 'emerald' | 'amber'
}) {
  const tones: Record<string, string> = {
    indigo: 'bg-indigo-50 text-indigo-600',
    sky: 'bg-sky-50 text-sky-600',
    emerald: 'bg-emerald-50 text-emerald-600',
    amber: 'bg-amber-50 text-amber-600',
  }
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm font-medium text-slate-500">{label}</p>
        <span className={cx('flex size-9 shrink-0 items-center justify-center rounded-xl', tones[tone])}>
          <Icon className="size-[18px]" aria-hidden="true" />
        </span>
      </div>
      <p className="mt-1.5 text-2xl font-semibold tracking-tight text-slate-900 tabular-nums">{value}</p>
      <p className="mt-1 text-xs leading-relaxed text-slate-500">{hint}</p>
    </div>
  )
}

function Card({
  title,
  description,
  action,
  children,
  className,
}: {
  title: string
  description?: string
  action?: ReactNode
  children: ReactNode
  className?: string
}) {
  return (
    <section className={cx('flex min-w-0 flex-col rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5', className)}>
      <div className="mb-4 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-base font-semibold text-slate-900">{title}</h2>
          {description && <p className="mt-0.5 text-xs leading-relaxed text-slate-500">{description}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  )
}

function DashboardSkeleton() {
  return (
    <div aria-busy="true" aria-label="Загружаем дашборд" className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }, (_, index) => (
          <div key={index} className="rounded-2xl border border-slate-200 bg-white p-5">
            <Skeleton className="h-4 w-24" />
            <Skeleton className="mt-3 h-8 w-20" />
            <Skeleton className="mt-3 h-3 w-32" />
          </div>
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 lg:col-span-1">
          <Skeleton className="h-5 w-28" />
          <div className="mt-5 space-y-4">
            {Array.from({ length: 6 }, (_, index) => (
              <div key={index}>
                <Skeleton className="h-3.5 w-36" />
                <Skeleton className="mt-2 h-2.5 w-full" />
              </div>
            ))}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5 lg:col-span-2">
          <Skeleton className="h-5 w-44" />
          <Skeleton className="mt-5 h-56 w-full" />
        </div>
      </div>
    </div>
  )
}

export default function DashboardPage() {
  const user = useAuthUser()
  const { data: dashboard, isLoading, isError, error, refetch, isFetching } = useGetDashboardQuery()

  const greetingName = user.name.trim().split(/\s+/)[0]

  if (isLoading) {
    return (
      <div className="space-y-6">
        <div>
          <Skeleton className="h-8 w-56" />
          <Skeleton className="mt-2 h-4 w-80" />
        </div>
        <DashboardSkeleton />
      </div>
    )
  }

  if (isError || !dashboard) {
    const normalized = normalizeApiError(error)
    return (
      <ErrorState
        title="Не удалось загрузить дашборд"
        message={normalized.message}
        onRetry={() => void refetch()}
        retrying={isFetching}
      />
    )
  }

  if (dashboard.totals.total === 0) {
    return (
      <div className="space-y-6">
        <PageHeading greetingName={greetingName} />
        <EmptyState
          icon={Inbox}
          title="Пока нет ни одного отклика"
          description="Добавьте первую вакансию — и здесь появится воронка статусов, конверсия, активность по неделям и напоминания."
          action={
            <Link to="/applications/new" className={buttonClasses({ size: 'md' })}>
              <Plus className="size-4" aria-hidden="true" />
              Добавить первый отклик
            </Link>
          }
        />
      </div>
    )
  }

  const { totals, conversion, responseTime, weekly, sources, attention, recent, funnel } = dashboard
  const bars = funnelToBars(funnel)
  const appliedTotal = totals.applied
  const appliedShare = totals.total > 0 ? (appliedTotal / totals.total) * 100 : 0

  return (
    <div className="space-y-6">
      <PageHeading greetingName={greetingName} />

      <section aria-label="Ключевые показатели">
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard
            icon={Inbox}
            label="Всего откликов"
            value={formatNumber(totals.total)}
            hint={`Активных сейчас: ${totals.active}`}
          />
          <StatCard
            icon={Send}
            label="Отклик отправлен"
            value={formatNumber(totals.applied)}
            hint={`${formatPercent(appliedShare)} от всех записей`}
            tone="sky"
          />
          <StatCard
            icon={MessageSquare}
            label="Ответили"
            value={formatNumber(totals.responded)}
            hint={`${formatPercent(conversion.responseRate)} от отправленных откликов`}
            tone="amber"
          />
          <StatCard
            icon={Award}
            label="Офферы"
            value={formatNumber(totals.offers)}
            hint={`${formatPercent(conversion.offerRate)} от отправленных откликов`}
            tone="emerald"
          />
        </div>
      </section>

      <section aria-label="Конверсия и сроки">
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
            <p className="flex items-center gap-2 text-sm font-medium text-slate-500">
              <TrendingUp className="size-4 text-indigo-500" aria-hidden="true" />
              Дошли до интервью
            </p>
            <p className="mt-1.5 text-2xl font-semibold tracking-tight text-slate-900 tabular-nums">
              {formatPercent(conversion.interviewRate)}
            </p>
            <p className="mt-1 text-xs leading-relaxed text-slate-500">Доля откликов с хотя бы одним интервью</p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
            <p className="flex items-center gap-2 text-sm font-medium text-slate-500">
              <Award className="size-4 text-emerald-500" aria-hidden="true" />
              Конверсия в оффер
            </p>
            <p className="mt-1.5 text-2xl font-semibold tracking-tight text-slate-900 tabular-nums">
              {formatPercent(conversion.offerRate)}
            </p>
            <p className="mt-1 text-xs leading-relaxed text-slate-500">
              Доля откликов, дошедших до оффера: {formatNumber(totals.offers)} из {formatNumber(appliedTotal)}
            </p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
            <p className="flex items-center gap-2 text-sm font-medium text-slate-500">
              <Clock className="size-4 text-amber-500" aria-hidden="true" />
              Среднее время до ответа
            </p>
            <p className="mt-1.5 text-2xl font-semibold tracking-tight text-slate-900 tabular-nums">
              {formatDays(responseTime.averageDays)}
            </p>
            <p className="mt-1 text-xs leading-relaxed text-slate-500">
              {responseTime.sampleSize > 0
                ? `По ${formatCount(responseTime.sampleSize, ['ответу', 'ответам', 'ответам'])} работодателей`
                : 'Пока нет ответов, по которым можно посчитать срок'}
            </p>
          </div>
        </div>
      </section>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card
          title="Воронка откликов"
          description="Сколько откликов дошли до каждого этапа"
          className="lg:col-span-1"
        >
          <ol className="space-y-4">
            {bars.map((stage, index) => {
              const previous = index === 0 ? null : bars[index - 1]
              const stepConversion = previous && previous.count > 0 ? (stage.count / previous.count) * 100 : null
              return (
                <li key={stage.stage}>
                  <div className="flex items-baseline justify-between gap-3 text-sm">
                    <span className="font-medium text-slate-700">{stage.label}</span>
                    <span className="tabular-nums text-slate-900">
                      <span className="font-semibold">{formatNumber(stage.count)}</span>
                      {stepConversion !== null && (
                        <span className="ml-2 text-xs text-slate-500">{formatPercent(Math.round(stepConversion))}</span>
                      )}
                    </span>
                  </div>
                  <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-slate-100">
                    <div
                      className={cx('h-full rounded-full', STATUS_META[stage.stage].bar)}
                      style={{ width: `${stage.width}%` }}
                    />
                  </div>
                </li>
              )
            })}
          </ol>
          <p className="mt-5 border-t border-slate-100 pt-3 text-xs leading-relaxed text-slate-500">
            Этапы кумулятивные: отклик учитывается на этапе, если статус когда-либо был достигнут. Процент справа —
            переход с предыдущего этапа.
          </p>
        </Card>

        <Card
          title="Активность по неделям"
          description="Отправленные отклики за последние 8 недель"
          className="lg:col-span-2"
        >
          <WeeklyChart weekly={weekly} />
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card
          title="Требуют внимания"
          description="Напоминания на сегодня, просроченные и на ближайшие 3 дня"
          action={
            attention.length > 0 ? (
              <span className="inline-flex min-w-7 items-center justify-center rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800">
                {attention.length}
              </span>
            ) : undefined
          }
        >
          {attention.length === 0 ? (
            <p className="flex items-center gap-2 rounded-xl bg-emerald-50 px-3.5 py-3 text-sm leading-relaxed text-emerald-800">
              <Bell className="size-4 shrink-0" aria-hidden="true" />
              Срочных напоминаний нет. Загляните позже или добавьте следующее действие в отклик.
            </p>
          ) : (
            <ul className="space-y-2">
              {attention.map((item) => {
                const overdue = item.daysUntil < 0
                const today = item.daysUntil === 0
                return (
                  <li key={item.id}>
                    <Link
                      to={`/applications/${item.id}`}
                      className="group flex items-start justify-between gap-3 rounded-xl border border-slate-200 p-3 transition-colors hover:border-indigo-200 hover:bg-indigo-50/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
                    >
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-medium text-slate-900">{item.company}</span>
                        <span className="mt-0.5 block truncate text-xs text-slate-500">{item.position}</span>
                        <span className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                          <StatusBadge status={item.status} size="sm" />
                          <span className="text-slate-500">{formatDate(item.nextActionAt)}</span>
                        </span>
                        {item.nextActionNote && (
                          <span className="mt-1.5 block text-xs leading-relaxed text-slate-600">
                            {item.nextActionNote}
                          </span>
                        )}
                      </span>
                      <span
                        className={cx(
                          'shrink-0 rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap',
                          overdue
                            ? 'bg-rose-100 text-rose-800'
                            : today
                              ? 'bg-amber-100 text-amber-900'
                              : 'bg-indigo-50 text-indigo-700',
                        )}
                      >
                        {daysUntilLabel(item.daysUntil)}
                      </span>
                    </Link>
                  </li>
                )
              })}
            </ul>
          )}
        </Card>

        <Card title="Источники" description="Откуда пришли отклики и как отвечали">
          <ul className="space-y-3.5">
            {sources.map((source) => {
              const share = source.total > 0 ? Math.round((source.responded / source.total) * 100) : 0
              return (
                <li key={source.source}>
                  <div className="flex items-baseline justify-between gap-3 text-sm">
                    <span className="min-w-0 truncate font-medium text-slate-700">{source.source}</span>
                    <span className="shrink-0 text-xs text-slate-500 tabular-nums">
                      {formatCount(source.total, ['отклик', 'отклика', 'откликов'])} ·{' '}
                      {formatCount(source.responded, ['ответ', 'ответа', 'ответов'])}
                    </span>
                  </div>
                  <div className="mt-1.5 flex items-center gap-2">
                    <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100">
                      <div className="h-full rounded-full bg-sky-500" style={{ width: `${share}%` }} />
                    </div>
                    <span className="w-10 text-right text-xs font-medium text-slate-600 tabular-nums">{share}%</span>
                  </div>
                </li>
              )
            })}
          </ul>
          <p className="mt-4 border-t border-slate-100 pt-3 text-xs leading-relaxed text-slate-500">
            Доля ответивших работодателей по каждому источнику.
          </p>
        </Card>

        <Card
          title="Последние изменения"
          description="Отклики, которые вы меняли последними"
          action={
            <Link
              to="/applications"
              className="inline-flex items-center gap-0.5 rounded-md text-xs font-medium text-indigo-700 hover:text-indigo-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
            >
              Все отклики
              <ChevronRight className="size-4" aria-hidden="true" />
            </Link>
          }
        >
          <ul className="divide-y divide-slate-100">
            {recent.map((application) => (
              <li key={application.id}>
                <Link
                  to={`/applications/${application.id}`}
                  className="group flex items-center justify-between gap-3 rounded-lg px-1 py-2.5 transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
                >
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium text-slate-900">{application.company}</span>
                    <span className="mt-0.5 block truncate text-xs text-slate-500">
                      {application.position} · {formatDate(application.updatedAt)}
                    </span>
                  </span>
                  <StatusBadge status={application.status} size="sm" className="shrink-0" />
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </div>
  )
}

function PageHeading({ greetingName }: { greetingName: string }) {
  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900 sm:text-[28px]">
          {greetingName ? `Привет, ${greetingName}!` : 'Дашборд'}
        </h1>
        <p className="mt-1 text-sm leading-relaxed text-slate-600">
          Коротко о том, как продвигается поиск работы: воронка, конверсия, активность и напоминания.
        </p>
      </div>
      <div className="flex items-center gap-2">
        <Link to="/applications" className={buttonClasses({ variant: 'secondary', size: 'sm' })}>
          Все отклики
        </Link>
        <Link to="/applications/new" className={buttonClasses({ size: 'sm' })}>
          <Plus className="size-4" aria-hidden="true" />
          Добавить отклик
        </Link>
      </div>
    </div>
  )
}
