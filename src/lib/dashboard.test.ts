import { describe, expect, it } from 'vitest'
import type { Dashboard, FunnelStage } from '../types'
import { conversionToStage, funnelToBars, hasDashboardData, sourceResponseShare, weeklyToBars } from './dashboard'

const funnel: FunnelStage[] = [
  { stage: 'found', label: 'Найдено', count: 18 },
  { stage: 'applied', label: 'Отклик отправлен', count: 17 },
  { stage: 'test', label: 'Тестовое задание', count: 10 },
  { stage: 'screening', label: 'Скрининг', count: 8 },
  { stage: 'interview', label: 'Интервью', count: 5 },
  { stage: 'offer', label: 'Оффер', count: 1 },
]

describe('funnelToBars', () => {
  it('считает ширину полосы относительно самого широкого этапа', () => {
    expect(funnelToBars(funnel).map((bar) => bar.width)).toEqual([100, 94, 56, 44, 28, 6])
  })

  it('сохраняет исходные поля этапа', () => {
    expect(funnelToBars(funnel)[1]).toEqual({
      stage: 'applied',
      label: 'Отклик отправлен',
      count: 17,
      width: 94,
    })
  })

  it('возвращает нулевую ширину, если все этапы пусты', () => {
    const empty = funnel.map((stage) => ({ ...stage, count: 0 }))
    expect(funnelToBars(empty).every((bar) => bar.width === 0)).toBe(true)
    expect(funnelToBars([])).toEqual([])
  })
})

describe('weeklyToBars', () => {
  it('добавляет к неделям короткие подписи дат', () => {
    const bars = weeklyToBars([{ weekStart: '2026-12-21', count: 3 }])
    expect(bars).toHaveLength(1)
    expect(bars[0].count).toBe(3)
    expect(bars[0].label).toMatch(/^21 дек/)
  })
})

describe('conversionToStage', () => {
  it('находит этап воронки и возвращает 0 для отсутствующего', () => {
    expect(conversionToStage(funnel, 'interview')).toBe(5)
    expect(conversionToStage(funnel, 'offer')).toBe(1)
    expect(conversionToStage([], 'offer')).toBe(0)
  })
})

describe('sourceResponseShare', () => {
  it('считает долю ответивших и защищён от деления на ноль', () => {
    expect(sourceResponseShare({ source: 'hh.ru', total: 7, responded: 5, offers: 1 })).toBe(71)
    expect(sourceResponseShare({ source: 'hh.ru', total: 3, responded: 1, offers: 0 })).toBe(33)
    expect(sourceResponseShare({ source: 'hh.ru', total: 0, responded: 0, offers: 0 })).toBe(0)
  })
})

describe('hasDashboardData', () => {
  it('смотрит на общее число откликов', () => {
    const dashboard = { totals: { total: 0 } } as Dashboard
    expect(hasDashboardData(dashboard)).toBe(false)
    expect(hasDashboardData({ totals: { total: 1 } } as Dashboard)).toBe(true)
  })
})
