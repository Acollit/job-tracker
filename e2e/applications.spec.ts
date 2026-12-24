import { expect, test } from '@playwright/test'
import { listFromApi, loginDemo } from './helpers'

test.describe('Отклики: список, фильтры и канбан', () => {
  test('показывает таблицу демо-откликов и обновляет выбор статуса в адресе', async ({ page }) => {
    await loginDemo(page)
    await page.goto('/applications')

    await expect(page.getByRole('heading', { name: 'Отклики', level: 1 })).toBeVisible()
    const table = page.getByRole('table')
    await expect(table).toBeVisible()
    await expect(table).toContainText('Альфа Код')

    const all = await listFromApi(page)
    expect(all.total).toBeGreaterThan(10)
    const total = await page.getByText(/Найдено:/).first().innerText()
    expect(total.replace(/\s+/g, ' ')).toMatch(new RegExp(`^Найдено: ${all.total} `))

    // У таблицы 10 строк на странице и пагинация.
    await expect(table.locator('tbody tr')).toHaveCount(10)
    await expect(page.getByRole('navigation', { name: 'Пагинация списка откликов' })).toContainText(`1–10 из ${all.total}`)

    // Фильтр по статусу пишется в URL, кнопка получает aria-pressed, в таблице только подходящие отклики.
    const statusFilter = page.getByRole('group', { name: 'Фильтр по статусу' })
    await statusFilter.getByRole('button', { name: 'Интервью', exact: true }).click()
    await expect(page).toHaveURL(/\/applications\?status=interview$/)
    await expect(statusFilter.getByRole('button', { name: 'Интервью', exact: true })).toHaveAttribute('aria-pressed', 'true')

    const interviews = await listFromApi(page, 'status=interview&perPage=100')
    expect(interviews.total).toBeGreaterThan(0)
    expect(interviews.total).toBeLessThan(all.total)
    await expect
      .poll(async () => (await page.getByText(/Найдено:/).first().innerText()).replace(/\s+/g, ' '))
      .toMatch(new RegExp(`^Найдено: ${interviews.total} `))
    for (const item of interviews.items) {
      await expect(table.getByRole('link', { name: item.company, exact: true })).toBeVisible()
    }
    // Отклик с другим статусом в отфильтрованную таблицу не попадает.
    const other = all.items.find((item) => item.status !== 'interview')
    expect(other).toBeDefined()
    await expect(table.getByRole('link', { name: other!.company, exact: true })).toHaveCount(0)

    // Сброс возвращает полный список.
    await page.getByRole('button', { name: 'Сбросить фильтры и сортировку' }).click()
    await expect(page).toHaveURL(/\/applications$/)
    await expect(table).toContainText('Альфа Код')
    await expect(statusFilter.getByRole('button', { name: 'Все статусы' })).toHaveAttribute('aria-pressed', 'true')
  })

  test('сортирует по колонке, переключает канбан и подсвечивает статус без скрытия карточек', async ({ page }) => {
    await loginDemo(page)
    await page.goto('/applications')
    await expect(page.getByRole('table')).toBeVisible()

    const companyHeader = page.getByRole('columnheader', { name: /Компания и должность/ })
    await page.getByRole('button', { name: /Компания и должность/ }).click()
    await expect(page).toHaveURL(/\/applications\?sort=company$/)
    await expect(companyHeader).toHaveAttribute('aria-sort', 'ascending')

    await page.getByRole('button', { name: /Компания и должность/ }).click()
    await expect(page).toHaveURL(/\/applications\?sort=company&order=desc$/)
    await expect(companyHeader).toHaveAttribute('aria-sort', 'descending')

    // Канбан всегда показывает все отклики пользователя (до 200 на доску).
    const all = await listFromApi(page)
    await page.getByRole('button', { name: 'Канбан' }).click()
    await expect(page).toHaveURL(/view=kanban/)
    await expect(page.getByRole('table')).toHaveCount(0)
    for (const label of ['Найдено', 'Отклик отправлен', 'Тестовое задание', 'Скрининг', 'Интервью', 'Оффер', 'Отказ', 'Отозван']) {
      await expect(page.getByRole('heading', { name: label, level: 2 })).toBeVisible()
    }
    await expect(page.getByRole('article')).toHaveCount(all.total)

    // Фильтр статуса в канбане только подсвечивает колонку, карточки остаются на доске.
    await page.getByRole('group', { name: 'Фильтр по статусу' }).getByRole('button', { name: 'Оффер', exact: true }).click()
    await expect(page).toHaveURL(/view=kanban/)
    await expect(page).toHaveURL(/status=offer/)
    await expect(page.getByRole('article')).toHaveCount(all.total)
    const offerColumn = page.getByRole('heading', { name: 'Оффер', level: 2 }).locator('xpath=ancestor::section')
    const foundColumn = page.getByRole('heading', { name: 'Найдено', level: 2 }).locator('xpath=ancestor::section')
    await expect(offerColumn).toHaveClass(/ring-indigo-200/)
    await expect(foundColumn).not.toHaveClass(/ring-indigo-200/)

    // Ссылка с параметрами восстанавливает вид и фильтр при открытии.
    await page.goto('/applications?view=kanban&status=offer')
    await expect(page.getByRole('heading', { name: 'Оффер', level: 2 })).toBeVisible()
    await expect(page.getByRole('article')).toHaveCount(all.total)
  })

  test('ищет по компании с задержкой ввода и различает пустой список и «ничего не найдено»', async ({ page }) => {
    await loginDemo(page)
    await page.goto('/applications')
    await expect(page.getByRole('table')).toBeVisible()

    const search = page.getByLabel('Поиск по откликам')
    await search.fill('Гиперборея')
    await expect(page).toHaveURL(/q=/)
    await expect(page.getByRole('table')).toContainText('Гиперборея')
    await expect(page.getByRole('table')).not.toContainText('Альфа Код')
    await expect(page.getByText(/Найдено:/)).toContainText(/1\s+отклик/)
    await expect(page.getByRole('button', { name: 'По релевантности' })).toHaveAttribute('aria-pressed', 'true')
    await expect(page.getByRole('table').locator('mark').filter({ hasText: 'Гиперборея' }).first()).toBeVisible()

    // Поиск по заметкам показывает сниппет с подсветкой и объясняет, почему отклик найден.
    await search.fill('портфолио')
    await expect(page.getByRole('table')).toContainText('Студия Пиксель')
    await expect(page.getByRole('table')).toContainText('Заметки:')
    await expect(
      page.getByRole('table').locator('mark').filter({ hasText: 'портфолио' }).first(),
    ).toBeVisible()

    await search.fill('нет-такой-компании')
    await expect(page.getByText('Ничего не найдено')).toBeVisible()
    await page.getByRole('button', { name: 'Сбросить фильтры и сортировку' }).first().click()
    await expect(page).toHaveURL(/\/applications$/)
    await expect(page.getByRole('table')).toContainText('Альфа Код')
    await expect(search).toHaveValue('')
  })
})

