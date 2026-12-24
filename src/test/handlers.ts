import { http, HttpResponse } from 'msw'
import type {
  Application,
  ApplicationPayload,
  ApplicationWithHistory,
  Dashboard,
  DashboardSource,
  FunnelStage,
  HhVacancy,
  Status,
  User,
} from '../types'
import { SORT_FIELDS, STATUSES } from '../types'
import { ACTIVE_STATUSES, APPLIED_PLUS_STATUSES, canTransition, STATUS_META } from '../lib/statuses'
import { inferVacancySource } from '../lib/vacancyUrl'
import { HH_TEST_AREA_IDS, HH_TEST_EXPERIENCE_CODES, HH_TEST_VACANCIES } from './hhFixtures'

/**
 * In-memory фейковый backend для компонентных тестов: повторяет контракт PHP API
 * (маршруты, коды ошибок, структуры ответов), но живёт в процессе теста.
 * Сценарии с отказами сервера тесты подменяют через server.use(...).
 */

export const DEMO_USER: User = {
  id: 1,
  email: 'demo@otkliki.local',
  name: 'Демо-пользователь',
  isDemo: true,
}

export const DEMO_PASSWORD = 'demo12345'

export interface FakeApplicationSeed extends Partial<ApplicationPayload> {
  status?: Status
  company: string
  position: string
}

interface FakeBackendState {
  loggedIn: boolean
  user: User
  items: ApplicationWithHistory[]
  nextId: number
  nextHistoryId: number
  demoSeed: ApplicationWithHistory[] | null
  /** Дополнительные вакансии для проверки пагинации и особых случаев поиска hh.ru. */
  hhExtraVacancies: HhVacancy[]
  /** Принудительная ошибка прокси hh.ru для тестов недоступности и отсутствия настройки. */
  hhForcedError: { status: number; code: string; message: string; fields?: Record<string, string> } | null
}

const nowIso = () => new Date().toISOString()
const todayIso = () => nowIso().slice(0, 10)

