import { describe, expect, it } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderApp } from '../test/renderApp'
import { backend, DEMO_PASSWORD, DEMO_USER, seedBackend, setLoggedIn } from '../test/handlers'

describe('Вход и защита маршрутов', () => {
  it('показывает ошибки валидации и не отправляет пустую форму', async () => {
    const user = userEvent.setup()
    renderApp(['/login'])

    await screen.findByRole('heading', { name: 'Вход в аккаунт' })
    await user.click(screen.getByRole('button', { name: 'Войти' }))

    expect(await screen.findByText('Введите email')).toBeInTheDocument()
    expect(screen.getByText('Введите пароль')).toBeInTheDocument()
    expect(backend.loggedIn).toBe(false)
  })

  it('показывает сообщение сервера при неверном пароле', async () => {
    const user = userEvent.setup()
    renderApp(['/login'])

    await user.type(await screen.findByLabelText(/Email/), DEMO_USER.email)
    await user.type(screen.getByLabelText(/Пароль/), 'wrong-password')
    await user.click(screen.getByRole('button', { name: 'Войти' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Неверный email или пароль')
    expect(backend.loggedIn).toBe(false)
  })

  it('выполняет вход с корректными данными и ведёт на запрошенную страницу', async () => {
    seedBackend([
      { company: 'Векторсофт', position: 'Frontend-разработчик', status: 'applied', source: 'hh.ru' },
    ])
    const user = userEvent.setup()
    const { router } = renderApp([{ pathname: '/login', state: { from: '/applications?status=applied' } }])

    await user.type(await screen.findByLabelText(/Email/), DEMO_USER.email)
    await user.type(screen.getByLabelText(/Пароль/), DEMO_PASSWORD)
    await user.click(screen.getByRole('button', { name: 'Войти' }))

    await screen.findByRole('heading', { name: 'Отклики' })
    expect(backend.loggedIn).toBe(true)
    expect(router.state.location.pathname).toBe('/applications')
    expect(router.state.location.search).toBe('?status=applied')
    expect((await screen.findAllByText('Векторсофт')).length).toBeGreaterThan(0)
  })

  it('пускает в демо-аккаунт и открывает дашборд с демо-баннером', async () => {
    const user = userEvent.setup()
    const { router } = renderApp(['/login'])

    await user.click(await screen.findByRole('button', { name: 'Войти в демо-аккаунт' }))

    expect(await screen.findByRole('heading', { name: 'Привет, Демо-пользователь!' })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/')
    expect(backend.loggedIn).toBe(true)
    expect(screen.getByText(/Данные синтетические и общие для всех/)).toBeInTheDocument()
    expect(screen.getByText('Пока нет ни одного отклика')).toBeInTheDocument()
  })

  it('перенаправляет неавторизованного пользователя с защищённой страницы на вход', async () => {
    const user = userEvent.setup()
    const { router } = renderApp(['/settings'])

    await screen.findByRole('heading', { name: 'Вход в аккаунт' })
    expect(router.state.location.pathname).toBe('/login')

    await user.click(screen.getByRole('button', { name: 'Войти в демо-аккаунт' }))
    expect(await screen.findByRole('heading', { name: 'Настройки' })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/settings')
  })

  it('не показывает страницу входа уже авторизованному пользователю', async () => {
    setLoggedIn(true)
    const { router } = renderApp(['/login'])

    expect(await screen.findByRole('heading', { name: 'Привет, Демо-пользователь!' })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/')
  })

  it('показывает экран ошибки сети на защищённом маршруте и повторяет проверку сессии', async () => {
    const user = userEvent.setup()
    const { server } = await import('../test/server')
    const { http, HttpResponse } = await import('msw')
    server.use(
      http.get('*/api/index.php', () => HttpResponse.json({ error: { code: 'SERVER_ERROR', message: 'Сервер недоступен' } }, { status: 503 })),
    )
    renderApp(['/applications'])

    expect(await screen.findByText('Не удалось проверить сессию')).toBeInTheDocument()
    expect(screen.getByText('Сервер недоступен')).toBeInTheDocument()

    server.resetHandlers()
    await user.click(screen.getByRole('button', { name: 'Попробовать снова' }))
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Вход в аккаунт' })).toBeInTheDocument())
  })
})
