import { expect, type Page } from '@playwright/test'

export interface ApiApplication {
  id: number
  company: string
  position: string
  status: string
  source: string
}

export interface ApiList {
  items: ApiApplication[]
  total: number
  page: number
  perPage: number
  pages: number
}

/** Входит в демо-аккаунт через кнопку на странице входа и ждёт дашборд. */
export async function loginDemo(page: Page) {
  await page.goto('/login')
  await page.getByRole('button', { name: 'Войти в демо-аккаунт' }).click()
  await expect(page.getByRole('heading', { name: 'Привет, Демо-пользователь!', level: 1 })).toBeVisible()
}

/** Список откликов через API с cookie текущей сессии браузера. */
export async function listFromApi(page: Page, query = 'perPage=100'): Promise<ApiList> {
  const response = await page.request.get(`/api/index.php?r=applications&${query}`)
  expect(response.status()).toBe(200)
  return (await response.json()) as ApiList
}
