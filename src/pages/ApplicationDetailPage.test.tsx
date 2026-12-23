import { describe, expect, it } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { renderApp } from '../test/renderApp'
import { backend, seedBackend, setLoggedIn } from '../test/handlers'
import { server } from '../test/server'

async function openDetail(id: number) {
  const user = userEvent.setup()
  const view = renderApp([`/applications/${id}`])
  const heading = await screen.findByRole('heading', { name: 'Альфа', level: 1 })
  const header = heading.closest('header') as HTMLElement
  return { user, header, ...view }
}

describe('Карточка отклика', () => {
  it('показывает данные отклика, доступные переходы и историю', async () => {
    setLoggedIn()
    const [application] = seedBackend([
      { company: 'Альфа', position: 'Frontend-разработчик', status: 'applied', source: 'hh.ru' },
    ])

    renderApp([`/applications/${application.id}`])

    const heading = await screen.findByRole('heading', { name: 'Альфа', level: 1 })
    const header = heading.closest('header') as HTMLElement
    expect(within(header).getByText('Отклик отправлен')).toBeInTheDocument()
    expect(within(header).getByText('Frontend-разработчик')).toBeInTheDocument()

    const changer = screen.getByRole('region', { name: 'Сменить статус' })
    // Из статуса «Отклик отправлен» нельзя сразу поставить оффер.
    expect(within(changer).queryByRole('button', { name: 'Оффер' })).not.toBeInTheDocument()
    for (const label of ['Найдено', 'Тестовое задание', 'Скрининг', 'Интервью', 'Отказ', 'Отозван']) {
      expect(within(changer).getByRole('button', { name: label })).toBeInTheDocument()
    }

    const history = screen.getByRole('region', { name: 'История статусов' })
    expect(within(history).getAllByRole('listitem')).toHaveLength(1)
    expect(within(history).getByText('Отклик отправлен')).toBeInTheDocument()

    // Поля формы заполнены текущими значениями отклика.
    expect(screen.getByLabelText(/Компания/)).toHaveValue('Альфа')
    expect(screen.getByLabelText(/Должность/)).toHaveValue('Frontend-разработчик')
    expect(screen.getByLabelText('Источник')).toHaveValue('hh.ru')
  })

  it('меняет статус с комментарием и добавляет событие в историю', async () => {
    setLoggedIn()
    const [application] = seedBackend([
      { company: 'Альфа', position: 'Frontend-разработчик', status: 'applied', source: 'hh.ru' },
    ])
    const { user, header } = await openDetail(application.id)

    const changer = screen.getByRole('region', { name: 'Сменить статус' })
    const note = screen.getByLabelText(/Комментарий к событию/)
    await user.type(note, 'Назначили техинтервью')
    await user.click(within(changer).getByRole('button', { name: 'Интервью' }))

    expect(await screen.findByText('Статус изменён на «Интервью»')).toBeInTheDocument()
    await waitFor(() => expect(within(header).getByText('Интервью')).toBeInTheDocument())
    expect(note).toHaveValue('')

    const history = screen.getByRole('region', { name: 'История статусов' })
    expect(await within(history).findByText('Назначили техинтервью')).toBeInTheDocument()
    expect(within(history).getAllByRole('listitem')).toHaveLength(2)

    expect(backend.items[0].status).toBe('interview')
    expect(backend.items[0].history).toHaveLength(2)
    expect(backend.items[0].history[1]).toMatchObject({
      fromStatus: 'applied',
      toStatus: 'interview',
      note: 'Назначили техинтервью',
    })

    // После смены статуса оффер уже доступен.
    expect(within(screen.getByRole('region', { name: 'Сменить статус' })).getByRole('button', { name: 'Оффер' })).toBeInTheDocument()
  })

  it('откатывает оптимистичное изменение статуса, если сервер вернул ошибку', async () => {
    setLoggedIn()
    const [application] = seedBackend([
      { company: 'Альфа', position: 'Frontend-разработчик', status: 'applied', source: 'hh.ru' },
    ])
    server.use(
      http.post('*/api/index.php', () =>
        HttpResponse.json(
          { error: { code: 'SERVER_ERROR', message: 'Сервис статусов недоступен' } },
          { status: 500 },
        ),
      ),
    )
    const { user, header } = await openDetail(application.id)

    const changer = screen.getByRole('region', { name: 'Сменить статус' })
    await user.click(within(changer).getByRole('button', { name: 'Интервью' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Сервис статусов недоступен')
    await waitFor(() => {
      expect(within(header).getByText('Отклик отправлен')).toBeInTheDocument()
      expect(within(header).queryByText('Интервью')).not.toBeInTheDocument()
    })
    const history = screen.getByRole('region', { name: 'История статусов' })
    expect(within(history).getAllByRole('listitem')).toHaveLength(1)
    expect(backend.items[0].status).toBe('applied')
  })

  it('удаляет отклик только после подтверждения и возвращает к списку', async () => {
    setLoggedIn()
    const [application] = seedBackend([
      { company: 'Альфа', position: 'Frontend-разработчик', status: 'applied', source: 'hh.ru' },
    ])
    const { user, header, router } = await openDetail(application.id)

    await user.click(within(header).getByRole('button', { name: 'Удалить' }))
    const dialog = screen.getByRole('dialog', { name: 'Удалить отклик?' })
    expect(dialog).toHaveAttribute('open')
    // Отмена ничего не удаляет.
    await user.click(within(dialog).getByRole('button', { name: 'Оставить' }))
    expect(backend.items).toHaveLength(1)

    await user.click(within(header).getByRole('button', { name: 'Удалить' }))
    const confirmDialog = screen.getByRole('dialog', { name: 'Удалить отклик?' })
    await user.click(within(confirmDialog).getByRole('button', { name: 'Удалить' }))

    expect(await screen.findByText('Отклик удалён')).toBeInTheDocument()
    await waitFor(() => expect(backend.items).toHaveLength(0))
    expect(router.state.location.pathname).toBe('/applications')
    expect(await screen.findByRole('heading', { name: 'Отклики', level: 1 })).toBeInTheDocument()
    expect(await screen.findByText('Пока нет ни одного отклика')).toBeInTheDocument()
  })

  it('сохраняет изменения формы и показывает обновлённые данные', async () => {
    setLoggedIn()
    const [application] = seedBackend([
      { company: 'Альфа', position: 'Frontend-разработчик', status: 'applied', source: 'hh.ru' },
    ])
    const { user } = await openDetail(application.id)

    const company = screen.getByLabelText(/Компания/)
    await user.clear(company)
    await user.type(company, 'Альфа Плюс')
    await user.type(screen.getByLabelText('Стек'), 'React, TypeScript')
    await user.click(screen.getByRole('button', { name: 'Сохранить изменения' }))

    expect(await screen.findByText('Изменения сохранены')).toBeInTheDocument()
    expect(await screen.findByRole('heading', { name: 'Альфа Плюс', level: 1 })).toBeInTheDocument()
    expect(backend.items[0].company).toBe('Альфа Плюс')
    expect(backend.items[0].stack).toEqual(['React', 'TypeScript'])
  })

  it('показывает ошибки полей, которые вернул сервер при сохранении', async () => {
    setLoggedIn()
    const [application] = seedBackend([
      { company: 'Альфа', position: 'Frontend-разработчик', status: 'applied', source: 'hh.ru' },
    ])
    server.use(
      http.patch('*/api/index.php', () =>
        HttpResponse.json(
          {
            error: {
              code: 'VALIDATION_ERROR',
              message: 'Проверьте заполнение полей',
              fields: { company: 'Компания заблокирована в вашем аккаунте' },
            },
          },
          { status: 422 },
        ),
      ),
    )
    const { user } = await openDetail(application.id)

    await user.clear(screen.getByLabelText(/Компания/))
    await user.type(screen.getByLabelText(/Компания/), 'Другая')
    await user.click(screen.getByRole('button', { name: 'Сохранить изменения' }))

    expect(await screen.findByText('Компания заблокирована в вашем аккаунте')).toBeInTheDocument()
    expect(screen.getAllByRole('alert').some((node) => node.textContent?.includes('Проверьте заполнение полей'))).toBe(
      true,
    )
    expect(screen.getByLabelText(/Компания/)).toHaveAttribute('aria-invalid', 'true')
    // Форма не сброшена, введённое значение осталось.
    expect(screen.getByLabelText(/Компания/)).toHaveValue('Другая')
    expect(backend.items[0].company).toBe('Альфа')
  })

  it('показывает заглушку для несуществующего и некорректного идентификатора', async () => {
    setLoggedIn()
    const view = renderApp(['/applications/999'])
    expect(await screen.findByRole('heading', { name: 'Отклик не найден' })).toBeInTheDocument()
    view.unmount()

    renderApp(['/applications/not-a-number'])
    expect(await screen.findByRole('heading', { name: 'Отклик не найден' })).toBeInTheDocument()
  })
})