export function daysFromToday(days: number): string {
  const date = new Date()
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

const basePayload: ApplicationPayload = {
  company: '',
  position: '',
  source: '',
  vacancyUrl: '',
  salaryMin: null,
  salaryMax: null,
  currency: 'RUB',
  stack: [],
  location: '',
  contacts: '',
  notes: '',
  appliedAt: null,
  nextActionAt: null,
  nextActionNote: '',
}

function makeApplication(
  id: number,
  seed: FakeApplicationSeed,
  historyId: number,
  timestamp: string = nowIso(),
): { application: ApplicationWithHistory } {
  const status: Status = seed.status ?? 'found'
  const fields: ApplicationPayload = {
    ...basePayload,
    ...seed,
    stack: seed.stack ?? [],
  }
  const appliedAt =
    fields.appliedAt ?? (APPLIED_PLUS_STATUSES.includes(status) ? todayIso() : null)
  const started = historyId - 1
  const application: ApplicationWithHistory = {
    id,
    ...fields,
    status,
    appliedAt,
    createdAt: seed.appliedAt ?? timestamp,
    updatedAt: timestamp,
    history: [
      {
        id: started,
        fromStatus: null,
        toStatus: status,
        note: '',
        changedAt: timestamp,
      },
    ],
  }
  return { application }
}

export const backend: FakeBackendState = {
  loggedIn: false,
  user: { ...DEMO_USER },
  items: [],
  nextId: 1,
  nextHistoryId: 1,
  demoSeed: null,
  hhExtraVacancies: [],
  hhForcedError: null,
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

/** Сбрасывает фейковый backend перед каждым тестом. */
export function resetBackend(): void {
  backend.loggedIn = false
  backend.user = { ...DEMO_USER }
  backend.items = []
  backend.nextId = 1
  backend.nextHistoryId = 1
  backend.demoSeed = null
  backend.hhExtraVacancies = []
  backend.hhForcedError = null
}

/** Наполняет «базу» записями и запоминает их как демо-набор для сброса. */
export function seedBackend(seeds: FakeApplicationSeed[]): ApplicationWithHistory[] {
  backend.items = []
  backend.nextId = 1
  backend.nextHistoryId = 1
  // Все записи сида получают одну метку времени: иначе порядок по updatedAt desc
  // зависел бы от перехода через границу миллисекунды, и пагинация «плавала» бы.
  const seededAt = nowIso()
  const created = seeds.map((seed) => addSeed(seed, seededAt))
  backend.demoSeed = clone(backend.items)
  return created
}

function addSeed(seed: FakeApplicationSeed, timestamp: string = nowIso()): ApplicationWithHistory {
  const id = backend.nextId++
  const historyId = backend.nextHistoryId++
  const { application } = makeApplication(id, seed, historyId, timestamp)
  backend.items.push(application)
  return application
}

export function seedExtra(seed: FakeApplicationSeed): ApplicationWithHistory {
  return addSeed(seed)
}

export function setLoggedIn(value = true): void {
  backend.loggedIn = value
}

export function getItems(): ApplicationWithHistory[] {
  return backend.items
}

function ok(body: object, status = 200) {
  return HttpResponse.json(body, {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  })
}

function fail(status: number, code: string, message: string, fields?: Record<string, string>) {
  return ok({ error: { code, message, ...(fields ? { fields } : {}) } }, status)
}

function requireAuth() {
  if (!backend.loggedIn) {
    return fail(401, 'UNAUTHORIZED', 'Требуется вход в аккаунт')
  }
  return null
}

function readRoute(request: Request): string {
  return new URL(request.url).searchParams.get('r') ?? ''
}

function reached(application: ApplicationWithHistory, stages: Status[]): boolean {
  return (
    stages.includes(application.status) ||
    application.history.some((event) => stages.includes(event.toStatus))
  )
}

function sortApplications(items: Application[], field: string, order: 'asc' | 'desc'): Application[] {
  const direction = order === 'asc' ? 1 : -1
  const value = (item: Application): string | number | null => {
    switch (field) {
      case 'company':
        return item.company.toLowerCase()
      case 'position':
        return item.position.toLowerCase()
      case 'status':
        return STATUSES.indexOf(item.status)
      case 'nextActionAt':
        return item.nextActionAt
      case 'appliedAt':
        return item.appliedAt
      case 'salaryMin':
        return item.salaryMin
      case 'salaryMax':
        return item.salaryMax
      case 'createdAt':
        return item.createdAt
      default:
        return item.updatedAt
    }
  }
  return [...items].sort((a, b) => {
    const left = value(a)
    const right = value(b)
    if (left === right) return a.id - b.id
    if (left === null) return 1
    if (right === null) return -1
    if (typeof left === 'number' && typeof right === 'number') return (left - right) * direction
    return String(left).localeCompare(String(right), 'ru') * direction
  })
}

function buildDashboard(items: ApplicationWithHistory[]): Dashboard {
  const byStatus = Object.fromEntries(STATUSES.map((status) => [status, 0])) as Record<Status, number>
  for (const item of items) byStatus[item.status] += 1

  const total = items.length
  const active = items.filter((item) => ACTIVE_STATUSES.includes(item.status)).length
  const applied = items.filter((item) => reached(item, APPLIED_PLUS_STATUSES)).length
  const responded = items.filter((item) => reached(item, ['test', 'screening', 'interview', 'offer'])).length
  const interviews = items.filter((item) => reached(item, ['interview', 'offer'])).length
  const offers = items.filter((item) => item.status === 'offer').length

  const rate = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 1000) / 10 : 0)

  const funnelSpec: Array<{ stage: FunnelStage['stage']; stages: Status[] }> = [
    { stage: 'found', stages: ['found', 'applied', 'test', 'screening', 'interview', 'offer'] },
    { stage: 'applied', stages: ['applied', 'test', 'screening', 'interview', 'offer'] },
    { stage: 'test', stages: ['test', 'screening', 'interview', 'offer'] },
    { stage: 'screening', stages: ['screening', 'interview', 'offer'] },
    { stage: 'interview', stages: ['interview', 'offer'] },
    { stage: 'offer', stages: ['offer'] },
  ]
  const funnel: FunnelStage[] = funnelSpec.map(({ stage, stages }) => ({
    stage,
    label: STATUS_META[stage].label,
    count: items.filter((item) => reached(item, stages)).length,
  }))

  const weekly = Array.from({ length: 8 }, (_, index) => {
    const date = new Date()
    date.setUTCDate(date.getUTCDate() - (7 - index) * 7)
    const weekStart = date.toISOString().slice(0, 10)
    const count = items.filter((item) => {
      if (item.appliedAt === null) return false
      return item.appliedAt >= weekStart && item.appliedAt <= weekStart.slice(0, 8) + '99'
    }).length
    return { weekStart, count: index === 7 ? count : 0 }
  })

  const today = todayIso()
  const horizon = daysFromToday(3)
  const sourcesMap = new Map<string, DashboardSource>()
  for (const item of items) {
    const key = item.source.trim() === '' ? 'Не указан' : item.source.trim()
    const entry = sourcesMap.get(key) ?? { source: key, total: 0, responded: 0, offers: 0 }
    entry.total += 1
    if (reached(item, ['test', 'screening', 'interview', 'offer'])) entry.responded += 1
    if (item.status === 'offer') entry.offers += 1
    sourcesMap.set(key, entry)
  }

  const attention = items
    .filter(
      (item) =>
        ACTIVE_STATUSES.includes(item.status) &&
        item.nextActionAt !== null &&
        item.nextActionAt <= horizon,
    )
    .sort((a, b) => (a.nextActionAt ?? '').localeCompare(b.nextActionAt ?? ''))
    .map((item) => ({
      id: item.id,
      company: item.company,
      position: item.position,
      status: item.status,
      nextActionAt: item.nextActionAt as string,
      nextActionNote: item.nextActionNote,
      daysUntil: Math.round(
        (Date.parse(`${item.nextActionAt}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000,
      ),
    }))

  const recent = sortApplications(items, 'updatedAt', 'desc').slice(0, 5) as ApplicationWithHistory[]

  return {
    totals: {
      total,
      active,
      applied,
      responded,
      offers,
      rejected: byStatus.rejected,
      withdrawn: byStatus.withdrawn,
    },
    byStatus,
    funnel,
    conversion: {
      responseRate: rate(responded, applied),
      interviewRate: rate(interviews, applied),
      offerRate: rate(offers, applied),
    },
    responseTime: { averageDays: responded > 0 ? 5.2 : null, sampleSize: responded },
    weekly,
    sources: [...sourcesMap.values()].sort((a, b) => b.total - a.total),
    attention,
    recent,
  }
}

const PAYLOAD_FIELDS: Array<keyof ApplicationPayload> = [
  'company',
  'position',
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

function searchTokens(value: string): string[] {
  return [...new Set(value.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [])]
}

function fieldTokens(value: string): string[] {
  return value.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []
}

function matchesSearchTerms(item: Application, terms: string[]): boolean {
  if (terms.length === 0) return false
  const tokens = [
    item.company,
    item.position,
    item.source,
    item.location,
    item.contacts,
    item.notes,
    ...item.stack,
  ].flatMap(fieldTokens)
  return terms.every((term) => tokens.some((token) => token.startsWith(term)))
}

function notesMatchTerms(item: Application, terms: string[]): boolean {
  const tokens = fieldTokens(item.notes)
  return terms.some((term) => tokens.some((token) => token.startsWith(term)))
}

function notesSnippet(notes: string, terms: string[]): string {
  const text = notes.replace(/\s+/g, ' ').trim()
  if (text.length <= 140) return text
  const lower = text.toLowerCase()
  let index = -1
  for (const term of terms) {
    const found = lower.indexOf(term)
    if (found !== -1 && (index === -1 || found < index)) index = found
  }
  const start = Math.max(0, (index === -1 ? 0 : index) - 40)
  const end = Math.min(text.length, start + 140)
  return `${start > 0 ? '…' : ''}${text.slice(start, end)}${end < text.length ? '…' : ''}`
}

function relevanceScore(item: Application, terms: string[]): number {
  const weighted: Array<[string, number]> = [
    [item.company, 10],
    [item.position, 8],
    [item.source, 2],
    [item.stack.join(' '), 3],
    [item.location, 3],
    [item.contacts, 1],
    [item.notes, 4],
  ]
  let score = 0
  for (const term of terms) {
    for (const [text, weight] of weighted) {
      for (const token of fieldTokens(text)) {
        if (token.startsWith(term)) score += weight
      }
    }
  }
  return score
}

function validatePayload(body: Record<string, unknown>): Record<string, string> {
  const fields: Record<string, string> = {}
  if (typeof body.company !== 'string' || body.company.trim() === '') fields.company = 'Укажите компанию'
  if (typeof body.position !== 'string' || body.position.trim() === '') fields.position = 'Укажите должность'
  return fields
}

export const handlers = [
  http.get('*/api/index.php', ({ request }) => {
    const route = readRoute(request)
    const url = new URL(request.url)

    if (route === 'auth/me') {
      const unauthorized = requireAuth()
      if (unauthorized) return unauthorized
      return ok({ user: backend.user })
    }

    const unauthorized = requireAuth()
    if (unauthorized) return unauthorized

    if (route === 'hh/vacancies') {
      if (backend.hhForcedError) {
        return fail(
          backend.hhForcedError.status,
          backend.hhForcedError.code,
          backend.hhForcedError.message,
          backend.hhForcedError.fields,
        )
      }
      const text = (url.searchParams.get('text') ?? '').replace(/\s+/g, ' ').trim()
      const area = (url.searchParams.get('area') ?? '').trim()
      const rawSalary = (url.searchParams.get('salary') ?? '').trim()
      const experience = (url.searchParams.get('experience') ?? '').trim()
      const rawOnlyWithSalary = (url.searchParams.get('onlyWithSalary') ?? '').trim().toLowerCase()
      const rawPage = (url.searchParams.get('page') ?? '').trim()
      const fields: Record<string, string> = {}

      if (text.length < 2) fields.text = 'Введите минимум 2 символа'
      else if (text.length > 100) fields.text = 'Не более 100 символов'
      if (area !== '' && !/^\d{1,6}$/.test(area)) fields.area = 'Укажите числовой id региона hh.ru'

      let salary: number | null = null
      if (rawSalary !== '') {
        if (!/^\d{1,8}$/.test(rawSalary) || Number(rawSalary) < 1 || Number(rawSalary) > 10_000_000) {
          fields.salary = 'Укажите сумму от 1 до 10 000 000 ₽'
        } else {
          salary = Number(rawSalary)
        }
      }

      if (experience !== '' && !Object.values(HH_TEST_EXPERIENCE_CODES).includes(experience)) {
        fields.experience = 'Неизвестный опыт работы'
      }

      let onlyWithSalary = false
      if (rawOnlyWithSalary !== '') {
        if (rawOnlyWithSalary === 'true' || rawOnlyWithSalary === '1') onlyWithSalary = true
        else if (rawOnlyWithSalary !== 'false' && rawOnlyWithSalary !== '0') {
          fields.onlyWithSalary = 'Ожидается true или false'
        }
      }

      let page = 1
      if (rawPage !== '') {
        if (!/^\d{1,3}$/.test(rawPage) || Number(rawPage) < 1 || Number(rawPage) > 100) {
          fields.page = 'Страница должна быть от 1 до 100'
        } else {
          page = Number(rawPage)
        }
      }

      if (Object.keys(fields).length > 0) {
        return fail(422, 'VALIDATION_ERROR', 'Проверьте параметры поиска', fields)
      }

      const tokens = text.toLowerCase().split(/\s+/)
      const filtered = [...HH_TEST_VACANCIES, ...backend.hhExtraVacancies].filter((vacancy) => {
        const haystack =
          `${vacancy.name} ${vacancy.company} ${vacancy.snippetRequirement} ${vacancy.snippetResponsibility}`.toLowerCase()
        if (!tokens.every((token) => haystack.includes(token))) return false
        if (area !== '' && HH_TEST_AREA_IDS[vacancy.id] !== area) return false
        if (salary !== null) {
          const top = vacancy.salaryTo ?? vacancy.salaryFrom
          if (top === null || top < salary) return false
        }
        if (onlyWithSalary && vacancy.salaryFrom === null && vacancy.salaryTo === null) return false
        if (experience !== '' && HH_TEST_EXPERIENCE_CODES[vacancy.experience] !== experience) return false
        return true
      })
      const perPage = 20
      const pages = filtered.length === 0 ? 0 : Math.ceil(filtered.length / perPage)
      const items = filtered.slice((page - 1) * perPage, page * perPage).map((vacancy) => ({
        ...vacancy,
        trackedApplicationId:
          backend.items.find((application) => application.vacancyUrl === vacancy.url)?.id ?? null,
      }))
      return ok({ items, found: filtered.length, page, perPage, pages })
    }

    if (route === 'applications') {
      const rawQ = (url.searchParams.get('q') ?? '').trim()
      const terms = searchTokens(rawQ)
      const q = rawQ.toLowerCase()
      const rawSort = url.searchParams.get('sort') ?? ''
      const knownSorts: string[] = [...SORT_FIELDS]
      let sort = knownSorts.includes(rawSort) ? rawSort : q !== '' ? 'relevance' : 'updatedAt'
      if (sort === 'relevance' && q === '') sort = 'updatedAt'
      const order = url.searchParams.get('order') === 'asc' ? 'asc' : 'desc'
      const status = url.searchParams.get('status') ?? ''
      const source = url.searchParams.get('source') ?? ''
      const page = Math.max(1, Number(url.searchParams.get('page') ?? '1') || 1)
      const perPage = Math.min(200, Math.max(1, Number(url.searchParams.get('perPage') ?? '10') || 10))

      const facets = {
        sources: [...new Set(backend.items.map((item) => item.source.trim()).filter((value) => value !== ''))].sort(
          (a, b) => a.localeCompare(b, 'ru'),
        ),
      }

      let items = backend.items.filter((item) => {
        if (status !== '' && item.status !== status) return false
        if (source !== '' && item.source !== source) return false
        if (q !== '' && !matchesSearchTerms(item, terms)) return false
        return true
      })
      if (sort === 'relevance') {
        items = items
          .map((item) => ({ item, score: relevanceScore(item, terms) }))
          .sort((left, right) => {
            if (left.score !== right.score) return (left.score - right.score) * (order === 'asc' ? 1 : -1)
            const updated = right.item.updatedAt.localeCompare(left.item.updatedAt)
            return updated !== 0 ? updated : right.item.id - left.item.id
          })
          .map(({ item }) => item)
      } else {
        items = sortApplications(items, sort, order) as ApplicationWithHistory[]
      }
      const total = items.length
      const pages = Math.max(1, Math.ceil(total / perPage))
      const safePage = Math.min(page, pages)
      const paged = items.slice((safePage - 1) * perPage, safePage * perPage)
      const snippets: Record<string, string> = {}
      if (q !== '') {
        for (const item of paged) {
          if (terms.length > 0 && notesMatchTerms(item, terms)) {
            snippets[String(item.id)] = notesSnippet(item.notes, terms)
          }
        }
      }

      return ok({
        items: paged.map(({ history: _history, ...application }) => application),
        total,
        page: safePage,
        perPage,
        pages,
        facets,
        ...(q !== '' ? { search: { terms, snippets } } : {}),
      })
    }

    if (route === 'dashboard') {
      return ok(buildDashboard(backend.items))
    }

    const statusMatch = /^applications\/(\d+)$/.exec(route)
    if (statusMatch) {
      const id = Number(statusMatch[1])
      const item = backend.items.find((candidate) => candidate.id === id)
      if (!item) return fail(404, 'NOT_FOUND', 'Отклик не найден')
      return ok({ application: item })
    }

    return fail(404, 'NOT_FOUND', 'Метод API не найден')
  }),

  http.post('*/api/index.php', async ({ request }) => {
    const route = readRoute(request)
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>

    if (route === 'auth/login') {
      const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : ''
      const password = typeof body.password === 'string' ? body.password : ''
      if (email !== backend.user.email.toLowerCase() || password !== DEMO_PASSWORD) {
        return fail(401, 'INVALID_CREDENTIALS', 'Неверный email или пароль')
      }
      backend.loggedIn = true
      return ok({ user: backend.user })
    }

    if (route === 'auth/demo') {
      backend.loggedIn = true
      if (body.reset !== false && backend.demoSeed) {
        backend.items = clone(backend.demoSeed)
      }
      return ok({ user: backend.user })
    }

    if (route === 'auth/logout') {
      backend.loggedIn = false
      return ok({ ok: true })
    }

    if (route === 'auth/register') {
      const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : ''
      if (email === backend.user.email.toLowerCase()) {
        return fail(409, 'EMAIL_TAKEN', 'Этот email уже зарегистрирован', { email: 'Этот email уже занят' })
      }
      backend.loggedIn = true
      backend.user = {
        id: 2,
        email,
        name: typeof body.name === 'string' ? body.name.trim() : '',
        isDemo: false,
      }
      return ok({ user: backend.user }, 201)
    }

    const unauthorized = requireAuth()
    if (unauthorized) return unauthorized

    if (route === 'vacancy/preview') {
      const url = typeof body.url === 'string' ? body.url.trim() : ''
      if (url === '') {
        return fail(422, 'VALIDATION_ERROR', 'Проверьте правильность заполнения полей', {
          url: 'Вставьте ссылку на вакансию',
        })
      }
      const source = inferVacancySource(url)
      if (source === '') {
        return fail(
          422,
          'VACANCY_UNSUPPORTED',
          'Автозаполнение пока работает только для вакансий hh.ru и Хабр Карьеры. Ссылка сохранена — заполните поля вручную.',
        )
      }
      if (url.includes('/vacancy/500')) {
        return fail(
          502,
          'VACANCY_UNREACHABLE',
          'Не удалось открыть страницу вакансии: возможно, она удалена или сайт временно недоступен. Ссылка сохранена — заполните поля вручную.',
        )
      }
      if (source === 'hh.ru') {
        return ok({
          preview: {
            url,
            source,
            company: 'ООО «Фейковая компания»',
            position: 'Frontend-разработчик (React)',
            salaryMin: 200000,
            salaryMax: 280000,
            currency: 'RUB',
            stack: ['React', 'TypeScript', 'Redux Toolkit'],
            location: 'Москва, можно удалённо',
          },
        })
      }
      return ok({
        preview: {
          url,
          source,
          company: 'Студия «Фейк»',
          position: 'Ведущий фронтенд-разработчик',
          salaryMin: null,
          salaryMax: null,
          currency: 'RUB',
          stack: ['Vue.js', 'Nuxt.js', 'Node.js'],
          location: 'Санкт-Петербург, можно удалённо',
        },
      })
    }

    if (route === 'applications') {
      const fields = validatePayload(body)
      const status = typeof body.status === 'string' ? body.status : 'found'
      if (!STATUSES.includes(status as Status)) fields.status = 'Неизвестный статус'
      if (Object.keys(fields).length > 0) {
        return fail(422, 'VALIDATION_ERROR', 'Проверьте заполнение полей', fields)
      }
      const id = backend.nextId++
      const historyId = backend.nextHistoryId++
      const { application } = makeApplication(id, { ...(body as unknown as FakeApplicationSeed), status: status as Status }, historyId)
      backend.items.push(application)
      return ok({ application }, 201)
    }

    const changeMatch = /^applications\/(\d+)\/status$/.exec(route)
    if (changeMatch) {
      const id = Number(changeMatch[1])
      const item = backend.items.find((candidate) => candidate.id === id)
      if (!item) return fail(404, 'NOT_FOUND', 'Отклик не найден')
      const target = typeof body.status === 'string' ? (body.status as Status) : null
      if (target === null || !STATUSES.includes(target)) {
        return fail(422, 'VALIDATION_ERROR', 'Неизвестный статус', { status: 'Неизвестный статус' })
      }
      if (target === item.status) {
        return fail(422, 'SAME_STATUS', `Статус «${STATUS_META[target].label}» уже установлен`, {
          status: 'Статус уже установлен',
        })
      }
      if (!canTransition(item.status, target)) {
        return fail(422, 'INVALID_TRANSITION', 'Такой переход статуса недоступен', {
          status: 'Переход недоступен',
        })
      }
      const fromStatus = item.status
      item.status = target
      item.updatedAt = nowIso()
      item.history.push({
        id: backend.nextHistoryId++,
        fromStatus,
        toStatus: target,
        note: typeof body.note === 'string' ? body.note : '',
        changedAt: item.updatedAt,
      })
      return ok({ application: item })
    }

    if (route === 'import') {
      const applications = Array.isArray(body.applications) ? body.applications : null
      if (!applications || applications.length === 0) {
        return fail(422, 'VALIDATION_ERROR', 'Нет откликов для импорта', {
          applications: 'Ожидается непустой массив applications',
        })
      }
      const created: ApplicationWithHistory[] = []
      for (const raw of applications) {
        const fields = validatePayload((raw ?? {}) as Record<string, unknown>)
        if (Object.keys(fields).length > 0) {
          return fail(422, 'VALIDATION_ERROR', 'Проверьте заполнение полей', fields)
        }
        const id = backend.nextId++
        const historyId = backend.nextHistoryId++
        const seed = raw as FakeApplicationSeed
        const { application } = makeApplication(id, seed, historyId)
        backend.items.push(application)
        created.push(application)
      }
      return ok({ imported: created.length }, 201)
    }

    if (route === 'demo/reset') {
      if (!backend.user.isDemo) {
        return fail(403, 'FORBIDDEN', 'Сброс данных доступен только в демо-аккаунте')
      }
      if (backend.demoSeed) backend.items = clone(backend.demoSeed)
      return ok({ ok: true })
    }

    return fail(404, 'NOT_FOUND', 'Метод API не найден')
  }),

  http.patch('*/api/index.php', async ({ request }) => {
    const unauthorized = requireAuth()
    if (unauthorized) return unauthorized
    const route = readRoute(request)
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>
    const match = /^applications\/(\d+)$/.exec(route)
    if (!match) return fail(404, 'NOT_FOUND', 'Метод API не найден')
    const id = Number(match[1])
    const item = backend.items.find((candidate) => candidate.id === id)
    if (!item) return fail(404, 'NOT_FOUND', 'Отклик не найден')
    if ('status' in body) {
      return fail(422, 'VALIDATION_ERROR', 'Проверьте заполнение полей', {
        status: 'Статус меняется отдельным действием',
      })
    }
    const fields = validatePayload(body)
    if (Object.keys(fields).length > 0) {
      return fail(422, 'VALIDATION_ERROR', 'Проверьте заполнение полей', fields)
    }
    for (const field of PAYLOAD_FIELDS) {
      if (field in body) {
        ;(item as unknown as Record<string, unknown>)[field] = body[field]
      }
    }
    item.updatedAt = nowIso()
    return ok({ application: item })
  }),

  http.delete('*/api/index.php', ({ request }) => {
    const unauthorized = requireAuth()
    if (unauthorized) return unauthorized
    const route = readRoute(request)
    const match = /^applications\/(\d+)$/.exec(route)
    if (!match) return fail(404, 'NOT_FOUND', 'Метод API не найден')
    const id = Number(match[1])
    const index = backend.items.findIndex((candidate) => candidate.id === id)
    if (index === -1) return fail(404, 'NOT_FOUND', 'Отклик не найден')
    backend.items.splice(index, 1)
    return new HttpResponse(null, { status: 204 })
  }),
]
