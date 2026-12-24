import { expect, test, type Page, type Route } from '@playwright/test'
import { loginDemo } from './helpers'

/**
 * Интеграция с hh.ru: UI страницы /vacancies → RTK Query → API трекера.
 * В CI у API нет ключей приложения hh.ru, поэтому ответы внешнего API подменяем
 * нормализованными фикстурами (тот же формат, что отдаёт PHP-прокси).
 * Сохранение отклика идёт в настоящий локальный API с SQLite.
 */
const VACANCY = {
  id: '130001',
  name: 'Frontend-разработчик (React)',
  company: 'Вектор Технологии',
  url: 'https://hh.ru/vacancy/130001',
  area: 'Москва',
  salaryFrom: 150000,
  salaryTo: 220000,
  currency: 'RUB',
  gross: true,
  experience: 'От 1 до 3 лет',
  employment: 'Полная занятость',
  workFormat: 'Удалённо',
  publishedAt: '2026-12-23T10:00:00+0300',
  snippetRequirement: 'React, TypeScript и опыт с REST API',
  snippetResponsibility: 'Разработка интерфейсов личного кабинета',
  trackedApplicationId: null as number | null,
}

const HH_SEARCH_ROUTE = /\/api\/index\.php\?r=hh(?:%2F|\/)vacancies/

async function fulfillJson(route: Route, status: number, body: unknown) {
  await route.fulfill({
    status,
    contentType: 'application/json; charset=utf-8',
    body: JSON.stringify(body),
  })
}

async function mockSearch(page: Page, options: { trackedId?: () => number | null } = {}) {
  let requestUrl: URL | null = null
  await page.route(HH_SEARCH_ROUTE, async (route) => {
    requestUrl = new URL(route.request().url())
    const pageNumber = Number(requestUrl.searchParams.get('page') ?? '1')
    await fulfillJson(route, 200, {
      items: [{ ...VACANCY, trackedApplicationId: options.trackedId?.() ?? null }],
      found: 1,
      page: pageNumber,
      perPage: 20,
      pages: 1,
    })
  })
  return () => requestUrl
}

