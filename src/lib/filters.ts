import type { ApplicationsFilters, ApplicationsQuery, SortField, SortOrder, ViewMode } from '../types'
import { SORT_FIELDS } from '../types'
import { isStatus } from './statuses'

export const TABLE_PER_PAGE = 10
export const KANBAN_PER_PAGE = 200
export const SEARCH_DEBOUNCE_MS = 350

export const DEFAULT_FILTERS: ApplicationsFilters = {
  q: '',
  status: '',
  source: '',
  sort: 'updatedAt',
  order: 'desc',
  page: 1,
  view: 'table',
}

const DEFAULT_ASC_SORTS: SortField[] = ['company', 'position', 'nextActionAt', 'appliedAt']

export function defaultOrderForSort(sort: SortField): SortOrder {
  return DEFAULT_ASC_SORTS.includes(sort) ? 'asc' : 'desc'
}

export function isSortField(value: string): value is SortField {
  return (SORT_FIELDS as readonly string[]).includes(value)
}

export function parseFilters(params: URLSearchParams): ApplicationsFilters {
  const q = (params.get('q') ?? '').trim().slice(0, 100)
  const rawStatus = params.get('status') ?? ''
  const status = isStatus(rawStatus) ? rawStatus : ''
  const source = (params.get('source') ?? '').trim().slice(0, 60)
  const rawSort = params.get('sort') ?? ''
  let sort: SortField = isSortField(rawSort) ? rawSort : q !== '' ? 'relevance' : DEFAULT_FILTERS.sort
  if (sort === 'relevance' && q === '') sort = DEFAULT_FILTERS.sort
  const rawOrder = params.get('order') ?? ''
  const order: SortOrder = rawOrder === 'asc' || rawOrder === 'desc' ? rawOrder : defaultOrderForSort(sort)
  const rawPage = Number(params.get('page') ?? '1')
  const page = Number.isInteger(rawPage) && rawPage > 0 ? rawPage : 1
  const view: ViewMode = params.get('view') === 'kanban' ? 'kanban' : 'table'

  return { q, status, source, sort, order, page, view }
}

/**
 * Сериализует фильтры в URL: значения по умолчанию опускаются, чтобы ссылки были короткими.
 */
export function filtersToSearchParams(filters: ApplicationsFilters): URLSearchParams {
  const params = new URLSearchParams()
  if (filters.q !== '') params.set('q', filters.q)
  if (filters.status !== '') params.set('status', filters.status)
  if (filters.source !== '') params.set('source', filters.source)
  // При активном поиске сортировка по умолчанию — релевантность; явный выбор updatedAt пишем в URL.
  const defaultSort: SortField = filters.q !== '' ? 'relevance' : DEFAULT_FILTERS.sort
  if (filters.sort !== defaultSort) params.set('sort', filters.sort)
  if (filters.order !== defaultOrderForSort(filters.sort)) params.set('order', filters.order)
  if (filters.page !== 1) params.set('page', String(filters.page))
  if (filters.view !== 'table') params.set('view', filters.view)
  return params
}

export function hasActiveFilters(filters: ApplicationsFilters): boolean {
  const defaultSort: SortField = filters.q !== '' ? 'relevance' : DEFAULT_FILTERS.sort
  return (
    filters.q !== '' ||
    filters.status !== '' ||
    filters.source !== '' ||
    filters.sort !== defaultSort ||
    filters.order !== defaultOrderForSort(filters.sort)
  )
}

/**
 * Параметры запроса списка.
 * - Таблица: учитывает фильтр статуса и пагинацию (10 на страницу).
 * - Канбан: забирает все колонки (до 200 откликов) и не применяет фильтр статуса,
 *   чтобы выбранный статус подсвечивался, а перетаскивание оставалось доступным.
 */
export function buildApplicationsQuery(filters: ApplicationsFilters): ApplicationsQuery {
  const query: ApplicationsQuery = {
    sort: filters.sort,
    order: filters.order,
  }
  if (filters.q !== '') query.q = filters.q
  if (filters.source !== '') query.source = filters.source

  if (filters.view === 'kanban') {
    query.perPage = KANBAN_PER_PAGE
    query.page = 1
    return query
  }

  if (filters.status !== '') query.status = filters.status
  query.page = filters.page
  query.perPage = TABLE_PER_PAGE
  return query
}

export function resetFilterPatch(filters: ApplicationsFilters): Partial<ApplicationsFilters> {
  return {
    q: '',
    status: '',
    source: '',
    sort: DEFAULT_FILTERS.sort,
    order: DEFAULT_FILTERS.order,
    page: 1,
    view: filters.view,
  }
}
