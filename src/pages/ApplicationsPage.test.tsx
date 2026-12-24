import { describe, expect, it } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { renderApp } from '../test/renderApp'
import { daysFromToday, seedBackend, setLoggedIn } from '../test/handlers'
import { server } from '../test/server'

function seedFour() {
  return seedBackend([
    {
      company: 'Альфа',
      position: 'Frontend-разработчик (React)',
      status: 'applied',
      source: 'hh.ru',
      nextActionAt: daysFromToday(2),
      nextActionNote: 'Напомнить о себе',
    },
    { company: 'Бета', position: 'Frontend-разработчик (TypeScript)', status: 'interview', source: 'Хабр Карьера' },
    { company: 'Гамма', position: 'QA-инженер', status: 'rejected', source: 'hh.ru' },
    { company: 'Дельта', position: 'Верстальщик', status: 'found', source: 'Telegram' },
  ])
}

describe('Страница «Отклики»', () => {
  it('показывает таблицу, мобильные карточки и пагинацию', async () => {
    setLoggedIn()
    seedFour()
    const { router } = renderApp(['/applications'])

    expect(await screen.findByRole('heading', { name: 'Отклики', level: 1 })).toBeInTheDocument()
    expect((await screen.findAllByText('Альфа')).length).toBeGreaterThan(0)
    expect(screen.getByRole('table')).toBeInTheDocument()
    // 4 строки + строка заголовков
    expect(screen.getAllByRole('row')).toHaveLength(5)
    expect(screen.getByText(/Найдено:/).textContent).toMatch(/Найдено:\s*4\s+отклика/)
    expect(screen.getByRole('navigation', { name: 'Пагинация списка откликов' }).textContent).toMatch(/1–4\s*из\s*4/)
    expect(router.state.location.search).toBe('')
  })

  it('фильтрует по статусу через адрес и сбрасывает фильтры', async () => {
    setLoggedIn()
    seedFour()
    const user = userEvent.setup()
    const { router } = renderApp(['/applications'])

    await screen.findAllByText('Альфа')
    await user.click(screen.getByRole('button', { name: 'Интервью' }))

    expect(router.state.location.search).toBe('?status=interview')
    expect(screen.getByRole('button', { name: 'Интервью' })).toHaveAttribute('aria-pressed', 'true')
    await waitFor(() => expect(screen.queryByText('Альфа')).not.toBeInTheDocument())
    expect(screen.getAllByText('Бета').length).toBeGreaterThan(0)
    expect(screen.queryByText('Гамма')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Сбросить фильтры и сортировку' }))

    expect(router.state.location.search).toBe('')
    expect((await screen.findAllByText('Альфа')).length).toBeGreaterThan(0)
    expect(screen.getByRole('button', { name: 'Все статусы' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('фильтрует по источнику и сохраняет фильтр в адресе', async () => {
    setLoggedIn()
    seedFour()
    const user = userEvent.setup()
    const { router } = renderApp(['/applications'])

    await screen.findAllByText('Альфа')
    await user.selectOptions(screen.getByLabelText('Источник'), 'hh.ru')

    expect(router.state.location.search).toBe('?source=hh.ru')
    await waitFor(() => expect(screen.queryByText('Бета')).not.toBeInTheDocument())
    expect(screen.getAllByText('Альфа').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Гамма').length).toBeGreaterThan(0)
  })

  it('ищет с задержкой ввода и очищает поиск кнопкой', async () => {
    setLoggedIn()
    seedFour()
    const user = userEvent.setup()
    const { router } = renderApp(['/applications'])

    await screen.findAllByText('Альфа')
    const search = screen.getByLabelText('Поиск по откликам')
    await user.type(search, 'гамма')

    await waitFor(
      () => expect(new URLSearchParams(router.state.location.search).get('q')).toBe('гамма'),
      { timeout: 2500 },
    )
    await waitFor(() => expect(screen.queryByText('Альфа')).not.toBeInTheDocument())
    expect(screen.getAllByText('Гамма').length).toBeGreaterThan(0)

    await user.click(screen.getByRole('button', { name: 'Очистить поиск' }))

    expect(search).toHaveValue('')
    expect(router.state.location.search).toBe('')
    expect((await screen.findAllByText('Альфа')).length).toBeGreaterThan(0)
  })

  it('ищет по заметкам через FTS-контракт: релевантность, сниппет и подсветка', async () => {
    setLoggedIn()
    seedBackend([
      {
        company: 'Альфа Код',
        position: 'Frontend-разработчик',
        status: 'applied',
        notes: 'Созвон в четверг, обсудить условия',
      },
      {
        company: 'Бета Софт',
        position: 'Frontend-разработчик',
        status: 'found',
        notes: 'Напомнить про React и TypeScript перед созвоном',
      },
      {
        company: 'React Labs',
        position: 'Frontend-разработчик',
        status: 'found',
        stack: ['React', 'TypeScript'],
      },
    ])
    const user = userEvent.setup()
    const { router } = renderApp(['/applications'])

    await screen.findAllByText('Альфа Код')
    expect(screen.queryByRole('button', { name: 'По релевантности' })).not.toBeInTheDocument()

    await user.type(screen.getByLabelText('Поиск по откликам'), 'react')
    await waitFor(
      () => expect(new URLSearchParams(router.state.location.search).get('q')).toBe('react'),
      { timeout: 2500 },
    )
    await waitFor(() => expect(screen.queryByText('Альфа Код')).not.toBeInTheDocument())

    const url = new URLSearchParams(router.state.location.search)
    expect(url.get('q')).toBe('react')
    expect(url.get('sort')).toBeNull()
    expect(screen.getByRole('button', { name: 'По релевантности' })).toHaveAttribute('aria-pressed', 'true')

    // Совпадение в компании выше совпадения в заметках; сниппет и <mark> видны в таблице и мобильных карточках.
    const table = screen.getByRole('table')
    const rows = screen.getAllByRole('row').slice(1)
    expect(rows[0]).toHaveTextContent('React Labs')
    expect(rows[1]).toHaveTextContent('Бета Софт')
    expect(screen.getAllByText(/Напомнить про/).length).toBeGreaterThan(0)
    expect(table.querySelectorAll('mark').length).toBeGreaterThan(0)
    expect(screen.getAllByText('React', { selector: 'mark' }).length).toBeGreaterThan(0)
    expect(screen.getByText(/Поиск идёт по словам и их началу/)).toBeInTheDocument()

    // Явная сортировка по компании сохраняется в URL и снимает релевантность.
    await user.click(screen.getByRole('button', { name: /Компания и должность/ }))
    expect(new URLSearchParams(router.state.location.search).get('sort')).toBe('company')
    expect(screen.getByRole('button', { name: 'По релевантности' })).toHaveAttribute('aria-pressed', 'false')

    await user.click(screen.getByRole('button', { name: 'По релевантности' }))
    expect(new URLSearchParams(router.state.location.search).get('q')).toBe('react')
    expect(new URLSearchParams(router.state.location.search).get('sort')).toBeNull()
    expect(new URLSearchParams(router.state.location.search).get('order')).toBeNull()

    await user.click(screen.getByRole('button', { name: 'Очистить поиск' }))
    expect(router.state.location.search).toBe('')
    expect(screen.queryByRole('button', { name: 'По релевантности' })).not.toBeInTheDocument()
    expect((await screen.findAllByText('Альфа Код')).length).toBeGreaterThan(0)
  })

  it('сортирует по клику на заголовок колонки и переключает направление', async () => {
    setLoggedIn()
    seedFour()
    const user = userEvent.setup()
    const { router } = renderApp(['/applications'])

    await screen.findAllByText('Альфа')
    const header = screen.getByRole('columnheader', { name: /Компания и должность/ })
    expect(header).not.toHaveAttribute('aria-sort')

    await user.click(screen.getByRole('button', { name: /Компания и должность/ }))

    expect(router.state.location.search).toBe('?sort=company')
    expect(screen.getByRole('columnheader', { name: /Компания и должность/ })).toHaveAttribute('aria-sort', 'ascending')

    await user.click(screen.getByRole('button', { name: /Компания и должность/ }))

    expect(router.state.location.search).toBe('?sort=company&order=desc')
    expect(screen.getByRole('columnheader', { name: /Компания и должность/ })).toHaveAttribute('aria-sort', 'descending')
  })

  it('читает фильтры и сортировку из адреса при открытии ссылки', async () => {
    setLoggedIn()
    seedFour()
    renderApp(['/applications?status=rejected&sort=company'])

    expect((await screen.findAllByText('Гамма')).length).toBeGreaterThan(0)
    expect(screen.queryByText('Альфа')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Отказ' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('columnheader', { name: /Компания и должность/ })).toHaveAttribute('aria-sort', 'ascending')
  })

  it('показывает канбан из восьми колонок и подсвечивает выбранный статус, не скрывая остальные', async () => {
    setLoggedIn()
    seedFour()
    const user = userEvent.setup()
    const { router } = renderApp(['/applications'])

    await screen.findAllByText('Альфа')
    await user.click(screen.getByRole('button', { name: 'Канбан' }))

    expect(router.state.location.search).toBe('?view=kanban')
    await waitFor(() => expect(screen.getAllByRole('article')).toHaveLength(4))
    for (const label of [
      'Найдено',
      'Отклик отправлен',
      'Тестовое задание',
      'Скрининг',
      'Интервью',
      'Оффер',
      'Отказ',
      'Отозван',
    ]) {
      expect(screen.getByRole('heading', { name: label, level: 2 })).toBeInTheDocument()
    }
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
    expect(screen.getByText(/В канбане:/).textContent).toMatch(/В канбане:\s*4\s+отклика/)

    await user.click(screen.getByRole('button', { name: 'Интервью' }))

    expect(router.state.location.search).toBe('?status=interview&view=kanban')
    // В канбане фильтр статуса только подсвечивает колонку — карточки остаются на месте.
    expect(screen.getAllByRole('article')).toHaveLength(4)
    const interviewColumn = screen.getByRole('heading', { name: 'Интервью', level: 2 }).closest('section')
    expect(interviewColumn?.className).toContain('ring-indigo-200')
    const foundColumn = screen.getByRole('heading', { name: 'Найдено', level: 2 }).closest('section')
    expect(foundColumn?.className).not.toContain('ring-indigo-200')
  })

  it('показывает пустое состояние, если откликов ещё нет', async () => {
    setLoggedIn()
    renderApp(['/applications'])

    expect(await screen.findByText('Пока нет ни одного отклика')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Добавить первый отклик' })).toHaveAttribute('href', '/applications/new')
  })

  it('различает «ничего не найдено» и позволяет сбросить условия', async () => {
    setLoggedIn()
    seedFour()
    const user = userEvent.setup()
    const { router } = renderApp(['/applications?q=несуществующее'])

    expect(await screen.findByText('Ничего не найдено')).toBeInTheDocument()
    expect(screen.queryByText('Альфа')).not.toBeInTheDocument()

    const resetButtons = screen.getAllByRole('button', { name: 'Сбросить фильтры и сортировку' })
    await user.click(resetButtons[0])

    expect(router.state.location.search).toBe('')
    expect((await screen.findAllByText('Альфа')).length).toBeGreaterThan(0)
    expect(screen.getByLabelText('Поиск по откликам')).toHaveValue('')
  })

  it('показывает ошибку загрузки и повторяет запрос', async () => {
    setLoggedIn()
    seedFour()
    const user = userEvent.setup()
    server.use(
      http.get('*/api/index.php', ({ request }) => {
        const route = new URL(request.url).searchParams.get('r')
        if (route === 'applications') {
          return HttpResponse.json(
            { error: { code: 'SERVER_ERROR', message: 'База временно недоступна' } },
            { status: 500 },
          )
        }
        return HttpResponse.json({ user: { id: 1, email: 'demo@otkliki.local', name: 'Демо-пользователь', isDemo: true } })
      }),
    )
    renderApp(['/applications'])

    expect(await screen.findByText('Не удалось загрузить отклики')).toBeInTheDocument()
    expect(screen.getByText('База временно недоступна')).toBeInTheDocument()

    server.resetHandlers()
    await user.click(screen.getByRole('button', { name: 'Попробовать снова' }))
    expect((await screen.findAllByText('Альфа')).length).toBeGreaterThan(0)
  })

  it('листает страницы и подтягивает номер страницы из адреса, если он вне диапазона', async () => {
    setLoggedIn()
    seedBackend(
      Array.from({ length: 12 }, (_, index) => ({
        company: `Компания ${String(index + 1).padStart(2, '0')}`,
        position: 'Frontend-разработчик',
        status: 'applied' as const,
        source: 'hh.ru',
      })),
    )
    const user = userEvent.setup()
    const { router } = renderApp(['/applications'])

    expect((await screen.findAllByText('Компания 01')).length).toBeGreaterThan(0)
    expect(screen.queryByText('Компания 12')).not.toBeInTheDocument()
    expect(screen.getByRole('navigation', { name: 'Пагинация списка откликов' }).textContent).toMatch(/1–10\s*из\s*12/)
    expect(screen.getByRole('button', { name: 'Назад' })).toBeDisabled()

    await user.click(screen.getByRole('button', { name: 'Вперёд' }))

    await waitFor(() => expect(router.state.location.search).toBe('?page=2'))
    expect((await screen.findAllByText('Компания 12')).length).toBeGreaterThan(0)
    expect(screen.queryByText('Компания 01')).not.toBeInTheDocument()
    expect(screen.getByRole('navigation', { name: 'Пагинация списка откликов' }).textContent).toMatch(/11–12\s*из\s*12/)
    expect(screen.getByRole('button', { name: 'Вперёд' })).toBeDisabled()
    expect(router.state.location.search).toBe('?page=2')
  })

  it('исправляет в адресе номер страницы, которую сервер ограничил последней', async () => {
    setLoggedIn()
    seedBackend(
      Array.from({ length: 12 }, (_, index) => ({
        company: `Компания ${String(index + 1).padStart(2, '0')}`,
        position: 'Frontend-разработчик',
        status: 'applied' as const,
      })),
    )
    const { router } = renderApp(['/applications?page=99'])

    expect((await screen.findAllByText('Компания 12')).length).toBeGreaterThan(0)
    await waitFor(() => expect(router.state.location.search).toBe('?page=2'))
    expect(screen.queryByText('Компания 01')).not.toBeInTheDocument()
  })
})