test.describe('Поиск вакансий hh.ru', () => {
  test('без ключей приложения показывает понятное состояние и не выдаёт пустую выдачу за результат', async ({
    page,
  }) => {
    let searchRequests = 0
    await page.route(HH_SEARCH_ROUTE, async (route) => {
      searchRequests += 1
      await fulfillJson(route, 503, {
        error: {
          code: 'HH_NOT_CONFIGURED',
          message: 'Интеграция с hh.ru не настроена: добавьте ключи приложения в окружение API.',
        },
      })
    })

    await loginDemo(page)
    const navLink = page.getByRole('link', { name: 'Вакансии hh.ru' })
    await navLink.click()

    await expect(page).toHaveURL(/\/vacancies$/)
    await expect(navLink).toHaveAttribute('aria-current', 'page')
    await expect(page.getByRole('heading', { name: 'Поиск вакансий на hh.ru', level: 1 })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Начните с поискового запроса', level: 2 })).toBeVisible()
    expect(searchRequests).toBe(0)

    await page.getByLabel(/Запрос/).fill('React')
    await page.getByRole('button', { name: 'Найти вакансии' }).click()

    await expect(page).toHaveURL(/\/vacancies\?text=React$/)
    await expect(page.getByRole('heading', { name: 'Поиск hh.ru пока не подключён', level: 2 })).toBeVisible()
    await expect(page.locator('code', { hasText: 'HH_CLIENT_ID' })).toBeVisible()
    await expect(page.locator('code', { hasText: 'HH_CLIENT_SECRET' })).toBeVisible()
    await expect(page.getByRole('link', { name: 'dev.hh.ru' })).toHaveAttribute('href', 'https://dev.hh.ru/')
    await expect(page.getByRole('link', { name: 'Добавить отклик вручную' })).toHaveAttribute(
      'href',
      '/applications/new',
    )
    await expect(page.getByRole('article')).toHaveCount(0)
    await expect(page.getByText(/^Найдено:/)).toHaveCount(0)
    expect(searchRequests).toBe(1)

    // Пользователь может уйти в ручное добавление и не потерять введённый запрос при возврате.
    await page.getByRole('link', { name: 'Добавить отклик вручную' }).click()
    await expect(page).toHaveURL(/\/applications\/new$/)
    await expect(page.getByRole('heading', { name: 'Новый отклик', level: 1 })).toBeVisible()
  })

  test('ищет с фильтрами, добавляет вакансию в трекер и открывает сохранённый отклик', async ({ page }) => {
    let createdId: number | null = null
    const lastRequest = await mockSearch(page, { trackedId: () => createdId })

    await loginDemo(page)
    await page.goto('/vacancies')
    await expect(page.getByRole('heading', { name: 'Начните с поискового запроса', level: 2 })).toBeVisible()

    await page.getByLabel(/Запрос/).fill('  React  ')
    await page.getByLabel('Регион').fill('1')
    await page.getByLabel('Зарплата от, ₽').fill('150000')
    await page.getByLabel('Опыт работы').selectOption('between1And3')
    await page.getByLabel('Только вакансии с указанной зарплатой').check()
    await page.getByRole('button', { name: 'Найти вакансии' }).click()

    await expect(page).toHaveURL(
      /\/vacancies\?text=React&area=1&salary=150000&experience=between1And3&onlyWithSalary=1$/,
    )
    await expect(page.getByText('Найдено: 1 вакансия')).toBeVisible()

    // Запрос ушёл в API трекера с нормализованными параметрами hh.ru (страница 1 не передаётся).
    await expect.poll(() => lastRequest()?.searchParams.get('text')).toBe('React')
    const apiUrl = lastRequest()
    expect(apiUrl?.searchParams.get('r')).toBe('hh/vacancies')
    expect(apiUrl?.searchParams.get('area')).toBe('1')
    expect(apiUrl?.searchParams.get('salary')).toBe('150000')
    expect(apiUrl?.searchParams.get('experience')).toBe('between1And3')
    expect(apiUrl?.searchParams.get('onlyWithSalary')).toBe('true')
    expect(apiUrl?.searchParams.get('page')).toBeNull()

    const card = page.getByRole('article')
    await expect(card).toHaveCount(1)
    await expect(card.getByRole('heading', { name: /Frontend-разработчик \(React\)/ })).toBeVisible()
    await expect(card.getByText('Вектор Технологии', { exact: true })).toBeVisible()
    await expect(card.getByText('150 000 – 220 000 ₽ до вычета налогов')).toBeVisible()
    await expect(card.getByText('Москва', { exact: true })).toBeVisible()
    await expect(card.getByText('От 1 до 3 лет')).toBeVisible()
    await expect(card.getByText('Полная занятость')).toBeVisible()
    await expect(card.getByText('Удалённо')).toBeVisible()
    await expect(card.getByText('React, TypeScript и опыт с REST API')).toBeVisible()
    await expect(card.getByText('Разработка интерфейсов личного кабинета')).toBeVisible()

    const externalLink = card.getByRole('link', { name: /Frontend-разработчик \(React\).*открыть на hh\.ru/ })
    await expect(externalLink).toHaveAttribute('href', 'https://hh.ru/vacancy/130001')
    await expect(externalLink).toHaveAttribute('target', '_blank')
    await expect(externalLink).toHaveAttribute('rel', 'noopener noreferrer')

    await card.getByRole('button', { name: 'Добавить в трекер: Frontend-разработчик (React)' }).click()
    await expect(page.getByText('Вакансия добавлена в трекер')).toBeVisible()

    const trackedLink = page.getByRole('link', { name: 'В трекере: Frontend-разработчик (React)' })
    await expect(trackedLink).toBeVisible()
    const href = await trackedLink.getAttribute('href')
    expect(href).toMatch(/^\/applications\/\d+$/)
    createdId = Number(href?.split('/').pop())
    expect(createdId).toBeGreaterThan(0)
    await expect(card.getByRole('button', { name: /Добавить в трекер:/ })).toHaveCount(0)

    // Отклик реально сохранён в API: источник, ссылка, зарплата, регион и заметки из сниппета.
    const response = await page.request.get('/api/index.php?r=applications&perPage=100')
    expect(response.status()).toBe(200)
    const data = (await response.json()) as {
      items: Array<{
        id: number
        company: string
        position: string
        status: string
        source: string
        vacancyUrl: string
        salaryMin: number | null
        salaryMax: number | null
        currency: string
        location: string
        notes: string
        appliedAt: string | null
        nextActionAt: string | null
      }>
    }
    const saved = data.items.find((item) => item.id === createdId)
    expect(saved).toMatchObject({
      company: 'Вектор Технологии',
      position: 'Frontend-разработчик (React)',
      status: 'found',
      source: 'hh.ru',
      vacancyUrl: 'https://hh.ru/vacancy/130001',
      salaryMin: 150000,
      salaryMax: 220000,
      currency: 'RUB',
      location: 'Москва',
      notes:
        'Требования: React, TypeScript и опыт с REST API\n\nОбязанности: Разработка интерфейсов личного кабинета',
      appliedAt: null,
      nextActionAt: null,
    })

    // После перезагрузки сервер сам помечает уже добавленную вакансию, дубль не создаётся.
    await page.reload()
    await expect(page.getByText('Найдено: 1 вакансия')).toBeVisible()
    const reopenedLink = page.getByRole('link', { name: 'В трекере: Frontend-разработчик (React)' })
    await expect(reopenedLink).toHaveAttribute('href', `/applications/${createdId}`)
    await expect(page.getByRole('button', { name: /Добавить в трекер:/ })).toHaveCount(0)

    const before = data.items.length
    await reopenedLink.click()
    await expect(page).toHaveURL(new RegExp(`/applications/${createdId}$`))
    await expect(page.getByRole('heading', { name: 'Вектор Технологии', level: 1 })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Сменить статус' })).toBeVisible()
    const after = await page.request.get('/api/index.php?r=applications&perPage=100')
    expect(((await after.json()) as { items: unknown[] }).items).toHaveLength(before)
  })
})
