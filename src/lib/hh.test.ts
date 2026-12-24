import { describe, expect, it } from 'vitest'
import type { HhVacancy } from '../types'
import {
  emptyHhSearchFormValues,
  formatVacancySalary,
  hhFiltersToSearchParams,
  hhQueryFromFilters,
  hhSearchFormSchema,
  hhVacancyNotes,
  hhVacancyToApplication,
  parseHhSearchParams,
} from './hh'
import { HH_TEST_VACANCIES } from '../test/hhFixtures'

function makeVacancy(overrides: Partial<HhVacancy> = {}): HhVacancy {
  return {
    id: '1',
    name: 'Frontend-разработчик',
    company: 'Компания',
    url: 'https://hh.ru/vacancy/1',
    area: 'Москва',
    salaryFrom: 100000,
    salaryTo: 150000,
    currency: 'RUB',
    gross: true,
    experience: 'От 1 до 3 лет',
    employment: 'Полная занятость',
    workFormat: 'Удалённо',
    publishedAt: '2026-12-23T10:00:00+0300',
    snippetRequirement: 'React',
    snippetResponsibility: 'Разработка интерфейсов',
    trackedApplicationId: null,
    ...overrides,
  }
}

describe('параметры поиска hh.ru в URL', () => {
  it('читает корректные фильтры и страницу', () => {
    const parsed = parseHhSearchParams(
      new URLSearchParams(
        'text=++React++%D1%80%D0%B0%D0%B7%D1%80%D0%B0%D0%B1%D0%BE%D1%82%D1%87%D0%B8%D0%BA+&area=1&salary=150000&onlyWithSalary=1&experience=between1And3&page=3',
      ),
    )
    expect(parsed).toEqual({
      filters: {
        text: 'React разработчик',
        area: '1',
        salary: '150000',
        experience: 'between1And3',
        onlyWithSalary: true,
      },
      page: 3,
      active: true,
    })
  })

  it('отбрасывает некорректные значения, не ломая страницу', () => {
    const parsed = parseHhSearchParams(
      new URLSearchParams('text=a&area=Москва&salary=0&onlyWithSalary=yes&experience=senior&page=101'),
    )
    expect(parsed.filters).toEqual({
      text: 'a',
      area: '',
      salary: '',
      experience: '',
      onlyWithSalary: false,
    })
    expect(parsed.page).toBe(1)
    expect(parsed.active).toBe(false)
  })

  it('ограничивает слишком длинный текст и принимает onlyWithSalary=true', () => {
    const parsed = parseHhSearchParams(
      new URLSearchParams(`text=${'я'.repeat(120)}&onlyWithSalary=true&salary=00150000&page=100`),
    )
    expect(parsed.filters.text).toHaveLength(100)
    expect(parsed.filters.salary).toBe('150000')
    expect(parsed.filters.onlyWithSalary).toBe(true)
    expect(parsed.page).toBe(100)
    expect(parsed.active).toBe(true)
  })

  it('собирает query string только из заполненных полей', () => {
    const params = hhFiltersToSearchParams(
      { text: '  React   разработчик ', area: ' 1 ', salary: '150000', experience: 'moreThan6', onlyWithSalary: true },
      2,
    )
    expect(params.toString()).toBe(
      'text=React+%D1%80%D0%B0%D0%B7%D1%80%D0%B0%D0%B1%D0%BE%D1%82%D1%87%D0%B8%D0%BA&area=1&salary=150000&experience=moreThan6&onlyWithSalary=1&page=2',
    )
    expect(hhFiltersToSearchParams(emptyHhSearchFormValues()).toString()).toBe('')
  })

  it('превращает фильтры в параметры API, опуская пустые значения', () => {
    expect(hhQueryFromFilters(emptyHhSearchFormValues())).toEqual({
      text: '',
      area: undefined,
      salary: undefined,
      onlyWithSalary: undefined,
      experience: undefined,
      page: undefined,
    })
    expect(
      hhQueryFromFilters(
        { text: ' React  разработчик ', area: '2', salary: '200000', experience: 'noExperience', onlyWithSalary: true },
        2,
      ),
    ).toEqual({
      text: 'React разработчик',
      area: '2',
      salary: 200000,
      onlyWithSalary: true,
      experience: 'noExperience',
      page: 2,
    })
  })
})

