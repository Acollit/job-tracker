import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'
import { listFromApi, loginDemo } from './helpers'

const DEMO_TOTAL = 18

test.describe('Экспорт, импорт и демо-данные', () => {
  test('экспорт недоступен без входа, а из настроек скачивается JSON и CSV со всеми откликами', async ({ page }) => {
    await page.goto('/login')
    const anonymous = await page.request.get('/api/index.php?r=export&format=json')
    expect(anonymous.status()).toBe(401)

    await loginDemo(page)
    await page.goto('/settings')
    await expect(page.getByRole('heading', { name: 'Настройки', level: 1 })).toBeVisible()

    const jsonLink = page.getByRole('link', { name: 'Скачать отклики в формате JSON' })
    await expect(jsonLink).toBeVisible()
    const [download] = await Promise.all([page.waitForEvent('download'), jsonLink.click()])
    expect(download.suggestedFilename()).toMatch(/^otkliki-\d{4}-\d{2}-\d{2}\.json$/)
    const jsonPath = await download.path()
    expect(jsonPath).not.toBeNull()
    const payload = JSON.parse(await readFile(jsonPath!, 'utf8')) as {
      version: number
      exportedAt: string
      applications: Array<{ company: string; status: string }>
    }
    expect(payload.version).toBe(1)
    expect(payload.applications).toHaveLength(DEMO_TOTAL)
    expect(payload.applications.map((item) => item.company)).toContain('Альфа Код')

    const csvResponse = await page.request.get('/api/index.php?r=export&format=csv')
    expect(csvResponse.status()).toBe(200)
    expect(csvResponse.headers()['content-type']).toContain('text/csv')
    expect(csvResponse.headers()['content-disposition']).toMatch(/attachment; filename="otkliki-\d{4}-\d{2}-\d{2}\.csv"/)
    const csv = await csvResponse.text()
    // UTF-8 BOM для Excel, разделитель «;», первая строка — заголовки.
    expect(csv.charCodeAt(0)).toBe(0xfeff)
    expect(csv).toContain('Компания;Должность;Статус;Источник')
    expect(csv).toContain('Альфа Код;Frontend-разработчик (React);')
  })

  test('импортирует JSON через настройки, а затем сбрасывает демо-данные к исходному набору', async ({ page }) => {
    await loginDemo(page)
    await page.goto('/settings')

    const input = page.locator('#import-file')
    // Файл без массива откликов отклоняется ещё в браузере.
    await input.setInputFiles({
      name: 'broken.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify({ version: 1 })),
    })
    await expect(page.getByRole('alert')).toContainText('В файле нет массива applications')
    await expect(page.getByRole('button', { name: 'Импортировать' })).toHaveCount(0)

    // Корректный файл показывается в предпросмотре и отправляется только после подтверждения.
    const file = {
      version: 1,
      applications: [
        {
          company: 'Импортная Компания',
          position: 'Frontend-разработчик',
          status: 'applied',
          source: 'hh.ru',
          stack: ['React', 'TypeScript'],
        },
        { company: 'Вторая Импортная', position: 'React-разработчик', status: 'found' },
      ],
    }
    await input.setInputFiles({
      name: 'otkliki.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(file)),
    })
    await expect(page.getByText(/Откликов в файле: 2/)).toBeVisible()
    expect((await listFromApi(page)).total).toBe(DEMO_TOTAL)

    await page.getByRole('button', { name: 'Импортировать' }).click()
    await expect(page.getByText('Импортировано откликов: 2').first()).toBeVisible()
    await expect(page.getByRole('link', { name: 'Открыть список откликов' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Импортировать' })).toHaveCount(0)

    const imported = await listFromApi(page)
    expect(imported.total).toBe(DEMO_TOTAL + 2)
    const added = imported.items.find((item) => item.company === 'Импортная Компания')
    expect(added).toMatchObject({ status: 'applied', source: 'hh.ru' })

    // Импортированные записи видны в списке.
    await page.goto('/applications?q=Импортная')
    await expect(page.getByRole('table')).toContainText('Импортная Компания')
    await expect(page.getByText(/Найдено:/)).toContainText(/2\s+отклика/)

    // Сброс демо-данных возвращает исходные 18 откликов.
    await page.goto('/settings')
    const resetButton = page.getByRole('button', { name: 'Сбросить демо-данные' })
    await resetButton.click()
    await page.getByRole('dialog', { name: 'Сбросить демо-данные?' }).getByRole('button', { name: 'Отмена' }).click()
    expect((await listFromApi(page)).total).toBe(DEMO_TOTAL + 2)

    await resetButton.click()
    await page.getByRole('dialog', { name: 'Сбросить демо-данные?' }).getByRole('button', { name: 'Сбросить', exact: true }).click()
    await expect(page.getByText('Демо-данные сброшены к исходному набору').first()).toBeVisible()
    await expect.poll(async () => (await listFromApi(page)).total).toBe(DEMO_TOTAL)
    const afterReset = await listFromApi(page)
    expect(afterReset.items.some((item) => item.company === 'Импортная Компания')).toBe(false)
  })
})
