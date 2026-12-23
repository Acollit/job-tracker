import { useState, type ReactNode } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Check, Save } from 'lucide-react'
import {
  APPLICATION_FORM_FIELDS,
  applicationFormSchema,
  applicationToFormValues,
  emptyApplicationFormValues,
  formValuesToPayload,
  type ApplicationFormField,
  type ApplicationFormValues,
} from '../../lib/schemas'
import { APPLIED_PLUS_STATUSES, STATUS_META } from '../../lib/statuses'
import { CURRENCIES, STATUSES, type ApplicationWithHistory } from '../../types'
import { useCreateApplicationMutation, useUpdateApplicationMutation } from '../../services/api'
import { useToast } from '../../app/hooks'
import { normalizeApiError } from '../../lib/errors'
import { applyServerFieldErrors } from '../../lib/formErrors'
import { Button } from '../ui/Button'
import { Field, Input, Select, Textarea } from '../ui/FormControls'
import { FormAlert } from '../ui/FormAlert'
import { QuickAddByUrl } from './QuickAddByUrl'

interface ApplicationFormProps {
  mode: 'create' | 'edit'
  applicationId?: number
  initialValues?: ApplicationFormValues
  onSaved: (application: ApplicationWithHistory) => void
  onCancel?: () => void
}

const CURRENCY_LABELS: Record<string, string> = {
  RUB: '₽ Рубль',
  USD: '$ Доллар',
  EUR: '€ Евро',
  KZT: '₸ Тенге',
  BYN: 'Br Белорусский рубль',
}

function FormSection({
  title,
  description,
  children,
}: {
  title: string
  description?: string
  children: ReactNode
}) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
      <h2 className="text-base font-semibold text-slate-900">{title}</h2>
      {description && <p className="mt-0.5 text-xs leading-relaxed text-slate-500">{description}</p>}
      <div className="mt-4 grid gap-4 sm:grid-cols-2">{children}</div>
    </section>
  )
}

/**
 * Форма отклика (создание и редактирование).
 * Валидация — Zod-схема, общая по правилам с сервером; ошибки сервера раскладываются по полям.
 */
