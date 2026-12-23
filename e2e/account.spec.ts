import { expect, request, test } from '@playwright/test'

test.describe('Свой аккаунт', () => {
  test('регистрирует пользователя, сохраняет отклик и находит его после повторного входа', async ({ page }) => {
    const email = `e2e-${Date.now()}@example.com`
    const password = 'e2e-password-1'

    await page.goto('/register')
    await page.getByLabel('Имя').fill('Тестовый Пользователь')
    await page.getByLabel('Email').fill(email)
    await page.getByLabel('Пароль', { exact: true }).fill(password)
    await page.getByLabel('Повторите пароль').fill(password)
    await page.getByRole('button', { name: 'Зарегистрироваться' }).click()

    await expect(page).toHaveURL(/\/$/)
    await expect(page.getByRole('heading', { name: 'Привет, Тестовый!', level: 1 })).toBeVisible()
    // В личном аккаунте нет демо-баннера и данных демо-аккаунта.
    await expect(page.getByText(/Данные синтетические и общие для всех/)).toHaveCount(0)
    await expect(page.getByText('Пока нет ни одного отклика')).toBeVisible()

    // Создаём отклик в личном аккаунте.
    await page.goto('/applications/new')
    await page.getByLabel(/Компания/).fill('Личная Компания')
    await page.getByLabel(/Должность/).fill('Frontend-разработчик (React)')
    await page.getByLabel('Статус').selectOption('applied')
    await page.getByLabel('Источник').fill('hh.ru')
    await page.getByRole('button', { name: 'Создать отклик' }).click()

    await expect(page).toHaveURL(/\/applications\/\d+$/)
    await expect(page.getByRole('heading', { name: 'Личная Компания', level: 1 })).toBeVisible()
    await expect(page.getByText('Отклик создан')).toBeVisible()

    // Выходим и входим по паролю.
    await page.goto('/settings')
    await page.getByRole('region', { name: 'Профиль' }).getByRole('button', { name: 'Выйти из аккаунта' }).click()
    await page.getByRole('dialog', { name: 'Выйти из аккаунта?' }).getByRole('button', { name: 'Выйти', exact: true }).click()
    await expect(page).toHaveURL(/\/login$/)

    await page.getByLabel(/Email/).fill(email)
    await page.getByLabel(/Пароль/).fill(password)
    await page.getByRole('button', { name: 'Войти', exact: true }).click()

    // После входа приложение возвращает на страницу, с которой пользователь вышел.
    await expect(page).toHaveURL(/\/settings$/)
    await expect(page.getByRole('heading', { name: 'Настройки', level: 1 })).toBeVisible()
    await expect(page.getByRole('region', { name: 'Профиль' })).toContainText(email)

    await page.goto('/')
    await expect(page.getByRole('heading', { name: 'Привет, Тестовый!', level: 1 })).toBeVisible()
    await expect(page.getByText('Всего откликов')).toBeVisible()

    await page.goto('/applications?q=Личная')
    await expect(page.getByRole('table')).toContainText('Личная Компания')
    await expect(page.getByText(/Найдено:/)).toContainText(/1\s+отклик/)
  })

  test('не даёт зарегистрировать занятый email и показывает ошибку у поля', async ({ page, baseURL }) => {
    // Владельца адреса создаём отдельным API-контекстом, чтобы его cookie не попали в браузер.
    const email = `taken-${Date.now()}@example.com`
    const api = await request.newContext({ baseURL })
    try {
      const created = await api.post('/api/index.php?r=auth/register', {
        data: { name: 'Первый', email, password: 'first-password-1' },
      })
      expect(created.status()).toBe(201)
    } finally {
      await api.dispose()
    }

    await page.goto('/register')
    await page.getByLabel('Email').fill(email)
    await page.getByLabel('Пароль', { exact: true }).fill('second-password-1')
    await page.getByLabel('Повторите пароль').fill('second-password-1')
    await page.getByRole('button', { name: 'Зарегистрироваться' }).click()

    await expect(page.getByText('Этот email уже занят')).toBeVisible()
    await expect(page.getByLabel('Email')).toHaveAttribute('aria-invalid', 'true')
    await expect(page).toHaveURL(/\/register$/)
  })
})
