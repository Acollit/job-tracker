import { expect, test, type Page } from '@playwright/test'
import { listFromApi, loginDemo } from './helpers'

// Узкий мобильный экран: страницы не должны давать горизонтальную прокрутку.
test.use({ viewport: { width: 360, height: 780 } })

async function expectNoHorizontalOverflow(page: Page, label: string) {
  await page.waitForTimeout(250)
  const metrics = await page.evaluate(() => {
    const viewport = window.innerWidth
    const document = document.documentElement.scrollWidth
    // При переполнении перечисляем элементы, выходящие за вьюпорт, — так причина видна в отчёте CI.
    const offenders: string[] = []
    if (document > viewport) {
      for (const el of document.querySelectorAll<HTMLElement>('body *')) {
        const rect = el.getBoundingClientRect()
        if (rect.width === 0 || rect.height === 0) continue
        if (rect.right > viewport + 0.5 || rect.left < -0.5) {
          const text = (el.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 24)
          offenders.push(
            `${el.tagName.toLowerCase()}[${Math.round(rect.left)}..${Math.round(rect.right)}] «${text}»`,
          )
        }
      }
    }
    return { viewport, document, offenders: offenders.slice(0, 10) }
  })
  expect(
    metrics.document,
    `горизонтальная прокрутка на «${label}»: ${metrics.document}px > ${metrics.viewport}px; ${metrics.offenders.join(' | ')}`,
  ).toBeLessThanOrEqual(metrics.viewport)
}

test.describe('Мобильная вёрстка от 360px', () => {
  test('все основные страницы помещаются по ширине экрана', async ({ page }) => {
    await page.goto('/login')
    await expect(page.getByRole('heading', { name: 'Вход в аккаунт' })).toBeVisible()
    await expectNoHorizontalOverflow(page, 'вход')

    await page.goto('/register')
    await expect(page.getByRole('heading', { name: 'Создать аккаунт' })).toBeVisible()
    await expectNoHorizontalOverflow(page, 'регистрация')

    await loginDemo(page)
    await expect(page.getByRole('heading', { name: 'Воронка откликов' })).toBeVisible()
    await expectNoHorizontalOverflow(page, 'дашборд')

    await page.goto('/applications')
    await expect(page.getByText(/Найдено:/).first()).toBeVisible()
    // На мобильных таблица заменена карточками-списком (десктопная таблица скрыта).
    await expect(page.getByRole('table')).toBeHidden()
    await expect(page.getByRole('link', { name: /Альфа Код/ }).first()).toBeVisible()
    await expectNoHorizontalOverflow(page, 'список откликов')

    await page.getByRole('button', { name: 'Канбан' }).click()
    await expect(page.getByRole('article').first()).toBeVisible()
    await expectNoHorizontalOverflow(page, 'канбан')

    await page.goto('/applications/new')
    await expect(page.getByRole('heading', { name: 'Новый отклик', level: 1 })).toBeVisible()
    await expectNoHorizontalOverflow(page, 'новая форма')

    const [first] = (await listFromApi(page, 'perPage=1')).items
    await page.goto(`/applications/${first.id}`)
    await expect(page.getByRole('heading', { name: 'Сменить статус' })).toBeVisible()
    await expectNoHorizontalOverflow(page, 'карточка отклика')

    await page.goto('/settings')
    await expect(page.getByRole('heading', { name: 'Настройки', level: 1 })).toBeVisible()
    await expectNoHorizontalOverflow(page, 'настройки')

    await page.goto('/nope')
    await expect(page.getByRole('heading', { name: 'Страница не найдена' })).toBeVisible()
    await expectNoHorizontalOverflow(page, '404')
  })
})
