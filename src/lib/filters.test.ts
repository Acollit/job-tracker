import { describe, expect, it } from 'vitest'
import {
  buildApplicationsQuery,
  DEFAULT_FILTERS,
  defaultOrderForSort,
  filtersToSearchParams,
  hasActiveFilters,
  isSortField,
  KANBAN_PER_PAGE,
  parseFilters,
  resetFilterPatch,
  SEARCH_DEBOUNCE_MS,
  TABLE_PER_PAGE,
} from './filters'

const params = (query: string) => new URLSearchParams(query)

describe('parseFilters', () => {
  it('возвращает значения по умолчанию для пустого адреса', () => {
    expect(parseFilters(params(''))).toEqual(DEFAULT_FILTERS)
  })

  it('читает валидные параметры из адреса', () => {
    const filters = parseFilters(
      params('q=react&status=interview&source=hh.ru&sort=company&order=desc&page=3&view=kanban'),
    )
    expect(filters).toEqual({
      q: 'react',
      status: 'interview',
      source: 'hh.ru',
      sort: 'company',
      order: 'desc',
      page: 3,
      view: 'kanban',
    })
  })

  it('отбрасывает неизвестные статус, сортировку, страницу и вид', () => {
    const filters = parseFilters(params('status=dream&sort=password&page=-2&view=grid&order=sideways'))
    expect(filters).toEqual(DEFAULT_FILTERS)
  })

  it('обрезает длинные q и source, приводит страницу к целому числу', () => {
    const filters = parseFilters(
      params(`q=${'a'.repeat(150)}&source=${'b'.repeat(90)}&page=2.5&sort=nextActionAt`),
    )
    expect(filters.q).toHaveLength(100)
    expect(filters.source).toHaveLength(60)
    expect(filters.page).toBe(1)
    expect(filters.sort).toBe('nextActionAt')
    expect(filters.order).toBe('asc')
  })

  it('для сортировки без явного порядка выбирает направление по умолчанию', () => {
    expect(parseFilters(params('sort=company')).order).toBe('asc')
    expect(parseFilters(params('sort=updatedAt')).order).toBe('desc')
    expect(parseFilters(params('sort=salaryMin')).order).toBe('desc')
  })

  it('при поиске по умолчанию выбирает релевантность, а без поиска игнорирует её', () => {
    const found = parseFilters(params('q=react'))
    expect(found.sort).toBe('relevance')
    expect(found.order).toBe('desc')

    const explicitDate = parseFilters(params('q=react&sort=updatedAt'))
    expect(explicitDate.sort).toBe('updatedAt')
    expect(explicitDate.order).toBe('desc')

    const withoutQuery = parseFilters(params('sort=relevance&order=asc'))
    expect(withoutQuery.sort).toBe('updatedAt')
    expect(withoutQuery.order).toBe('asc')
  })
})

describe('filtersToSearchParams', () => {
  it('не пишет в адрес значения по умолчанию', () => {
    expect(filtersToSearchParams(DEFAULT_FILTERS).toString()).toBe('')
  })

  it('сериализует только изменённые поля', () => {
    const search = filtersToSearchParams({
      ...DEFAULT_FILTERS,
      q: 'typescript',
      status: 'offer',
      source: 'Хабр Карьера',
      sort: 'company',
      order: 'asc',
      page: 2,
    })
    expect([...search.entries()]).toEqual([
      ['q', 'typescript'],
      ['status', 'offer'],
      ['source', 'Хабр Карьера'],
      ['sort', 'company'],
      ['page', '2'],
    ])
  })

  it('при поиске опускает релевантность, но явно сохраняет другую сортировку', () => {
    const relevance = filtersToSearchParams({ ...DEFAULT_FILTERS, q: 'react', sort: 'relevance' })
    expect([...relevance.entries()]).toEqual([['q', 'react']])

    const byDate = filtersToSearchParams({ ...DEFAULT_FILTERS, q: 'react', sort: 'updatedAt' })
    expect([...byDate.entries()]).toEqual([
      ['q', 'react'],
      ['sort', 'updatedAt'],
    ])
    expect(parseFilters(byDate).sort).toBe('updatedAt')
    expect(parseFilters(relevance).sort).toBe('relevance')
  })

  it('сериализует нестандартный порядок сортировки', () => {
    const search = filtersToSearchParams({ ...DEFAULT_FILTERS, sort: 'company', order: 'desc' })
    expect([...search.entries()]).toEqual([
      ['sort', 'company'],
      ['order', 'desc'],
    ])
  })

  it('parseFilters и filtersToSearchParams взаимно обратны', () => {
    const filters = {
      q: 'react',
      status: 'screening' as const,
      source: 'hh.ru',
      sort: 'salaryMax' as const,
      order: 'asc' as const,
      page: 4,
      view: 'kanban' as const,
    }
    expect(parseFilters(filtersToSearchParams(filters))).toEqual(filters)
  })
})

