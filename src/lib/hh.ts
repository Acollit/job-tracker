import { z } from 'zod'
import type { ApplicationPayload, HhVacanciesQuery, HhVacancy } from '../types'
import { formatSalary } from './format'

/** Опыт работы в терминах hh.ru (параметр experience). */
export const HH_EXPERIENCES = ['noExperience', 'between1And3', 'between3And6', 'moreThan6'] as const
export type HhExperience = (typeof HH_EXPERIENCES)[number]

export const HH_EXPERIENCE_LABELS: Record<HhExperience, string> = {
  noExperience: 'Нет опыта',
  between1And3: 'От 1 до 3 лет',
  between3And6: 'От 3 до 6 лет',
  moreThan6: 'Более 6 лет',
}

export const HH_EXPERIENCE_OPTIONS = HH_EXPERIENCES.map((value) => ({ value, label: HH_EXPERIENCE_LABELS[value] }))

/** Столько вакансий отдаёт API за страницу, глубже 100 страниц hh.ru не пускает. */
export const HH_PAGE_SIZE = 20
export const HH_MAX_PAGE = 100

export const hhSearchFormSchema = z.object({
  text: z
    .string()
    .trim()
    .min(2, 'Введите минимум 2 символа')
    .max(100, 'Не более 100 символов'),
  area: z
    .string()
    .trim()
    .refine((value) => value === '' || /^\d{1,6}$/.test(value), 'Укажите числовой id региона'),
  salary: z
    .string()
    .trim()
    .refine(
      (value) => value === '' || (/^\d{1,8}$/.test(value) && Number(value) >= 1 && Number(value) <= 10_000_000),
      'Укажите сумму от 1 до 10 000 000 ₽',
    ),
  experience: z.union([z.literal(''), z.enum(HH_EXPERIENCES)]),
  onlyWithSalary: z.boolean(),
})

export type HhSearchFormValues = z.infer<typeof hhSearchFormSchema>

export function emptyHhSearchFormValues(): HhSearchFormValues {
  return { text: '', area: '', salary: '', experience: '', onlyWithSalary: false }
}

export interface ParsedHhSearch {
  filters: HhSearchFormValues
  page: number
  active: boolean
}

const isExperience = (value: string): value is HhExperience =>
  (HH_EXPERIENCES as readonly string[]).includes(value)

/**
 * Читает поисковый запрос hh.ru из адресной строки. Некорректные значения отбрасываются,
 * чтобы ссылка из закладок или чужая правка URL не ломали страницу.
 */
export function parseHhSearchParams(params: URLSearchParams): ParsedHhSearch {
  const text = (params.get('text') ?? '').replace(/\s+/g, ' ').trim().slice(0, 100)

  const rawArea = (params.get('area') ?? '').trim()
  const area = /^\d{1,6}$/.test(rawArea) ? rawArea : ''

  const rawSalary = (params.get('salary') ?? '').trim()
  const salaryNumber = /^\d{1,8}$/.test(rawSalary) ? Number(rawSalary) : NaN
  const salary = Number.isInteger(salaryNumber) && salaryNumber >= 1 && salaryNumber <= 10_000_000
    ? String(salaryNumber)
    : ''

  const rawExperience = (params.get('experience') ?? '').trim()
  const experience: HhSearchFormValues['experience'] = isExperience(rawExperience) ? rawExperience : ''

  const onlyWithSalary = ['1', 'true'].includes((params.get('onlyWithSalary') ?? '').toLowerCase())

  const rawPage = (params.get('page') ?? '').trim()
  const pageNumber = /^\d{1,3}$/.test(rawPage) ? Number(rawPage) : 1
  const page = pageNumber >= 1 && pageNumber <= HH_MAX_PAGE ? pageNumber : 1

  return {
    filters: { text, area, salary, experience, onlyWithSalary },
    page,
    active: text.length >= 2,
  }
}

/** Превращает поля формы в параметры запроса к API трекера. */
export function hhQueryFromFilters(filters: HhSearchFormValues, page = 1): HhVacanciesQuery {
  return {
    text: filters.text.replace(/\s+/g, ' ').trim(),
    area: filters.area.trim() || undefined,
    salary: filters.salary.trim() === '' ? undefined : Number(filters.salary),
    onlyWithSalary: filters.onlyWithSalary ? true : undefined,
    experience: filters.experience === '' ? undefined : filters.experience,
    page: page > 1 ? page : undefined,
  }
}

/** Сериализует фильтры в query string страницы /vacancies. */
export function hhFiltersToSearchParams(filters: HhSearchFormValues, page = 1): URLSearchParams {
  const params = new URLSearchParams()
  const text = filters.text.replace(/\s+/g, ' ').trim()
  if (text !== '') params.set('text', text)
  if (filters.area.trim() !== '') params.set('area', filters.area.trim())
  if (filters.salary.trim() !== '') params.set('salary', filters.salary.trim())
  if (filters.experience !== '') params.set('experience', filters.experience)
  if (filters.onlyWithSalary) params.set('onlyWithSalary', '1')
  if (page > 1) params.set('page', String(page))
  return params
}

/** Зарплата для карточки вакансии: валюта, диапазон и оговорка про налоги. */
export function formatVacancySalary(
  vacancy: Pick<HhVacancy, 'salaryFrom' | 'salaryTo' | 'currency' | 'gross'>,
): string {
  if (vacancy.currency === null || (vacancy.salaryFrom === null && vacancy.salaryTo === null)) {
    return 'Зарплата не указана'
  }
  const base = formatSalary(vacancy.salaryFrom, vacancy.salaryTo, vacancy.currency)
  if (vacancy.gross === true) return `${base} до вычета налогов`
  if (vacancy.gross === false) return `${base} на руки`
  return base
}

/** Заметки отклика из сниппета hh.ru: потом по ним работает полнотекстовый поиск трекера. */
export function hhVacancyNotes(vacancy: Pick<HhVacancy, 'snippetRequirement' | 'snippetResponsibility'>): string {
  const parts: string[] = []
  if (vacancy.snippetRequirement !== '') parts.push(`Требования: ${vacancy.snippetRequirement}`)
  if (vacancy.snippetResponsibility !== '') parts.push(`Обязанности: ${vacancy.snippetResponsibility}`)
  return parts.join('\n\n').slice(0, 5000)
}

/** Поля нового отклика для вакансии, найденной через hh.ru. */
export function hhVacancyToApplication(vacancy: HhVacancy): ApplicationPayload {
  const hasSalary = vacancy.currency !== null && (vacancy.salaryFrom !== null || vacancy.salaryTo !== null)
  return {
    company: vacancy.company,
    position: vacancy.name,
    source: 'hh.ru',
    vacancyUrl: vacancy.url,
    salaryMin: hasSalary ? vacancy.salaryFrom : null,
    salaryMax: hasSalary ? vacancy.salaryTo : null,
    currency: vacancy.currency ?? 'RUB',
    stack: [],
    location: vacancy.area,
    contacts: '',
    notes: hhVacancyNotes(vacancy),
    appliedAt: null,
    nextActionAt: null,
    nextActionNote: '',
  }
}
