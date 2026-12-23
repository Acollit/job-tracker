import { describe, expect, it, vi } from 'vitest'
import { screen, within } from '@testing-library/react'
import { renderApp } from '../test/renderApp'
import { daysFromToday, seedBackend, setLoggedIn } from '../test/handlers'

// Recharts требует реальных размеров контейнера, которых нет в jsdom,
// поэтому график подменяем лёгкой заглушкой и проверяем переданные данные.
vi.mock('../components/dashboard/WeeklyChart', () => ({
  WeeklyChart: ({ weekly }: { weekly: Array<{ weekStart: string; count: number }> }) => (
    <div data-testid="weekly-chart">Недель: {weekly.length}</div>
  ),
}))

describe('Дашборд', () => {
  it('показывает показатели, воронку, напоминания, источники и последние изменения', async () => {
    setLoggedIn()
    seedBackend([
      {
        company: 'Альфа',
        position: 'Frontend-разработчик',
        status: 'applied',
        source: 'hh.ru',
        nextActionAt: daysFromToday(-1),
        nextActionNote: 'Позвонить рекрутеру',
      },
      { company: 'Бета', position: 'React-разработчик', status: 'interview', source: 'Хабр Карьера' },
      { company: 'Гамма', position: 'Верстальщик', status: 'offer', source: 'hh.ru' },
    ])

    renderApp(['/'])

    expect(await screen.findByRole('heading', { name: 'Привет, Демо-пользователь!', level: 1 })).toBeInTheDocument()

    // Ключевые показатели: 3 отклика, 2 активных (applied + interview), 2 ответа, 1 оффер.
    const totals = screen.getByRole('region', { name: 'Ключевые показатели' })
    expect(within(totals).getByText('Всего откликов')).toBeInTheDocument()
    expect(within(totals).getByText('Активных сейчас: 2')).toBeInTheDocument()
    expect(within(totals).getByText('Ответили')).toBeInTheDocument()
    expect(within(totals).getByText('66,7% от отправленных откликов')).toBeInTheDocument()
    expect(within(totals).getByText('33,3% от отправленных откликов')).toBeInTheDocument()
    expect(within(totals).getByText('Офферы')).toBeInTheDocument()

    const conversion = screen.getByRole('region', { name: 'Конверсия и сроки' })
    expect(within(conversion).getByText('5,2 дня')).toBeInTheDocument()
    expect(within(conversion).getByText('По 2 ответам работодателей')).toBeInTheDocument()

    // Воронка: 6 этапов, проценты перехода считаются от предыдущего этапа.
    const funnel = screen.getByRole('heading', { name: 'Воронка откликов' }).closest('section') as HTMLElement
    expect(within(funnel).getAllByRole('listitem')).toHaveLength(6)
    expect(within(funnel).getByText('Найдено')).toBeInTheDocument()
    expect(within(funnel).getByText('Оффер')).toBeInTheDocument()

    // График активности получает 8 недель.
    expect(screen.getByTestId('weekly-chart')).toHaveTextContent('Недель: 8')

    // Напоминание со вчерашним сроком попадает в «Требуют внимания».
    const attention = screen.getByRole('heading', { name: 'Требуют внимания' }).closest('section') as HTMLElement
    expect(within(attention).getByText('Просрочено на 1 день')).toBeInTheDocument()
    expect(within(attention).getByText('Позвонить рекрутеру')).toBeInTheDocument()
    expect(within(attention).getByRole('link')).toHaveAttribute('href', expect.stringMatching(/^\/applications\/\d+$/))

    // Источники и последние изменения.
    const sources = screen.getByRole('heading', { name: 'Источники' }).closest('section') as HTMLElement
    expect(within(sources).getByText('hh.ru')).toBeInTheDocument()
    expect(within(sources).getByText('Хабр Карьера')).toBeInTheDocument()

    const recent = screen.getByRole('heading', { name: 'Последние изменения' }).closest('section') as HTMLElement
    expect(within(recent).getAllByRole('listitem')).toHaveLength(3)
    expect(within(recent).getAllByText(/Альфа|Бета|Гамма/).length).toBeGreaterThanOrEqual(3)
  })

  it('показывает пустое состояние с призывом добавить первый отклик', async () => {
    setLoggedIn()
    renderApp(['/'])

    expect(await screen.findByRole('heading', { name: 'Привет, Демо-пользователь!', level: 1 })).toBeInTheDocument()
    expect(screen.getByText('Пока нет ни одного отклика')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Добавить первый отклик' })).toHaveAttribute('href', '/applications/new')
  })
})
