import { useId, useState, type KeyboardEvent } from 'react'
import { AlertCircle, CheckCircle2, Info, Link2, Sparkles } from 'lucide-react'
import { usePreviewVacancyMutation } from '../../services/api'
import { normalizeApiError } from '../../lib/errors'
import { inferVacancySource, isHttpUrl } from '../../lib/vacancyUrl'
import { cx } from '../../lib/cx'
import { CURRENCIES, type VacancyPreview } from '../../types'
import type { ApplicationFormValues } from '../../lib/schemas'
import { Button } from '../ui/Button'
import { Field, Input } from '../ui/FormControls'

interface QuickAddByUrlProps {
  onFill: (values: Partial<ApplicationFormValues>) => void
  disabled?: boolean
}

interface Feedback {
  kind: 'success' | 'info' | 'error'
  text: string
}

const CURRENCY_CODES = new Set<string>(CURRENCIES)

/**
 * Значения формы по разобранной вакансии. Поля вакансии перезаписываются целиком
 * (в том числе очищаются, если на новой странице зарплаты или стека нет), чтобы
 * данные от разных вакансий не смешивались.
 */
function previewToFormValues(preview: VacancyPreview, submittedUrl: string): Partial<ApplicationFormValues> {
  return {
    vacancyUrl: submittedUrl,
    source: preview.source,
    company: preview.company,
    position: preview.position,
    salaryMin: preview.salaryMin === null ? '' : String(preview.salaryMin),
    salaryMax: preview.salaryMax === null ? '' : String(preview.salaryMax),
    currency: CURRENCY_CODES.has(preview.currency) ? (preview.currency as ApplicationFormValues['currency']) : 'RUB',
    stack: preview.stack.join(', '),
    location: preview.location,
  }
}

/**
 * Блок «Быстрое добавление по ссылке» над формой нового отклика: сервер разбирает
 * страницу вакансии (hh.ru, Хабр Карьера) и подставляет поля, пользователь проверяет их перед сохранением.
 */
export function QuickAddByUrl({ onFill, disabled = false }: QuickAddByUrlProps) {
  const fieldId = useId()
  const feedbackId = `${fieldId}-feedback`
  const [url, setUrl] = useState('')
  const [urlError, setUrlError] = useState<string | undefined>(undefined)
  const [feedback, setFeedback] = useState<Feedback | null>(null)
  const [preview, { isLoading }] = usePreviewVacancyMutation()

  const busy = disabled || isLoading

  const runPreview = async () => {
    const submittedUrl = url.trim()
    setFeedback(null)

    let localError: string | undefined
    if (submittedUrl === '') localError = 'Вставьте ссылку на вакансию'
    else if (submittedUrl.length > 500) localError = 'Не более 500 символов'
    else if (!isHttpUrl(submittedUrl)) localError = 'Укажите корректную ссылку (http:// или https://)'
    if (localError) {
      setUrlError(localError)
      return
    }
    setUrlError(undefined)

    const inferredSource = inferVacancySource(submittedUrl)
    try {
      const result = await preview({ url: submittedUrl }).unwrap()
      onFill(previewToFormValues(result, submittedUrl))
      setFeedback({
        kind: 'success',
        text: 'Поля заполнены по ссылке — проверьте их и дополните перед сохранением.',
      })
    } catch (error) {
      const normalized = normalizeApiError(error)
      if (normalized.fields.url) {
        setUrlError(normalized.fields.url)
        return
      }
      // Ссылку не теряем: даже если площадка не поддерживается или недоступна, она попадёт в форму.
      onFill({ vacancyUrl: submittedUrl, ...(inferredSource !== '' ? { source: inferredSource } : {}) })
      const soft = normalized.code === 'VACANCY_UNSUPPORTED' || normalized.code === 'VACANCY_NOT_PARSED'
      setFeedback({ kind: soft ? 'info' : 'error', text: normalized.message })
    }
  }

  const onUrlKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== 'Enter' || event.nativeEvent.isComposing) return
    // Enter в поле ссылки запускает автозаполнение, а не отправку всей формы отклика.
    event.preventDefault()
    if (!busy) void runPreview()
  }

  const FeedbackIcon = feedback?.kind === 'success' ? CheckCircle2 : feedback?.kind === 'info' ? Info : AlertCircle

  return (
    // Карточка живёт внутри формы отклика; своя <form> здесь дала бы вложенную форму.
    <section
      aria-labelledby={`${fieldId}-heading`}
      className="rounded-2xl border border-indigo-200 bg-indigo-50/70 p-4 shadow-xs sm:p-5"
    >
      <div className="flex items-start gap-3">
        <span
          className="grid size-9 shrink-0 place-items-center rounded-xl bg-indigo-600 text-white shadow-sm"
          aria-hidden="true"
        >
          <Sparkles className="size-4" />
        </span>
        <div className="min-w-0">
          <h2 id={`${fieldId}-heading`} className="text-base font-semibold text-slate-900">
            Быстрое добавление по ссылке
          </h2>
          <p className="mt-0.5 text-xs leading-relaxed text-slate-600">
            Вставьте ссылку на вакансию с hh.ru или Хабр Карьеры — компания, должность, зарплата, локация и стек
            подставятся в форму. Проверьте их перед сохранением.
          </p>
        </div>
      </div>

      <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-start">
        <Field
          id={`${fieldId}-url`}
          label="Ссылка на вакансию для автозаполнения"
          error={urlError}
          className="min-w-0 flex-1"
        >
          <Input
            id={`${fieldId}-url`}
            type="url"
            inputMode="url"
            autoComplete="off"
            placeholder="https://hh.ru/vacancy/…"
            maxLength={500}
            value={url}
            disabled={busy}
            aria-describedby={feedback ? feedbackId : undefined}
            onKeyDown={onUrlKeyDown}
            onChange={(event) => {
              setUrl(event.target.value)
              if (urlError) setUrlError(undefined)
            }}
          />
        </Field>
        <Button
          type="button"
          variant="primary"
          loading={isLoading}
          disabled={busy}
          leftIcon={<Link2 className="size-4" aria-hidden="true" />}
          className={cx('w-full sm:mt-7 sm:w-auto sm:shrink-0')}
          onClick={() => void runPreview()}
        >
          {isLoading ? 'Заполняем…' : 'Заполнить по ссылке'}
        </Button>
      </div>

      {feedback && (
        <p
          id={feedbackId}
          role={feedback.kind === 'error' ? 'alert' : 'status'}
          className={cx(
            'mt-3 flex items-start gap-2 rounded-xl border bg-white/80 px-3 py-2 text-xs leading-relaxed',
            feedback.kind === 'success' && 'border-emerald-200 text-emerald-800',
            feedback.kind === 'info' && 'border-slate-200 text-slate-700',
            feedback.kind === 'error' && 'border-rose-200 text-rose-700',
          )}
        >
          <FeedbackIcon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span className="min-w-0">{feedback.text}</span>
        </p>
      )}
    </section>
  )
}