test.describe('Отклики: создание и смена статуса', () => {
  test('создаёт отклик через форму, меняет статус с комментарием и видит историю', async ({ page }) => {
    await loginDemo(page)
    await page.goto('/applications/new')
    await expect(page.getByRole('heading', { name: 'Новый отклик', level: 1 })).toBeVisible()

    // Пустая форма не отправляется и показывает ошибки у полей.
    await page.getByRole('button', { name: 'Создать отклик' }).click()
    await expect(page.getByText('Укажите компанию')).toBeVisible()
    await expect(page.getByText('Укажите должность')).toBeVisible()
    await expect(page).toHaveURL(/\/applications\/new$/)

    await page.getByLabel(/Компания/).fill('  Тестовая Компания  ')
    await page.getByLabel(/Должность/).fill('Frontend-разработчик (Playwright)')
    await page.getByLabel('Статус').selectOption('applied')
    await page.getByLabel('Источник').fill('hh.ru')
    await page.getByLabel('Стек').fill('React, TypeScript, react')
    await page.getByLabel('Зарплата от').fill('150000')
    await page.getByLabel('Зарплата до').fill('220000')
    await page.getByLabel('Что сделать').fill('Уточнить статус отклика')
    await page.getByRole('button', { name: 'Создать отклик' }).click()

    await expect(page).toHaveURL(/\/applications\/\d+$/)
    await expect(page.getByRole('heading', { name: 'Тестовая Компания', level: 1 })).toBeVisible()
    await expect(page.getByText('Отклик создан')).toBeVisible()
    await expect(page.getByLabel(/Компания/)).toHaveValue('Тестовая Компания')
    await expect(page.getByLabel('Стек')).toHaveValue('React, TypeScript')
    // Дата отклика подставилась сегодняшняя.
    const today = new Date().toISOString().slice(0, 10)
    await expect(page.getByLabel('Дата отклика')).toHaveValue(today)

    // Новая запись есть на сервере и в списке.
    const created = (await listFromApi(page)).items.find((item) => item.company === 'Тестовая Компания')
    expect(created).toBeDefined()
    expect(created).toMatchObject({
      position: 'Frontend-разработчик (Playwright)',
      status: 'applied',
      source: 'hh.ru',
    })

    // Меняем статус: из «Отклик отправлен» доступны не все переходы, оффера в кнопках нет.
    const changer = page.getByRole('region', { name: 'Сменить статус' })
    await expect(changer.getByRole('button', { name: 'Оффер', exact: true })).toHaveCount(0)
    await page.getByLabel(/Комментарий к событию/).fill('Назначили техническое интервью')
    await changer.getByRole('button', { name: 'Интервью', exact: true }).click()

    await expect(page.getByText('Статус изменён на «Интервью»')).toBeVisible()
    const header = page.locator('header:has(h1)').first()
    await expect(header.getByText('Интервью', { exact: true })).toBeVisible()
    await expect(page.getByLabel(/Комментарий к событию/)).toHaveValue('')

    const history = page.getByRole('region', { name: 'История статусов' })
    await expect(history.getByRole('listitem')).toHaveCount(2)
    await expect(history).toContainText('Назначили техническое интервью')

    // После интервью оффер уже доступен.
    await expect(changer.getByRole('button', { name: 'Оффер', exact: true })).toBeVisible()
    const updated = (await listFromApi(page)).items.find((item) => item.id === created!.id)
    expect(updated?.status).toBe('interview')

    // Находим отклик поиском в списке и открываем карточку из таблицы.
    await page.goto('/applications?q=Тестовая')
    await expect(page.getByRole('table')).toContainText('Тестовая Компания')
    await page.getByRole('link', { name: 'Тестовая Компания', exact: true }).first().click()
    await expect(page).toHaveURL(new RegExp(`/applications/${created!.id}$`))
    await expect(page.getByRole('heading', { name: 'Тестовая Компания', level: 1 })).toBeVisible()
  })

  test('удаляет отклик после подтверждения и возвращает к списку', async ({ page }) => {
    await loginDemo(page)
    await page.goto('/applications/new')
    await page.getByLabel(/Компания/).fill('Удаляемая Компания')
    await page.getByLabel(/Должность/).fill('Верстальщик')
    await page.getByRole('button', { name: 'Создать отклик' }).click()
    await expect(page).toHaveURL(/\/applications\/\d+$/)
    await expect(page.getByRole('heading', { name: 'Удаляемая Компания', level: 1 })).toBeVisible()

    const header = page.locator('header:has(h1)').first()
    await header.getByRole('button', { name: 'Удалить', exact: true }).click()
    const dialog = page.getByRole('dialog', { name: 'Удалить отклик?' })
    await dialog.getByRole('button', { name: 'Оставить' }).click()
    await expect(page.getByRole('heading', { name: 'Удаляемая Компания', level: 1 })).toBeVisible()

    await header.getByRole('button', { name: 'Удалить', exact: true }).click()
    await page.getByRole('dialog', { name: 'Удалить отклик?' }).getByRole('button', { name: 'Удалить', exact: true }).click()

    await expect(page.getByText('Отклик удалён')).toBeVisible()
    await expect(page).toHaveURL(/\/applications$/)
    await expect(page.getByRole('heading', { name: 'Отклики', level: 1 })).toBeVisible()
    const remaining = await listFromApi(page)
    expect(remaining.items.some((item) => item.company === 'Удаляемая Компания')).toBe(false)
  })

  test('показывает заглушку для несуществующего отклика', async ({ page }) => {
    await loginDemo(page)
    await page.goto('/applications/999999')
    await expect(page.getByRole('heading', { name: 'Отклик не найден' })).toBeVisible()
    await expect(page.getByRole('link', { name: 'К списку откликов' })).toBeVisible()
  })
})
