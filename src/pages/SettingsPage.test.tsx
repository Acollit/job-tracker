import { describe, expect, it } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderApp } from '../test/renderApp'
import { backend, seedBackend, seedExtra, setLoggedIn } from '../test/handlers'

async function openSettings() {
  setLoggedIn()
  const user = userEvent.setup()
  const view = renderApp(['/settings'])
  expect(await screen.findByRole('heading', { name: 'Настройки', level: 1 })).toBeInTheDocument()
  return { user, ...view }
}

function jsonFile(content: string, name = 'otkliki.json') {
  return new File([content], name, { type: 'application/json' })
}

describe('Страница «Настройки»', () => {
  it('показывает профиль и ссылки на экспорт JSON и CSV', async () => {
    await openSettings()

    const profile = screen.getByRole('region', { name: 'Профиль' })
    expect(within(profile).getByText('Демо-пользователь')).toBeInTheDocument()
    expect(within(profile).getByText('demo@otkliki.local')).toBeInTheDocument()
    expect(within(profile).getByText('Демо')).toBeInTheDocument()

    const jsonLink = screen.getByRole('link', { name: 'Скачать отклики в формате JSON' })
    expect(jsonLink).toHaveAttribute('href', '/api/index.php?r=export&format=json')
    expect(jsonLink).toHaveAttribute('download', 'otkliki.json')

    const csvLink = screen.getByRole('link', { name: 'Скачать отклики в формате CSV' })
    expect(csvLink).toHaveAttribute('href', '/api/index.php?r=export&format=csv')
    expect(csvLink).toHaveAttribute('download', 'otkliki.csv')
  })

  it('отклоняет файл без массива applications и не отправляет его на сервер', async () => {
    const { user } = await openSettings()
    const input = document.querySelector<HTMLInputElement>('#import-file')
    expect(input).not.toBeNull()

    await user.upload(input as HTMLInputElement, jsonFile(JSON.stringify({ version: 1 })))

    expect(await screen.findByText(/В файле нет массива applications/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Импортировать' })).not.toBeInTheDocument()
  })

  it('отклоняет файл с пустым списком откликов и нечитаемый JSON', async () => {
    const { user } = await openSettings()
    const input = document.querySelector<HTMLInputElement>('#import-file') as HTMLInputElement

    await user.upload(input, jsonFile(JSON.stringify({ applications: [] })))
    expect(await screen.findByText('В файле нет откликов для импорта.')).toBeInTheDocument()

    await user.upload(input, jsonFile('{ не json'))
    expect(
      await screen.findByText(/Не удалось прочитать JSON/),
    ).toBeInTheDocument()
  })

  it('импортирует выбранный JSON и показывает результат', async () => {
    const { user } = await openSettings()
    const input = document.querySelector<HTMLInputElement>('#import-file') as HTMLInputElement
    const payload = {
      version: 1,
      applications: [
        { company: 'Импортная Компания', position: 'Frontend-разработчик', status: 'applied', source: 'hh.ru' },
        { company: 'Вторая Компания', position: 'React-разработчик', status: 'found' },
      ],
    }

    await user.upload(input, jsonFile(JSON.stringify(payload)))

    expect(await screen.findByText(/Откликов в файле: 2/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Импортировать' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Импортировать' }))

    expect(
      await screen.findByText('Новые записи добавлены к существующим и уже доступны в списке и на дашборде.'),
    ).toBeInTheDocument()
    expect((await screen.findAllByText('Импортировано откликов: 2')).length).toBeGreaterThan(0)
    expect(backend.items.map((item) => item.company)).toEqual(['Импортная Компания', 'Вторая Компания'])
    expect(screen.queryByRole('button', { name: 'Импортировать' })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Открыть список откликов' })).toHaveAttribute('href', '/applications')
  })

  it('показывает ошибки сервера при импорте и оставляет выбранный файл для повтора', async () => {
    const { user } = await openSettings()
    const input = document.querySelector<HTMLInputElement>('#import-file') as HTMLInputElement

    await user.upload(
      input,
      jsonFile(JSON.stringify({ applications: [{ company: '', position: 'Frontend-разработчик' }] })),
    )
    await user.click(await screen.findByRole('button', { name: 'Импортировать' }))

    expect((await screen.findAllByText('Проверьте заполнение полей')).length).toBeGreaterThan(0)
    expect(screen.getByText('company: Укажите компанию')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Импортировать' })).toBeInTheDocument()
    expect(backend.items).toHaveLength(0)
  })

  it('сбрасывает демо-данные только после подтверждения', async () => {
    seedBackend([{ company: 'Альфа', position: 'Frontend-разработчик', status: 'applied', source: 'hh.ru' }])
    const { user } = await openSettings()
    seedExtra({ company: 'Добавленная вручную', position: 'React-разработчик', status: 'found' })
    expect(backend.items).toHaveLength(2)

    await user.click(screen.getByRole('button', { name: 'Сбросить демо-данные' }))
    const dialog = screen.getByRole('dialog', { name: 'Сбросить демо-данные?' })
    await user.click(within(dialog).getByRole('button', { name: 'Отмена' }))
    expect(backend.items).toHaveLength(2)

    await user.click(screen.getByRole('button', { name: 'Сбросить демо-данные' }))
    const confirmDialog = screen.getByRole('dialog', { name: 'Сбросить демо-данные?' })
    await user.click(within(confirmDialog).getByRole('button', { name: 'Сбросить' }))

    expect(await screen.findByText('Демо-данные сброшены к исходному набору')).toBeInTheDocument()
    await waitFor(() => expect(backend.items).toHaveLength(1))
    expect(backend.items[0].company).toBe('Альфа')
  })

  it('выходит из аккаунта после подтверждения и возвращает на страницу входа', async () => {
    const { user, router } = await openSettings()

    const profile = screen.getByRole('region', { name: 'Профиль' })
    await user.click(within(profile).getByRole('button', { name: 'Выйти из аккаунта' }))
    const dialog = screen.getByRole('dialog', { name: 'Выйти из аккаунта?' })
    await user.click(within(dialog).getByRole('button', { name: 'Выйти' }))

    expect(await screen.findByRole('heading', { name: 'Вход в аккаунт' })).toBeInTheDocument()
    expect(backend.loggedIn).toBe(false)
    expect(router.state.location.pathname).toBe('/login')
  })
})
