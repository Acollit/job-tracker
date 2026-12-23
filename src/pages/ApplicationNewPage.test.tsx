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
})
