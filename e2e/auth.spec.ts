import { expect, test } from '@playwright/test'
import { loginDemo } from './helpers'

test.describe('Вход и сессия', () => {
  test('неверный пароль показывает сообщение сервера и не пускает в приложение', async ({ page }) => {
    await page.goto('/login')
    await page.getByLabel(/Email/).fill('demo@otkliki.local')
    await page.getByLabel(/Пароль/).fill('wrong-password')
    await page.getByRole('button', { name: 'Войти', exact: true }).click()

    await expect(page.getByRole('alert')).toContainText('Неверный email или пароль')
    await expect(page).toHaveURL(/\/login$/)
  })

  test('демо-вход открывает дашборд с демо-баннером и синтетическими данными', async ({ page }) => {
    await page.goto('/login')
    await page.getByRole('button', { name: 'Войти в демо-аккаунт' }).click()

    await expect(page).toHaveURL(/\/$/)
    await expect(page.getByRole('heading', { name: 'Привет, Демо-пользователь!', level: 1 })).toBeVisible()
    await expect(page.getByText(/Данные синтетические и общие для всех/)).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Воронка откликов' })).toBeVisible()
    await expect(page.getByText('Всего откликов')).toBeVisible()
    await expect(page.getByText('Найдено', { exact: true }).first()).toBeVisible()
  })

  test('неавторизованного возвращает на вход, а после демо-входа открывает исходный адрес', async ({ page }) => {
    await page.goto('/applications?status=interview')
    await expect(page).toHaveURL(/\/login$/)
    await expect(page.getByRole('heading', { name: 'Вход в аккаунт' })).toBeVisible()

    await page.getByRole('button', { name: 'Войти в демо-аккаунт' }).click()
    await expect(page).toHaveURL(/\/applications\?status=interview$/)
    await expect(page.getByRole('heading', { name: 'Отклики', level: 1 })).toBeVisible()
    await expect(page.getByRole('group', { name: 'Фильтр по статусу' }).getByRole('button', { name: 'Интервью', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await expect(page.getByRole('table')).toBeVisible()
  })

  test('выход из аккаунта очищает сессию на сервере и закрывает защищённые страницы', async ({ page }) => {
    await loginDemo(page)
    await page.goto('/settings')

    const profile = page.getByRole('region', { name: 'Профиль' })
    await profile.getByRole('button', { name: 'Выйти из аккаунта' }).click()
    const dialog = page.getByRole('dialog', { name: 'Выйти из аккаунта?' })
    await dialog.getByRole('button', { name: 'Выйти', exact: true }).click()

    await expect(page).toHaveURL(/\/login$/)
    await expect(page.getByRole('heading', { name: 'Вход в аккаунт' })).toBeVisible()

    const me = await page.request.get('/api/index.php?r=auth/me')
    expect(me.status()).toBe(401)

    await page.goto('/applications')
    await expect(page).toHaveURL(/\/login$/)
  })
})