describe('валидация формы поиска hh.ru', () => {
  it('пропускает корректные значения', () => {
    const result = hhSearchFormSchema.safeParse({
      text: 'React',
      area: '113',
      salary: '150000',
      experience: 'between1And3',
      onlyWithSalary: true,
    })
    expect(result.success).toBe(true)
  })

  it('показывает понятные ошибки для пустого запроса, региона и зарплаты', () => {
    const result = hhSearchFormSchema.safeParse({
      text: ' ',
      area: 'Москва',
      salary: '0',
      experience: 'senior',
      onlyWithSalary: false,
    })
    expect(result.success).toBe(false)
    if (result.success) return
    const errors = Object.fromEntries(result.error.issues.map((issue) => [issue.path[0], issue.message]))
    expect(errors).toMatchObject({
      text: 'Введите минимум 2 символа',
      area: 'Укажите числовой id региона',
      salary: 'Укажите сумму от 1 до 10 000 000 ₽',
      experience: expect.any(String),
    })
  })
})

describe('карточка вакансии hh.ru', () => {
  it('показывает зарплату с валютой и оговоркой про налоги', () => {
    expect(formatVacancySalary(makeVacancy())).toBe('100 000 – 150 000 ₽ до вычета налогов')
    expect(formatVacancySalary(makeVacancy({ gross: false }))).toBe('100 000 – 150 000 ₽ на руки')
    expect(formatVacancySalary(makeVacancy({ gross: null, salaryTo: null }))).toBe('от 100 000 ₽')
    expect(formatVacancySalary(makeVacancy({ currency: 'EUR', gross: null }))).toBe('100 000 – 150 000 €')
  })

  it('сообщает, если зарплата или валюта не указаны', () => {
    expect(formatVacancySalary(makeVacancy({ salaryFrom: null, salaryTo: null }))).toBe('Зарплата не указана')
    expect(
      formatVacancySalary(makeVacancy({ currency: null, salaryFrom: 100000, salaryTo: 150000 })),
    ).toBe('Зарплата не указана')
  })

  it('переносит вакансию в отклик: источник, ссылка, зарплата, регион и заметки', () => {
    const vacancy = makeVacancy({ salaryFrom: 150000, salaryTo: null, gross: true })
    expect(hhVacancyToApplication(vacancy)).toEqual({
      company: 'Компания',
      position: 'Frontend-разработчик',
      source: 'hh.ru',
      vacancyUrl: 'https://hh.ru/vacancy/1',
      salaryMin: 150000,
      salaryMax: null,
      currency: 'RUB',
      stack: [],
      location: 'Москва',
      contacts: '',
      notes: 'Требования: React\n\nОбязанности: Разработка интерфейсов',
      appliedAt: null,
      nextActionAt: null,
      nextActionNote: '',
    })
  })

  it('не сохраняет зарплату в неподдерживаемой валюте и переносит только непустые части заметок', () => {
    const payload = hhVacancyToApplication(
      makeVacancy({
        currency: null,
        salaryFrom: 100000,
        salaryTo: 150000,
        snippetRequirement: 'TypeScript',
        snippetResponsibility: '',
      }),
    )
    expect(payload.salaryMin).toBeNull()
    expect(payload.salaryMax).toBeNull()
    expect(payload.currency).toBe('RUB')
    expect(payload.notes).toBe('Требования: TypeScript')
    expect(hhVacancyNotes({ snippetRequirement: '', snippetResponsibility: '' })).toBe('')
  })

  it('фикстура MSW содержит вакансии с зарплатой, без зарплаты и в разных форматах работы', () => {
    expect(HH_TEST_VACANCIES.map((vacancy) => vacancy.id)).toEqual(['130001', '130002', '130003', '130004'])
    expect(HH_TEST_VACANCIES.some((vacancy) => vacancy.salaryFrom === null && vacancy.currency === null)).toBe(true)
    expect(HH_TEST_VACANCIES.some((vacancy) => vacancy.experience === 'Нет опыта')).toBe(true)
  })
})
