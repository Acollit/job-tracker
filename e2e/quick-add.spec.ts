import { expect, test } from '@playwright/test'
import { loginDemo } from './helpers'

/**
 * Быстрое добавление по ссылке: UI → API → форма → сохранение.
 * Ответ vacancy/preview подменяем фикстурой, чтобы e2e не зависел от внешних сайтов:
 * серверный разбор hh.ru и Хабр Карьеры проверяется PHP-тестами и живым smoke после деплоя.
 */
test.describe('Быстрое добавление по ссылке', () => {
  test('заполняет форму по ссылке hh.ru и сохраняет проверенный отклик', async ({ page }) => {
    let requestedBody: unknown = null
    await page.route(/\/api\/index\.php\?r=vacancy(?:%2F|\/)preview/, async (route) => {
      requestedBody = route.request().postDataJSON()
      await route.fulfill({
        status: 200,
        contentType: 'application/json; charset=utf-8',
        body: JSON.stringify({
          preview: {
            url: 'https://hh.ru/vacancy/140591018?query=frontend',
            source: 'hh.ru',
            company: 'ООО «Вектор»',
            position: 'Frontend-разработчик (React)',
            salaryMin: 180000,
            salaryMax: 250000,
            currency: 'RUB',
            stack: ['React', 'TypeScript', 'Redux Toolkit'],
            location: 'Москва, можно удалённо',
          },
        }),
      })
    })

    await loginDemo(page)
    await page.goto('/applications/new')
    await expect(page.getByRole('heading', { name: 'Новый отклик', level: 1 })).toBeVisible()

    const quickInput = page.getByLabel('Ссылка на вакансию для автозаполнения')
    await quickInput.fill('https://hh.ru/vacancy/140591018?query=frontend')
    await page.getByRole('button', { name: 'Заполнить по ссылке' }).click()

    await expect(
      page.getByText('Поля заполнены по ссылке — проверьте их и дополните перед сохранением.'),
    ).toBeVisible()
    expect(requestedBody).toEqual({ url: 'https://hh.ru/vacancy/140591018?query=frontend' })
    await expect(page.getByLabel('Компания')).toHaveValue('ООО «Вектор»')
    await expect(page.getByLabel('Должность')).toHaveValue('Frontend-разработчик (React)')
    await expect(page.getByLabel('Зарплата от')).toHaveValue('180000')
    await expect(page.getByLabel('Зарплата до')).toHaveValue('250000')
    await expect(page.getByLabel('Валюта')).toHaveValue('RUB')
    await expect(page.getByLabel('Источник')).toHaveValue('hh.ru')
    await expect(page.getByLabel('Ссылка на вакансию', { exact: true })).toHaveValue(
      'https://hh.ru/vacancy/140591018?query=frontend',
    )
    await expect(page.getByLabel('Стек')).toHaveValue('React, TypeScript, Redux Toolkit')
    await expect(page.getByLabel('Локация и формат')).toHaveValue('Москва, можно удалённо')

    await page.getByRole('button', { name: 'Создать отклик' }).click()
    await expect(page).toHaveURL(/\/applications\/\d+$/)
    await expect(page.getByRole('heading', { name: 'ООО «Вектор»', level: 1 })).toBeVisible()
    await expect(page.getByText('Отклик создан')).toBeVisible()

    const response = await page.request.get('/api/index.php?r=applications&perPage=100')
    expect(response.status()).toBe(200)
    const data = (await response.json()) as {
      items: Array<{
        company: string
        position: string
        source: string
        vacancyUrl: string
        salaryMin: number | null
        salaryMax: number | null
        stack: string[]
        location: string
      }>
    }
    const created = data.items.find((item) => item.company === 'ООО «Вектор»')
    expect(created).toMatchObject({
      position: 'Frontend-разработчик (React)',
      source: 'hh.ru',
      vacancyUrl: 'https://hh.ru/vacancy/140591018?query=frontend',
      salaryMin: 180000,
      salaryMax: 250000,
      stack: ['React', 'TypeScript', 'Redux Toolkit'],
      location: 'Москва, можно удалённо',
    })
  })

  test('для неподдерживаемой площадки сохраняет ссылку и не теряет введённые поля', async ({ page }) => {
    await page.route(/\/api\/index\.php\?r=vacancy(?:%2F|\/)preview/, (route) =>
      route.fulfill({
        status: 422,
        contentType: 'application/json; charset=utf-8',
        body: JSON.stringify({
          error: {
            code: 'VACANCY_UNSUPPORTED',
            message:
              'Автозаполнение пока работает только для вакансий hh.ru и Хабр Карьеры. Ссылка сохранена — заполните поля вручную.',
          },
        }),
      }),
    )

    await loginDemo(page)
    await page.goto('/applications/new')
    await page.getByLabel('Ссылка на вакансию для автозаполнения').fill('https://example.com/vacancy/42')
    await page.getByRole('button', { name: 'Заполнить по ссылке' }).click()

    await expect(page.getByText(/только для вакансий hh\.ru и Хабр Карьеры/)).toBeVisible()
    await expect(page.getByLabel('Ссылка на вакансию', { exact: true })).toHaveValue('https://example.com/vacancy/42')
    await expect(page.getByLabel('Источник')).toHaveValue('')
    await expect(page.getByLabel('Компания')).toHaveValue('')
  })
})