describe('buildApplicationsQuery', () => {
  it('для таблицы передаёт фильтр статуса, страницу и 10 записей на страницу', () => {
    const query = buildApplicationsQuery({
      ...DEFAULT_FILTERS,
      q: 'react',
      status: 'applied',
      source: 'hh.ru',
      sort: 'company',
      order: 'asc',
      page: 2,
    })
    expect(query).toEqual({
      q: 'react',
      status: 'applied',
      source: 'hh.ru',
      sort: 'company',
      order: 'asc',
      page: 2,
      perPage: TABLE_PER_PAGE,
    })
    expect(query.perPage).toBe(10)
  })

  it('не передаёт пустые q, status и source', () => {
    expect(buildApplicationsQuery(DEFAULT_FILTERS)).toEqual({
      sort: 'updatedAt',
      order: 'desc',
      page: 1,
      perPage: 10,
    })
  })

  it('для канбана игнорирует фильтр статуса и пагинацию, запрашивая до 200 записей', () => {
    const query = buildApplicationsQuery({
      ...DEFAULT_FILTERS,
      status: 'interview',
      view: 'kanban',
      page: 3,
      sort: 'company',
      order: 'asc',
    })
    expect(query).toEqual({
      sort: 'company',
      order: 'asc',
      page: 1,
      perPage: KANBAN_PER_PAGE,
    })
    expect(query.status).toBeUndefined()
    expect(query.perPage).toBe(200)
  })
})

describe('вспомогательные функции фильтров', () => {
  it('hasActiveFilters игнорирует страницу и вид, но учитывает поиск, статус, источник и сортировку', () => {
    expect(hasActiveFilters(DEFAULT_FILTERS)).toBe(false)
    expect(hasActiveFilters({ ...DEFAULT_FILTERS, page: 5, view: 'kanban' })).toBe(false)
    expect(hasActiveFilters({ ...DEFAULT_FILTERS, q: 'x' })).toBe(true)
    expect(hasActiveFilters({ ...DEFAULT_FILTERS, status: 'offer' })).toBe(true)
    expect(hasActiveFilters({ ...DEFAULT_FILTERS, source: 'hh.ru' })).toBe(true)
    expect(hasActiveFilters({ ...DEFAULT_FILTERS, sort: 'company' })).toBe(true)
    expect(hasActiveFilters({ ...DEFAULT_FILTERS, order: 'asc' })).toBe(true)
  })

  it('сброс фильтров сохраняет выбранный вид и возвращает первую страницу', () => {
    const patch = resetFilterPatch({
      q: 'react',
      status: 'offer',
      source: 'hh.ru',
      sort: 'company',
      order: 'asc',
      page: 4,
      view: 'kanban',
    })
    expect(patch).toEqual({
      q: '',
      status: '',
      source: '',
      sort: 'updatedAt',
      order: 'desc',
      page: 1,
      view: 'kanban',
    })
  })

  it('направление сортировки по умолчанию зависит от поля', () => {
    expect(defaultOrderForSort('company')).toBe('asc')
    expect(defaultOrderForSort('position')).toBe('asc')
    expect(defaultOrderForSort('nextActionAt')).toBe('asc')
    expect(defaultOrderForSort('appliedAt')).toBe('asc')
    expect(defaultOrderForSort('updatedAt')).toBe('desc')
    expect(defaultOrderForSort('createdAt')).toBe('desc')
    expect(defaultOrderForSort('salaryMin')).toBe('desc')
    expect(defaultOrderForSort('status')).toBe('desc')
    expect(defaultOrderForSort('relevance')).toBe('desc')
  })

  it('isSortField принимает только известные поля сортировки', () => {
    expect(isSortField('salaryMax')).toBe(true)
    expect(isSortField('relevance')).toBe(true)
    expect(isSortField('password')).toBe(false)
  })

  it('задержка поиска — 350 мс', () => {
    expect(SEARCH_DEBOUNCE_MS).toBe(350)
  })
})