export function ApplicationForm({
  mode,
  applicationId,
  initialValues,
  onSaved,
  onCancel,
}: ApplicationFormProps) {
  const notify = useToast().notify
  const [createApplication, { isLoading: creating }] = useCreateApplicationMutation()
  const [updateApplication, { isLoading: updating }] = useUpdateApplicationMutation()
  const [formError, setFormError] = useState<string | null>(null)

  const {
    register,
    handleSubmit,
    watch,
    reset,
    setError,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<ApplicationFormValues>({
    resolver: zodResolver(applicationFormSchema),
    defaultValues: initialValues ?? emptyApplicationFormValues,
  })

  const status = watch('status')
  const appliedAtHint =
    mode === 'create'
      ? APPLIED_PLUS_STATUSES.includes(status)
        ? 'Если оставить пустым, проставится сегодняшняя дата.'
        : 'Можно оставить пустым — дата появится при переходе к статусу «Отклик отправлен».'
      : 'Дата, когда вы отправили отклик.'

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null)
    const payload = formValuesToPayload(values)
    try {
      const saved =
        mode === 'create'
          ? await createApplication({ ...payload, status: values.status }).unwrap()
          : await updateApplication({ id: applicationId as number, ...payload }).unwrap()
      reset(applicationToFormValues(saved))
      notify('success', mode === 'create' ? 'Отклик создан' : 'Изменения сохранены')
      onSaved(saved)
    } catch (error) {
      applyServerFieldErrors(error, setError, APPLICATION_FORM_FIELDS)
      setFormError(normalizeApiError(error).message)
    }
  })

  const busy = isSubmitting || creating || updating

  const applyQuickAdd = (values: Partial<ApplicationFormValues>) => {
    for (const field of Object.keys(values) as ApplicationFormField[]) {
      const value = values[field]
      if (typeof value === 'string') {
        setValue(field, value, { shouldDirty: true, shouldValidate: true })
      }
    }
  }

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      {mode === 'create' && <QuickAddByUrl onFill={applyQuickAdd} disabled={busy} />}
      <FormSection title="Вакансия" description="Где и на какую роль откликаетесь.">
        <Field id="company" label="Компания" required error={errors.company?.message} className="sm:col-span-1">
          <Input
            id="company"
            placeholder="Название компании"
            autoComplete="organization"
            maxLength={120}
            aria-required="true"
            {...register('company')}
          />
        </Field>

        <Field id="position" label="Должность" required error={errors.position?.message}>
          <Input
            id="position"
            placeholder="Например, Frontend-разработчик (React)"
            maxLength={120}
            aria-required="true"
            {...register('position')}
          />
        </Field>

        {mode === 'create' && (
          <Field
            id="status"
            label="Статус"
            error={errors.status?.message}
            hint="Стартовый статус нового отклика. Менять его можно и потом — из карточки отклика или канбана."
          >
            <Select id="status" {...register('status')}>
              {STATUSES.map((value) => (
                <option key={value} value={value}>
                  {STATUS_META[value].label}
                </option>
              ))}
            </Select>
          </Field>
        )}

        <Field
          id="source"
          label="Источник"
          error={errors.source?.message}
          hint="Где нашли вакансию: hh.ru, Хабр Карьера, телеграм-канал, рекомендация."
        >
          <Input id="source" placeholder="hh.ru" maxLength={60} {...register('source')} />
        </Field>

        <Field
          id="vacancyUrl"
          label="Ссылка на вакансию"
          error={errors.vacancyUrl?.message}
          className="sm:col-span-2"
          hint="Необязательно. Полная ссылка с http:// или https://."
        >
          <Input
            id="vacancyUrl"
            type="url"
            inputMode="url"
            placeholder="https://hh.ru/vacancy/…"
            maxLength={500}
            {...register('vacancyUrl')}
          />
        </Field>
      </FormSection>

      <FormSection title="Условия" description="Зарплатные ожидания, локация и стек вакансии.">
        <Field id="salaryMin" label="Зарплата от" error={errors.salaryMin?.message}>
          <Input
            id="salaryMin"
            inputMode="numeric"
            autoComplete="off"
            placeholder="150000"
            className="tabular-nums"
            {...register('salaryMin')}
          />
        </Field>

        <div className="grid grid-cols-[1fr_auto] gap-3">
          <Field id="salaryMax" label="Зарплата до" error={errors.salaryMax?.message}>
            <Input
              id="salaryMax"
              inputMode="numeric"
              autoComplete="off"
              placeholder="220000"
              className="tabular-nums"
              {...register('salaryMax')}
            />
          </Field>
          <Field id="currency" label="Валюта" error={errors.currency?.message}>
            <Select id="currency" className="w-[6.5rem]" {...register('currency')}>
              {CURRENCIES.map((value) => (
                <option key={value} value={value}>
                  {CURRENCY_LABELS[value] ?? value}
                </option>
              ))}
            </Select>
          </Field>
        </div>

        <Field
          id="stack"
          label="Стек"
          error={errors.stack?.message}
          className="sm:col-span-2"
          hint="Через запятую, до 30 технологий: React, TypeScript, Redux Toolkit."
        >
          <Input id="stack" placeholder="React, TypeScript, Redux Toolkit" {...register('stack')} />
        </Field>

        <Field
          id="location"
          label="Локация и формат"
          error={errors.location?.message}
          className="sm:col-span-2"
          hint="Например: Москва, удалённо или гибрид."
        >
          <Input id="location" placeholder="Удалённо" maxLength={120} {...register('location')} />
        </Field>
      </FormSection>

      <FormSection title="Отклик и напоминание" description="Когда отправили отклик и когда вернуться к вакансии.">
        <Field id="appliedAt" label="Дата отклика" error={errors.appliedAt?.message} hint={appliedAtHint}>
          <Input id="appliedAt" type="date" {...register('appliedAt')} />
        </Field>

        <Field
          id="nextActionAt"
          label="Дата напоминания"
          error={errors.nextActionAt?.message}
          hint="Отклики с напоминанием на сегодня, просроченные и на ближайшие 3 дня попадут в «Требуют внимания»."
        >
          <Input id="nextActionAt" type="date" {...register('nextActionAt')} />
        </Field>

        <Field
          id="nextActionNote"
          label="Что сделать"
          error={errors.nextActionNote?.message}
          className="sm:col-span-2"
          hint="Коротко: «Уточнить статус у рекрутера», «Напомнить о себе»."
        >
          <Input
            id="nextActionNote"
            placeholder="Например, уточнить статус отклика"
            maxLength={200}
            {...register('nextActionNote')}
          />
        </Field>
      </FormSection>

      <FormSection title="Контакты и заметки" description="Контакт рекрутера, ссылки на переписку и важные детали.">
        <Field
          id="contacts"
          label="Контакты"
          error={errors.contacts?.message}
          className="sm:col-span-2"
          hint="Имя рекрутера, email, телефон или ссылка на чат."
        >
          <Textarea id="contacts" rows={2} maxLength={1000} placeholder="Анна, @anna_hr, anna@example.com" {...register('contacts')} />
        </Field>

        <Field
          id="notes"
          label="Заметки"
          error={errors.notes?.message}
          className="sm:col-span-2"
          hint="Условия, вопросы к собеседованию, договорённости. До 5000 символов."
        >
          <Textarea
            id="notes"
            rows={5}
            maxLength={5000}
            placeholder="Что обсудили, что важно не забыть…"
            {...register('notes')}
          />
        </Field>
      </FormSection>

      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:flex-row sm:items-center sm:justify-between sm:p-5">
        <div className="min-w-0 flex-1">
          <FormAlert message={formError} />
          {!formError && (
            <p className="text-xs leading-relaxed text-slate-500">
              Поля со звёздочкой обязательны. Данные сохраняются в вашем аккаунте и видны только вам.
            </p>
          )}
        </div>
        <div className="flex shrink-0 flex-col-reverse gap-2 sm:flex-row">
          {onCancel && (
            <Button variant="secondary" onClick={onCancel} disabled={busy}>
              Отмена
            </Button>
          )}
          <Button type="submit" loading={busy}>
            {!busy && (mode === 'create' ? <Check className="size-4" aria-hidden="true" /> : <Save className="size-4" aria-hidden="true" />)}
            {mode === 'create' ? 'Создать отклик' : 'Сохранить изменения'}
          </Button>
        </div>
      </div>
    </form>
  )
}
