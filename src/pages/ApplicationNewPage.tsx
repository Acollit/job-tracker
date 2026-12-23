import { Link, useNavigate } from 'react-router'
import { ChevronLeft } from 'lucide-react'
import { ApplicationForm } from '../components/applications/ApplicationForm'

export default function ApplicationNewPage() {
  const navigate = useNavigate()

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div>
        <Link
          to="/applications"
          className="inline-flex items-center gap-1 rounded-md text-sm font-medium text-slate-600 transition-colors hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
        >
          <ChevronLeft className="size-4" aria-hidden="true" />
          Все отклики
        </Link>
        <h1 className="mt-3 text-2xl font-semibold tracking-tight text-slate-900 sm:text-[28px]">Новый отклик</h1>
        <p className="mt-1 text-sm leading-relaxed text-slate-600">
          Запишите вакансию, на которую откликаетесь или планируете откликнуться. Обязательны только компания и
          должность — остальное можно дополнить позже.
        </p>
      </div>

      <ApplicationForm
        mode="create"
        onSaved={(application) => navigate(`/applications/${application.id}`, { replace: true })}
        onCancel={() => navigate('/applications')}
      />
    </div>
  )
}
