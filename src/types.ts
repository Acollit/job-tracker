export const STATUSES = [
  'found',
  'applied',
  'test',
  'screening',
  'interview',
  'offer',
  'rejected',
  'withdrawn',
] as const

export type Status = (typeof STATUSES)[number]

export const CURRENCIES = ['RUB', 'USD', 'EUR', 'KZT', 'BYN'] as const
export type Currency = (typeof CURRENCIES)[number]

export const SORT_FIELDS = [
  'relevance',
  'updatedAt',
  'createdAt',
  'company',
  'position',
  'status',
  'nextActionAt',
  'appliedAt',
  'salaryMin',
  'salaryMax',
] as const
export type SortField = (typeof SORT_FIELDS)[number]

export type SortOrder = 'asc' | 'desc'
export type ViewMode = 'table' | 'kanban'

export interface User {
  id: number
  email: string
  name: string
  isDemo: boolean
}

export interface HistoryEvent {
  id: number
  fromStatus: Status | null
  toStatus: Status
  note: string
  changedAt: string
}

export interface Application {
  id: number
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
  createdAt: string
  updatedAt: string
}

export interface ApplicationWithHistory extends Application {
  history: HistoryEvent[]
}

export interface ApplicationPayload {
  company: string
  position: string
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
}

export interface ApplicationInput extends ApplicationPayload {
  status?: Status
}

export interface PaginatedApplications {
  items: Application[]
  total: number
  page: number
  perPage: number
  pages: number
  facets: {
    sources: string[]
  }
  /** Присутствует только при активном поиске: токены для подсветки и сниппеты заметок по id отклика. */
  search?: {
    terms: string[]
    snippets: Record<string, string>
  }
}

export interface ApplicationsQuery {
  q?: string
  status?: string
  source?: string
  sort?: SortField
  order?: SortOrder
  page?: number
  perPage?: number
}

export interface ApplicationsFilters {
  q: string
  status: Status | ''
  source: string
  sort: SortField
  order: SortOrder
  page: number
  view: ViewMode
}

export interface FunnelStage {
  stage: 'found' | 'applied' | 'test' | 'screening' | 'interview' | 'offer'
  label: string
  count: number
}

export interface DashboardSource {
  source: string
  total: number
  responded: number
  offers: number
}

export interface AttentionItem {
  id: number
  company: string
  position: string
  status: Status
  nextActionAt: string
  nextActionNote: string
  daysUntil: number
}

export interface WeeklyPoint {
  weekStart: string
  count: number
}

export interface Dashboard {
  totals: {
    total: number
    active: number
    applied: number
    responded: number
    offers: number
    rejected: number
    withdrawn: number
  }
  byStatus: Record<Status, number>
  funnel: FunnelStage[]
  conversion: {
    responseRate: number
    interviewRate: number
    offerRate: number
  }
  responseTime: {
    averageDays: number | null
    sampleSize: number
  }
  weekly: WeeklyPoint[]
  sources: DashboardSource[]
  attention: AttentionItem[]
  recent: Application[]
}

export interface HhVacancy {
  id: string
  name: string
  company: string
  url: string
  area: string
  salaryFrom: number | null
  salaryTo: number | null
  currency: Currency | null
  gross: boolean | null
  experience: string
  employment: string
  workFormat: string
  publishedAt: string
  snippetRequirement: string
  snippetResponsibility: string
  trackedApplicationId: number | null
}

export interface HhVacanciesQuery {
  text: string
  area?: string
  salary?: number
  onlyWithSalary?: boolean
  experience?: string
  page?: number
}

export interface HhVacanciesResult {
  items: HhVacancy[]
  found: number
  page: number
  perPage: number
  pages: number
}

export interface VacancyPreview {
  url: string
  source: string
  company: string
  position: string
  salaryMin: number | null
  salaryMax: number | null
  currency: string
  stack: string[]
  location: string
}

export interface ApiErrorBody {
  error: {
    code: string
    message: string
    fields?: Record<string, string>
  }
}
