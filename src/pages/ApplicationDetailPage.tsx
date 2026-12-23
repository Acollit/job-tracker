import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { ChevronLeft, ExternalLink, FileQuestion, Trash2 } from 'lucide-react'
import { useDeleteApplicationMutation, useGetApplicationQuery } from '../services/api'
import { useToast } from '../app/hooks'
import { normalizeApiError } from '../lib/errors'
import { applicationToFormValues } from '../lib/schemas'
import { formatDate, formatDateTime } from '../lib/format'
import { Button } from '../components/ui/Button'
import { buttonClasses } from '../components/ui/buttonStyles'
import { ConfirmDialog } from '../components/ui/ConfirmDialog'
import { EmptyState } from '../components/ui/EmptyState'
import { ErrorState } from '../components/ui/ErrorState'
import { PageLoader } from '../components/ui/Skeleton'
import { StatusBadge } from '../components/ui/StatusBadge'
import { ApplicationForm } from '../components/applications/ApplicationForm'
import { StatusChanger } from '../components/applications/StatusChanger'
import { StatusHistory } from '../components/applications/StatusHistory'

function ApplicationNotFound() {
  return (
    <EmptyState
      icon={FileQuestion}
      title="Отклик не найден"
      description="Возможно, он был удалён или ссылка ведёт на чужую запись. Откройте список своих откликов."
      action={
        <Link to="/applications" className={buttonClasses({ variant: 'primary' })}>
          К списку откликов
        </Link>
      }
    />
  )
}

export default function ApplicationDetailPage() {
  const params = useParams()
  const navigate = useNavigate()
  const notify = useToast().notify
  const id = Number(params.id)
  const isValidId = Number.isInteger(id) && id > 0

  const { data: application, isLoading, isError, error, refetch, isFetching } = useGetApplicationQuery(id, {
    skip: !isValidId,
  })
  const [deleteApplication, { isLoading: deleting }] = useDeleteApplicationMutation()
  const [confirmOpen, setConfirmOpen] = useState(false)

  if (!isValidId) {
    return <ApplicationNotFound />
  }

  if (isLoading) {
    return <PageLoader label="Загружаем отклик…" />
  }

  if (isError || !application) {
    const normalized = normalizeApiError(error)
    if (normalized.status === 404) {
      return <ApplicationNotFound />
    }
    return (
      <ErrorState
        title="Не удалось загрузить отклик"
        message={normalized.message}
        onRetry={() => void refetch()}
        retrying={isFetching}
      />
    )
  }

  const handleDelete = async () => {
    try {
      await deleteApplication(application.id).unwrap()
      setConfirmOpen(false)
      notify('success', 'Отклик удалён')
      navigate('/applications', { replace: true })
    } catch (deleteError) {
      setConfirmOpen(false)
      notify('error', normalizeApiError(deleteError).message)
    }
  }

  return (
    <div className="space-y-5">
      <div>
        <Link
          to="/applications"
          className="inline-flex items-center gap-1 rounded-md text-sm font-medium text-slate-600 transition-colors hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
        >
          <ChevronLeft className="size-4" aria-hidden="true" />
          Все отклики
        </Link>
      </div>

      <header className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:flex-row sm:items-start sm:justify-between sm:p-6">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <h1 className="text-2xl font-semibold tracking-tight break-words text-slate-900">{application.company}</h1>
            <StatusBadge status={application.status} />
          </div>
          <p className="mt-1 text-base text-slate-700">{application.position}</p>
          <p className="mt-2 text-xs text-slate-500">
            Создан {formatDate(application.createdAt)} · обновлён {formatDateTime(application.updatedAt)}
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {application.vacancyUrl !== '' && (
            <a
              href={application.vacancyUrl}
              target="_blank"
              rel="noopener noreferrer"
              className={buttonClasses({ variant: 'secondary', size: 'sm' })}
            >
              <ExternalLink className="size-4" aria-hidden="true" />
              Вакансия
              <span className="sr-only">(откроется в новой вкладке)</span>
            </a>
          )}
          <Button variant="dangerOutline" size="sm" onClick={() => setConfirmOpen(true)}>
            <Trash2 className="size-4" aria-hidden="true" />
            Удалить
          </Button>
        </div>
      </header>

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0">
          <ApplicationForm
            key={application.id}
            mode="edit"
            applicationId={application.id}
            initialValues={applicationToFormValues(application)}
            onSaved={() => undefined}
            onCancel={() => navigate('/applications')}
          />
        </div>

        <aside className="min-w-0 space-y-4" aria-label="Статус и история отклика">
          <StatusChanger application={application} />
          <StatusHistory history={application.history} />
        </aside>
      </div>

      <ConfirmDialog
        open={confirmOpen}
        title="Удалить отклик?"
        description={`«${application.company} — ${application.position}» и история его статусов будут удалены без возможности восстановления.`}
        confirmLabel="Удалить"
        cancelLabel="Оставить"
        danger
        loading={deleting}
        onConfirm={() => void handleDelete()}
        onClose={() => setConfirmOpen(false)}
      />
    </div>
  )
}
