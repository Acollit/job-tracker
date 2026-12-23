import { describe, expect, it } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { renderApp } from '../test/renderApp'
import { backend, setLoggedIn } from '../test/handlers'
import { server } from '../test/server'

async function openNewPage() {
  setLoggedIn()
  const user = userEvent.setup()
  const view = renderApp(['/applications/new'])
  expect(await screen.findByRole('heading', { name: 'Новый отклик', level: 1 })).toBeInTheDocument()
  return { user, ...view }
}

describe('Создание отклика', () => {
  it('требует компанию и должность и не отправляет форму с ошибками', async () => {
    const { user } = await openNewPage()

    await user.click(screen.getByRole('button', { name: 'Создать отклик' }))

    expect(await screen.findByText('Укажите компанию')).toBeInTheDocument()
    expect(screen.getByText('Укажите должность')).toBeInTheDocument()
    expect(screen.getByLabelText(/Компания/)).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByLabelText(/Компания/)).toHaveAccessibleDescription('Укажите компанию')
    expect(backend.items).toHaveLength(0)
  })

  it('проверяет диапазон зарплаты, ссылку и стек до отправки', async () => {
    const { user } = await openNewPage()

    await user.type(screen.getByLabelText(/Компания/), 'Векторсофт')
    await user.type(screen.getByLabelText(/Должность/), 'Frontend-разработчик')
    await user.type(screen.getByLabelText('Зарплата от'), '250000')
    await user.type(screen.getByLabelText('Зарплата до'), '200000')
    await user.type(screen.getByLabelText('Ссылка на вакансию'), 'hh.ru/vacancy/1')
    await user.type(
      screen.getByLabelText('Стек'),
      Array.from({ length: 31 }, (_, index) => `tech${index}`).join(', '),
    )
    await user.click(screen.getByRole('button', { name: 'Создать отклик' }))

    expect(await screen.findByText('Минимум не может быть больше максимума')).toBeInTheDocument()
    expect(screen.getByText('Укажите корректную ссылку (http:// или https://)')).toBeInTheDocument()
    expect(screen.getByText('Не более 30 технологий')).toBeInTheDocument()
    expect(backend.items).toHaveLength(0)
  })

  it('создаёт отклик, открывает его карточку и подставляет дату отклика', async () => {
    const { user, router } = await openNewPage()

    await user.type(screen.getByLabelText(/Компания/), '  Новая Компания ')
    await user.type(screen.getByLabelText(/Должность/), 'Frontend-разработчик (React)')
    await user.selectOptions(screen.getByLabelText('Статус'), 'applied')
    await user.type(screen.getByLabelText('Источник'), 'hh.ru')
    await user.type(screen.getByLabelText('Стек'), 'React, TypeScript, react')
    await user.type(screen.getByLabelText('Зарплата от'), '150000')
    await user.type(screen.getByLabelText('Зарплата до'), '220000')
    await user.type(screen.getByLabelText('Что сделать'), 'Уточнить статус отклика')
    await user.type(screen.getByLabelText('Заметки'), 'Отправила резюме через форму на сайте')

    expect(screen.getByText(/Если оставить пустым, проставится сегодняшняя дата/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Создать отклик' }))

    await waitFor(() => expect(router.state.location.pathname).toMatch(/^\/applications\/\d+$/))
    expect(await screen.findByRole('heading', { name: 'Новая Компания', level: 1 })).toBeInTheDocument()
    expect(await screen.findByText('Отклик создан')).toBeInTheDocument()

    expect(backend.items).toHaveLength(1)
    const created = backend.items[0]
    expect(created).toMatchObject({
      company: 'Новая Компания',
      position: 'Frontend-разработчик (React)',
      status: 'applied',
      source: 'hh.ru',
      stack: ['React', 'TypeScript'],
      salaryMin: 150000,
      salaryMax: 220000,
      nextActionNote: 'Уточнить статус отклика',
    })
    expect(created.appliedAt).toBe(new Date().toISOString().slice(0, 10))
    expect(router.state.location.pathname).toBe(`/applications/${created.id}`)
  })

  it('показывает ошибку сервера у поля и сохраняет введённые значения', async () => {
    server.use(
      http.post('*/api/index.php', () =>
        HttpResponse.json(
          {
            error: {
              code: 'VALIDATION_ERROR',
              message: 'Проверьте заполнение полей',
              fields: { company: 'Компания уже есть в архиве' },
            },
          },
          { status: 422 },
        ),
      ),
    )
    const { user, router } = await openNewPage()

    await user.type(screen.getByLabelText(/Компания/), 'Альфа')
    await user.type(screen.getByLabelText(/Должность/), 'Frontend-разработчик')
    await user.click(screen.getByRole('button', { name: 'Создать отклик' }))

    expect(await screen.findByText('Компания уже есть в архиве')).toBeInTheDocument()
    expect(screen.getAllByRole('alert').some((node) => node.textContent?.includes('Проверьте заполнение полей'))).toBe(
      true,
    )
    expect(screen.getByLabelText(/Компания/)).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByLabelText(/Компания/)).toHaveValue('Альфа')
    expect(router.state.location.pathname).toBe('/applications/new')
    expect(backend.items).toHaveLength(0)
  })

  it('заполняет форму по ссылке hh.ru и создаёт отклик после проверки', async () => {
    const { user, router } = await openNewPage()

    await user.type(
      screen.getByLabelText('Ссылка на вакансию для автозаполнения'),
      'https://hh.ru/vacancy/140591018?query=frontend',
    )
    await user.click(screen.getByRole('button', { name: 'Заполнить по ссылке' }))

    expect(await screen.findByText(/Поля заполнены по ссылке/)).toBeInTheDocument()
    expect(screen.getByLabelText(/Компания/)).toHaveValue('ООО «Фейковая компания»')
    expect(screen.getByLabelText(/Должность/)).toHaveValue('Frontend-разработчик (React)')
    expect(screen.getByLabelText('Зарплата от')).toHaveValue('200000')
    expect(screen.getByLabelText('Зарплата до')).toHaveValue('280000')
    expect(screen.getByLabelText('Валюта')).toHaveValue('RUB')
    expect(screen.getByLabelText('Источник')).toHaveValue('hh.ru')
    expect(screen.getByLabelText('Ссылка на вакансию')).toHaveValue(
      'https://hh.ru/vacancy/140591018?query=frontend',
    )
    expect(screen.getByLabelText('Стек')).toHaveValue('React, TypeScript, Redux Toolkit')
    expect(screen.getByLabelText('Локация и формат')).toHaveValue('Москва, можно удалённо')
    expect(backend.items).toHaveLength(0)

    await user.click(screen.getByRole('button', { name: 'Создать отклик' }))
    await waitFor(() => expect(router.state.location.pathname).toMatch(/^\/applications\/\d+$/))
    expect(await screen.findByRole('heading', { name: 'ООО «Фейковая компания»', level: 1 })).toBeInTheDocument()
    expect(backend.items).toHaveLength(1)
    expect(backend.items[0]).toMatchObject({
      company: 'ООО «Фейковая компания»',
      position: 'Frontend-разработчик (React)',
      source: 'hh.ru',
      vacancyUrl: 'https://hh.ru/vacancy/140591018?query=frontend',
      salaryMin: 200000,
      salaryMax: 280000,
      currency: 'RUB',
      stack: ['React', 'TypeScript', 'Redux Toolkit'],
      location: 'Москва, можно удалённо',
    })
  })

  it('для неподдерживаемого сайта сохраняет ссылку и даёт заполнить поля вручную', async () => {
    const { user, router } = await openNewPage()

    await user.type(screen.getByLabelText('Ссылка на вакансию для автозаполнения'), 'https://example.com/vacancy/42{Enter}')

    expect(await screen.findByText(/только для вакансий hh\.ru и Хабр Карьеры/)).toBeInTheDocument()
    expect(screen.getByLabelText('Ссылка на вакансию')).toHaveValue('https://example.com/vacancy/42')
    expect(screen.getByLabelText('Источник')).toHaveValue('')
    expect(screen.getByLabelText(/Компания/)).toHaveValue('')

    await user.type(screen.getByLabelText(/Компания/), 'Другая компания')
    await user.type(screen.getByLabelText(/Должность/), 'Frontend-разработчик')
    await user.click(screen.getByRole('button', { name: 'Создать отклик' }))

    await waitFor(() => expect(router.state.location.pathname).toMatch(/^\/applications\/\d+$/))
    expect(await screen.findByRole('heading', { name: 'Другая компания', level: 1 })).toBeInTheDocument()
    expect(backend.items[0]).toMatchObject({
      company: 'Другая компания',
      position: 'Frontend-разработчик',
      vacancyUrl: 'https://example.com/vacancy/42',
    })
  })

  it('проверяет ссылку до запроса и сохраняет её, если страница вакансии недоступна', async () => {
    const { user } = await openNewPage()
    const quickInput = screen.getByLabelText('Ссылка на вакансию для автозаполнения')

    await user.click(screen.getByRole('button', { name: 'Заполнить по ссылке' }))
    expect(await screen.findByText('Вставьте ссылку на вакансию')).toBeInTheDocument()
    expect(quickInput).toHaveAttribute('aria-invalid', 'true')

    await user.type(quickInput, 'hh.ru/vacancy/1')
    await user.click(screen.getByRole('button', { name: 'Заполнить по ссылке' }))
    expect(await screen.findByText('Укажите корректную ссылку (http:// или https://)')).toBeInTheDocument()
    expect(screen.getByLabelText('Ссылка на вакансию')).toHaveValue('')

    await user.clear(quickInput)
    await user.type(quickInput, 'https://hh.ru/vacancy/500')
    await user.click(screen.getByRole('button', { name: 'Заполнить по ссылке' }))

    expect(await screen.findByText(/Не удалось открыть страницу вакансии/)).toBeInTheDocument()
    expect(screen.getByLabelText('Ссылка на вакансию')).toHaveValue('https://hh.ru/vacancy/500')
    expect(screen.getByLabelText('Источник')).toHaveValue('hh.ru')
    expect(screen.getByLabelText(/Компания/)).toHaveValue('')
  })
})
