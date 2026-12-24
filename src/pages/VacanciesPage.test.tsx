import { describe, expect, it } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import type { HhVacancy } from '../types'
import { renderApp } from '../test/renderApp'
import { backend, setLoggedIn } from '../test/handlers'
import { server } from '../test/server'

async function openVacancies(entry = '/vacancies') {
  setLoggedIn()
  const user = userEvent.setup()
  const view = renderApp([entry])
  expect(await screen.findByRole('heading', { name: 'Поиск вакансий на hh.ru', level: 1 })).toBeInTheDocument()
  return { user, ...view }
}

function extraVacancy(number: number): HhVacancy {
  return {
    id: `extra-${number}`,
    name: `React-разработчик №${number}`,
    company: 'Тестовая студия',
    url: `https://hh.ru/vacancy/9${String(number).padStart(4, '0')}`,
    area: 'Москва',
    salaryFrom: 100000,
    salaryTo: 140000,
    currency: 'RUB',
    gross: true,
    experience: 'От 1 до 3 лет',
    employment: 'Полная занятость',
    workFormat: 'Удалённо',
    publishedAt: '2026-12-10T10:00:00+0300',
    snippetRequirement: 'React',
    snippetResponsibility: 'Разработка интерфейсов',
    trackedApplicationId: null,
  }
}

