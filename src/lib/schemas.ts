import type { HistoryEvent, Status } from '../types'
import { z } from 'zod'
import { CURRENCIES, STATUSES } from '../types'

export function splitStack(value: string): string[] {
  const seen = new Set<string>()
  const result: string[] = []
  for (const rawPart of value.split(',')) {
    const part = rawPart.trim()
    if (part === '') continue
    const key = part.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    result.push(part)
  }
  return result
}

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

const dateField = z
  .string()
  .trim()
  .refine((value) => {
    if (value === '') return true
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
    if (!match) return false
    const year = Number(match[1])
    const month = Number(match[2])
    const day = Number(match[3])
    const date = new Date(year, month - 1, day)
    return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day
  }, 'Дата в формате ГГГГ-ММ-ДД')

const salaryField = z
  .string()
  .trim()
  .refine((value) => value === '' || /^\d+$/.test(value), 'Введите целое число')
  .refine((value) => value === '' || Number(value) <= 100_000_000, 'Допустимо от 0 до 100 000 000')

const stackField = z
  .string()
  .refine((value) => splitStack(value).length <= 30, 'Не более 30 технологий')
  .refine((value) => splitStack(value).every((item) => item.length <= 40), 'Каждая технология — не более 40 символов')

export const applicationFormSchema = z
  .object({
    company: z.string().trim().min(1, 'Укажите компанию').max(120, 'Не более 120 символов'),
    position: z.string().trim().min(1, 'Укажите должность').max(120, 'Не более 120 символов'),
    status: z.enum(STATUSES),
    source: z.string().trim().max(60, 'Не более 60 символов'),
    vacancyUrl: z
      .string()
      .trim()
      .max(500, 'Не более 500 символов')
      .refine((value) => {
        if (value === '') return true
        try {
          const url = new URL(value)
          return (url.protocol === 'http:' || url.protocol === 'https:') && url.hostname.includes('.')
        } catch {
          return false
        }
      }, 'Укажите корректную ссылку (http:// или https://)'),
    salaryMin: salaryField,
    salaryMax: salaryField,
    currency: z.enum(CURRENCIES),
    stack: stackField,
    location: z.string().trim().max(120, 'Не более 120 символов'),
    contacts: z.string().trim().max(1000, 'Не более 1000 символов'),
    notes: z.string().trim().max(5000, 'Не более 5000 символов'),
    appliedAt: dateField,
    nextActionAt: dateField,
    nextActionNote: z.string().trim().max(200, 'Не более 200 символов'),
  })
  .superRefine((data, ctx) => {
    if (data.salaryMin !== '' && data.salaryMax !== '' && Number(data.salaryMin) > Number(data.salaryMax)) {
      ctx.addIssue({
        code: 'custom',
        path: ['salaryMax'],
        message: 'Минимум не может быть больше максимума',
      })
    }
  })

export type ApplicationFormValues = z.infer<typeof applicationFormSchema>
export type ApplicationFormField = keyof ApplicationFormValues

export const APPLICATION_FORM_FIELDS: ApplicationFormField[] = [
  'company',
  'position',
  'status',
  'source',
  'vacancyUrl',
  'salaryMin',
  'salaryMax',
  'currency',
  'stack',
  'location',
  'contacts',
  'notes',
  'appliedAt',
  'nextActionAt',
  'nextActionNote',
]

export const emptyApplicationFormValues: ApplicationFormValues = {
  company: '',
  position: '',
  status: 'found',
  source: '',
  vacancyUrl: '',
  salaryMin: '',
  salaryMax: '',
  currency: 'RUB',
  stack: '',
  location: '',
  contacts: '',
  notes: '',
  appliedAt: '',
  nextActionAt: '',
  nextActionNote: '',
}

export function applicationToFormValues(application: {
  company: string
  position: string
  status: Status
  source: string
  vacancyUrl: string
  salaryMin: number | null
  salaryMax: number | null
  currency: string
  stack: string[]
  location: string
  contacts: string
  notes: string
  appliedAt: string | null
  nextActionAt: string | null
  nextActionNote: string
}): ApplicationFormValues {
  const currency = (CURRENCIES as readonly string[]).includes(application.currency)
    ? (application.currency as (typeof CURRENCIES)[number])
    : 'RUB'
  return {
    company: application.company,
    position: application.position,
    status: application.status,
    source: application.source,
    vacancyUrl: application.vacancyUrl,
    salaryMin: application.salaryMin === null ? '' : String(application.salaryMin),
    salaryMax: application.salaryMax === null ? '' : String(application.salaryMax),
    currency,
    stack: application.stack.join(', '),
    location: application.location,
    contacts: application.contacts,
    notes: application.notes,
    appliedAt: application.appliedAt ?? '',
    nextActionAt: application.nextActionAt ?? '',
    nextActionNote: application.nextActionNote,
  }
}

export function formValuesToPayload(values: ApplicationFormValues) {
  return {
    company: values.company.trim(),
    position: values.position.trim(),
    source: values.source.trim(),
    vacancyUrl: values.vacancyUrl.trim(),
    salaryMin: values.salaryMin.trim() === '' ? null : Number(values.salaryMin),
    salaryMax: values.salaryMax.trim() === '' ? null : Number(values.salaryMax),
    currency: values.currency,
    stack: splitStack(values.stack),
    location: values.location.trim(),
    contacts: values.contacts.trim(),
    notes: values.notes.trim(),
    appliedAt: values.appliedAt.trim() === '' ? null : values.appliedAt.trim(),
    nextActionAt: values.nextActionAt.trim() === '' ? null : values.nextActionAt.trim(),
    nextActionNote: values.nextActionNote.trim(),
  }
}

export const loginSchema = z.object({
  email: z.string().trim().min(1, 'Введите email').regex(emailPattern, 'Введите корректный email'),
  password: z.string().min(1, 'Введите пароль'),
})

export type LoginValues = z.infer<typeof loginSchema>

export const registerSchema = z
  .object({
    name: z.string().trim().max(80, 'Не более 80 символов'),
    email: z.string().trim().min(1, 'Введите email').regex(emailPattern, 'Введите корректный email'),
    password: z
      .string()
      .min(8, 'Пароль должен быть от 8 до 72 символов')
      .max(72, 'Пароль должен быть от 8 до 72 символов'),
    confirmPassword: z.string().min(1, 'Повторите пароль'),
  })
  .refine((data) => data.password === data.confirmPassword, {
    path: ['confirmPassword'],
    message: 'Пароли не совпадают',
  })

export type RegisterValues = z.infer<typeof registerSchema>

export interface ImportHistoryInput {
  fromStatus: Status | null
  toStatus: Status
  note: string
  changedAt: string
}

export type ExportHistoryEvent = Pick<HistoryEvent, 'fromStatus' | 'toStatus' | 'note' | 'changedAt'>