describe('Страница поиска вакансий hh.ru', () => {
  it('до запроса показывает стартовое состояние и не делает вид, что что-то нашлось', async () => {
    await openVacancies()

    expect(screen.getByRole('heading', { name: 'Начните с поискового запроса', level: 2 })).toBeInTheDocument()
    expect(screen.getByText(/Результаты придут напрямую из API hh\.ru/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Найти вакансии' })).toBeEnabled()
    expect(screen.queryByText(/^Найдено:/)).not.toBeInTheDocument()
    expect(screen.queryByRole('article')).not.toBeInTheDocument()
  })

  it('проверяет запрос, регион и зарплату до отправки в API', async () => {
    const { user, router } = await openVacancies()

    await user.click(screen.getByRole('button', { name: 'Найти вакансии' }))

    expect(await screen.findByText('Введите минимум 2 символа')).toBeInTheDocument()
    expect(screen.getByLabelText(/Запрос/)).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByLabelText(/Запрос/)).toHaveAccessibleDescription('Введите минимум 2 символа')

    await user.type(screen.getByLabelText(/Запрос/), 'a')
    await user.type(screen.getByLabelText('Регион'), 'Москва')
    await user.type(screen.getByLabelText('Зарплата от, ₽'), '0')
    await user.click(screen.getByRole('button', { name: 'Найти вакансии' }))

    expect(await screen.findByText('Укажите числовой id региона')).toBeInTheDocument()
    expect(screen.getByText('Укажите сумму от 1 до 10 000 000 ₽')).toBeInTheDocument()
    expect(screen.getByLabelText('Регион')).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByLabelText('Зарплата от, ₽')).toHaveAttribute('aria-invalid', 'true')
    expect(router.state.location.search).toBe('')
    expect(screen.queryByText(/^Найдено:/)).not.toBeInTheDocument()
    expect(screen.queryByRole('article')).not.toBeInTheDocument()
  })

  it('ищет вакансии с фильтрами, пишет их в адрес и показывает подробную карточку', async () => {
    const { user, router } = await openVacancies()

    await user.type(screen.getByLabelText(/Запрос/), 'React')
    await user.type(screen.getByLabelText('Регион'), '2')
    await user.type(screen.getByLabelText('Зарплата от, ₽'), '250000')
    await user.selectOptions(screen.getByLabelText('Опыт работы'), 'moreThan6')
    await user.click(screen.getByLabelText('Только вакансии с указанной зарплатой'))
    await user.click(screen.getByRole('button', { name: 'Найти вакансии' }))

    const card = await screen.findByRole('article', { name: /^Senior Frontend Engineer \(React\)/ })
    expect(router.state.location.search).toBe(
      '?text=React&area=2&salary=250000&experience=moreThan6&onlyWithSalary=1',
    )
    expect(await screen.findByText('Найдено: 1 вакансия')).toBeInTheDocument()
    expect(screen.getAllByRole('article')).toHaveLength(1)

    const scope = within(card)
    expect(scope.getByText('Северный Ветер')).toBeInTheDocument()
    expect(scope.getByText('250 000 – 320 000 ₽ до вычета налогов')).toBeInTheDocument()
    expect(scope.getByText('Санкт-Петербург')).toBeInTheDocument()
    expect(scope.getByText('Более 6 лет')).toBeInTheDocument()
    expect(scope.getByText('Полная занятость')).toBeInTheDocument()
    expect(scope.getByText('Гибрид')).toBeInTheDocument()
    expect(scope.getByText('React, TypeScript, архитектура SPA')).toBeInTheDocument()
    expect(scope.getByText('Развитие дизайн-системы')).toBeInTheDocument()
    expect(scope.getByText(/Опубликовано/)).toBeInTheDocument()

    const externalLink = scope.getByRole('link', {
      name: /Senior Frontend Engineer \(React\).*открыть на hh\.ru/,
    })
    expect(externalLink).toHaveAttribute('href', 'https://hh.ru/vacancy/130002')
    expect(externalLink).toHaveAttribute('target', '_blank')
    expect(externalLink).toHaveAttribute('rel', 'noopener noreferrer')
  })

  it('восстанавливает поиск из адреса, показывает пустую выдачу и сбрасывает фильтры', async () => {
    const { user, router } = await openVacancies('/vacancies?text=Python&area=1&onlyWithSalary=1')

    expect(
      await screen.findByRole('heading', { name: 'По запросу ничего не найдено', level: 2 }),
    ).toBeInTheDocument()
    expect(screen.getByText('Найдено: 0 вакансий')).toBeInTheDocument()
    expect(screen.getByText(/hh\.ru не нашёл подходящих вакансий/)).toBeInTheDocument()
    expect(screen.getByLabelText(/Запрос/)).toHaveValue('Python')
    expect(screen.getByLabelText('Регион')).toHaveValue('1')
    expect(screen.getByLabelText('Только вакансии с указанной зарплатой')).toBeChecked()

    await user.click(screen.getByRole('button', { name: 'Сбросить' }))

    await waitFor(() => expect(router.state.location.search).toBe(''))
    expect(
      await screen.findByRole('heading', { name: 'Начните с поискового запроса', level: 2 }),
    ).toBeInTheDocument()
    expect(screen.getByLabelText(/Запрос/)).toHaveValue('')
    expect(screen.getByLabelText('Регион')).toHaveValue('')
    expect(screen.getByLabelText('Опыт работы')).toHaveValue('')
    expect(screen.getByLabelText('Только вакансии с указанной зарплатой')).not.toBeChecked()
    expect(screen.queryByText(/^Найдено:/)).not.toBeInTheDocument()
  })

  it('листает страницы выдачи и возвращается назад', async () => {
    backend.hhExtraVacancies = Array.from({ length: 21 }, (_, index) => extraVacancy(index + 1))
    const { user, router } = await openVacancies('/vacancies?text=React')

    expect(await screen.findByText('Найдено: 24 вакансии')).toBeInTheDocument()
    expect(await screen.findAllByRole('article')).toHaveLength(20)
    const pagination = screen.getByRole('navigation', { name: 'Пагинация вакансий hh.ru' })
    expect(within(pagination).getByText('Страница 1 из 2')).toBeInTheDocument()
    expect(within(pagination).getByRole('button', { name: 'Назад' })).toBeDisabled()
    expect(within(pagination).getByRole('button', { name: 'Вперёд' })).toBeEnabled()

    await user.click(within(pagination).getByRole('button', { name: 'Вперёд' }))

    await waitFor(() => expect(router.state.location.search).toBe('?text=React&page=2'))
    expect(await screen.findByRole('article', { name: /^React-разработчик №18/ })).toBeInTheDocument()
    expect(await screen.findByText('Найдено: 24 вакансии')).toBeInTheDocument()
    expect(screen.getAllByRole('article')).toHaveLength(4)
    expect(screen.queryByRole('article', { name: /^Frontend-разработчик \(React\)/ })).not.toBeInTheDocument()
    const secondPagination = screen.getByRole('navigation', { name: 'Пагинация вакансий hh.ru' })
    expect(within(secondPagination).getByText('Страница 2 из 2')).toBeInTheDocument()
    expect(within(secondPagination).getByRole('button', { name: 'Вперёд' })).toBeDisabled()

    await user.click(within(secondPagination).getByRole('button', { name: 'Назад' }))

    await waitFor(() => expect(router.state.location.search).toBe('?text=React'))
    expect(await screen.findByRole('article', { name: /^Frontend-разработчик \(React\)/ })).toBeInTheDocument()
    expect(screen.getAllByRole('article')).toHaveLength(20)
    expect(
      within(screen.getByRole('navigation', { name: 'Пагинация вакансий hh.ru' })).getByText('Страница 1 из 2'),
    ).toBeInTheDocument()
  })

  it('предлагает вернуться к первой странице, если страница вне диапазона выдачи', async () => {
    const { user, router } = await openVacancies('/vacancies?text=React&page=5')

    expect(
      await screen.findByRole('heading', { name: 'На этой странице вакансий нет', level: 2 }),
    ).toBeInTheDocument()
    expect(screen.getByText('Найдено: 3 вакансии')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'К первой странице' }))

    await waitFor(() => expect(router.state.location.search).toBe('?text=React'))
    expect(await screen.findAllByRole('article')).toHaveLength(3)
  })

  it('добавляет вакансию в трекер, помечает её и после перезагрузки показывает ссылку на отклик', async () => {
    const { user, unmount } = await openVacancies('/vacancies?text=React')

    expect(await screen.findByText('Найдено: 3 вакансии')).toBeInTheDocument()
    await user.click(
      await screen.findByRole('button', { name: 'Добавить в трекер: Frontend-разработчик (React)' }),
    )

    expect(await screen.findByText('Вакансия добавлена в трекер')).toBeInTheDocument()
    const trackedLink = await screen.findByRole('link', {
      name: 'В трекере: Frontend-разработчик (React)',
    })
    expect(trackedLink).toHaveAttribute('href', '/applications/1')
    expect(
      screen.queryByRole('button', { name: 'Добавить в трекер: Frontend-разработчик (React)' }),
    ).not.toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: /^Добавить в трекер:/ })).toHaveLength(2)

    await waitFor(() => expect(backend.items).toHaveLength(1))
    expect(backend.items[0]).toMatchObject({
      company: 'Вектор Технологии',
      position: 'Frontend-разработчик (React)',
      status: 'found',
      source: 'hh.ru',
      vacancyUrl: 'https://hh.ru/vacancy/130001',
      salaryMin: 150000,
      salaryMax: 220000,
      currency: 'RUB',
      stack: [],
      location: 'Москва',
      notes:
        'Требования: React, TypeScript и опыт с REST API\n\nОбязанности: Разработка интерфейсов личного кабинета',
      appliedAt: null,
    })

    unmount()
    renderApp(['/vacancies?text=React'])

    const reopenedLink = await screen.findByRole('link', {
      name: 'В трекере: Frontend-разработчик (React)',
    })
    expect(reopenedLink).toHaveAttribute('href', '/applications/1')
    expect(await screen.findAllByRole('article')).toHaveLength(3)
    expect(screen.getAllByRole('button', { name: /^Добавить в трекер:/ })).toHaveLength(2)
  })

  it('сообщает об ошибке сохранения и не помечает вакансию добавленной', async () => {
    const { user } = await openVacancies('/vacancies?text=React')
    expect(await screen.findByText('Найдено: 3 вакансии')).toBeInTheDocument()

    server.use(
      http.post('*/api/index.php', () =>
        HttpResponse.json(
          { error: { code: 'SERVER_ERROR', message: 'Не удалось сохранить отклик. Попробуйте ещё раз.' } },
          { status: 500 },
        ),
      ),
    )

    const addButton = screen.getByRole('button', {
      name: 'Добавить в трекер: Fullstack-разработчик (TypeScript, React)',
    })
    await user.click(addButton)

    expect(await screen.findByText('Не удалось сохранить отклик. Попробуйте ещё раз.')).toBeInTheDocument()
    expect(addButton).toBeEnabled()
    expect(backend.items).toHaveLength(0)
    expect(screen.queryByRole('link', { name: /^В трекере:/ })).not.toBeInTheDocument()
  })

  it('объясняет, что интеграция не настроена, и после настройки позволяет проверить снова', async () => {
    backend.hhForcedError = {
      status: 503,
      code: 'HH_NOT_CONFIGURED',
      message: 'Интеграция с hh.ru не настроена: задайте ключи приложения в окружении API.',
    }
    const { user } = await openVacancies('/vacancies?text=React')

    expect(
      await screen.findByRole('heading', { name: 'Поиск hh.ru пока не подключён', level: 2 }),
    ).toBeInTheDocument()
    expect(screen.getByText('HH_CLIENT_ID', { selector: 'code' })).toBeInTheDocument()
    expect(screen.getByText('HH_CLIENT_SECRET', { selector: 'code' })).toBeInTheDocument()
    expect(screen.getByText('HH_ACCESS_TOKEN', { selector: 'code' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'dev.hh.ru' })).toHaveAttribute('href', 'https://dev.hh.ru/')
    expect(screen.getByRole('link', { name: 'Добавить отклик вручную' })).toHaveAttribute(
      'href',
      '/applications/new',
    )
    expect(screen.queryByRole('article')).not.toBeInTheDocument()

    backend.hhForcedError = null
    await user.click(screen.getByRole('button', { name: 'Проверить снова' }))

    expect(await screen.findByText('Найдено: 3 вакансии')).toBeInTheDocument()
    expect(await screen.findAllByRole('article')).toHaveLength(3)
    expect(
      screen.queryByRole('heading', { name: 'Поиск hh.ru пока не подключён' }),
    ).not.toBeInTheDocument()
  })

  it('показывает ошибки авторизации и недоступности hh.ru и даёт повторить запрос', async () => {
    backend.hhForcedError = {
      status: 502,
      code: 'HH_AUTH_FAILED',
      message: 'hh.ru отклонил авторизацию приложения. Проверьте HH_CLIENT_ID и HH_CLIENT_SECRET.',
    }
    const { user } = await openVacancies('/vacancies?text=React')

    expect(
      await screen.findByRole('heading', { name: 'hh.ru не принял ключи приложения', level: 2 }),
    ).toBeInTheDocument()
    expect(
      screen.getByText('hh.ru отклонил авторизацию приложения. Проверьте HH_CLIENT_ID и HH_CLIENT_SECRET.'),
    ).toBeInTheDocument()

    backend.hhForcedError = null
    await user.click(screen.getByRole('button', { name: 'Повторить запрос' }))
    expect(await screen.findByText('Найдено: 3 вакансии')).toBeInTheDocument()

    backend.hhForcedError = {
      status: 502,
      code: 'HH_UNAVAILABLE',
      message: 'Сервис hh.ru временно недоступен. Попробуйте позже.',
    }
    const input = screen.getByLabelText(/Запрос/)
    await user.clear(input)
    await user.type(input, 'Fullstack')
    await user.click(screen.getByRole('button', { name: 'Найти вакансии' }))

    expect(
      await screen.findByRole('heading', { name: 'hh.ru временно недоступен', level: 2 }),
    ).toBeInTheDocument()
    expect(screen.getByText('Сервис hh.ru временно недоступен. Попробуйте позже.')).toBeInTheDocument()

    backend.hhForcedError = null
    await user.click(screen.getByRole('button', { name: 'Попробовать снова' }))
    expect(await screen.findByText('Найдено: 1 вакансия')).toBeInTheDocument()
    expect(await screen.findByRole('article', { name: /^Fullstack-разработчик \(TypeScript, React\)/ })).toBeInTheDocument()
  })
})
