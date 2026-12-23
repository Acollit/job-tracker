import { describe, expect, it } from 'vitest'
import {
  daysUntilLabel,
  formatCount,
  formatDate,
  formatDateTime,
  formatDays,
  formatNumber,
  formatPercent,
  formatSalary,
  formatShortDate,
  initials,
  localTodayIso,
  pluralize,
} from './format'

describe('formatSalary', () => {
  it('показывает диапазон, одну границу или прочерк', () => {
    expect(formatSalary(150000, 220000, 'RUB')).toBe('150 000 – 220 000 ₽')
    expect(formatSalary(100000, 100000, 'RUB')).toBe('100 000 ₽')
    expect(formatSalary(80000, null, 'RUB')).toBe('от 80 000 ₽')
    expect(formatSalary(null, 120000, 'RUB')).toBe('до 120 000 ₽')
    expect(formatSalary(null, null, 'RUB')).toBe('—')
  })

  it('подставляет символ валюты и не падает на неизвестном коде', () => {
    expect(formatSalary(1500, 2500, 'USD')).toBe('1 500 – 2 500 $')
    expect(formatSalary(1000, 2000, 'EUR')).toBe('1 000 – 2 000 €')
    expect(formatSalary(1000, 2000, 'KZT')).toBe('1 000 – 2 000 ₸')
    expect(formatSalary(1000, 2000, 'XYZ')).toBe('1 000 – 2 000 XYZ')
    expect(formatSalary(1000, 2000)).toBe('1 000 – 2 000 ₽')
  })
})

describe('pluralize и formatCount', () => {
  const forms: [string, string, string] = ['отклик', 'отклика', 'откликов']

  it('склоняет по русским правилам, включая 11–14', () => {
    const cases: Array<[number, string]> = [
      [0, 'откликов'],
      [1, 'отклик'],
      [2, 'отклика'],
      [4, 'отклика'],
      [5, 'откликов'],
      [11, 'откликов'],
      [12, 'откликов'],
      [14, 'откликов'],
      [21, 'отклик'],
      [22, 'отклика'],
      [25, 'откликов'],
      [101, 'отклик'],
      [111, 'откликов'],
      [112, 'откликов'],
      [122, 'отклика'],
    ]
    for (const [count, expected] of cases) {
      expect(pluralize(count, forms), String(count)).toBe(expected)
    }
  })

  it('formatCount разделяет разряды пробелом', () => {
    expect(formatCount(1000, ['день', 'дня', 'дней'])).toBe('1 000 дней')
    expect(formatNumber(1234567)).toBe('1 234 567')
  })
})

describe('даты', () => {
  it('formatDate форматирует дату без года «г.» и устойчив к пустым значениям', () => {
    expect(formatDate('2026-12-23')).toBe('23 дек. 2026')
    expect(formatDate('')).toBe('—')
    expect(formatDate(null)).toBe('—')
    expect(formatDate('не дата')).toBe('не дата')
  })

  it('formatShortDate и formatDateTime не содержат лишних точек и понимают ISO', () => {
    expect(formatShortDate('2026-12-23')).toBe('23 дек')
    expect(formatDateTime('2026-12-23T10:05:00Z')).toMatch(/23 дек\. 2026/)
    expect(formatDateTime(null)).toBe('—')
  })

  it('localTodayIso собирает локальную дату из компонентов', () => {
    expect(localTodayIso(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05')
    expect(localTodayIso(new Date(2026, 11, 31, 0, 1))).toBe('2026-12-31')
  })
})

describe('daysUntilLabel', () => {
  it('различает просрочку, сегодня, завтра и будущее', () => {
    expect(daysUntilLabel(-1)).toBe('Просрочено на 1 день')
    expect(daysUntilLabel(-2)).toBe('Просрочено на 2 дня')
    expect(daysUntilLabel(-5)).toBe('Просрочено на 5 дней')
    expect(daysUntilLabel(-11)).toBe('Просрочено на 11 дней')
    expect(daysUntilLabel(0)).toBe('Сегодня')
    expect(daysUntilLabel(1)).toBe('Завтра')
    expect(daysUntilLabel(2)).toBe('Через 2 дня')
    expect(daysUntilLabel(5)).toBe('Через 5 дней')
  })
})

describe('проценты, дни и инициалы', () => {
  it('formatPercent и formatDays используют запятую и не больше одной цифры после неё', () => {
    expect(formatPercent(70.6)).toBe('70,6%')
    expect(formatPercent(100)).toBe('100%')
    expect(formatDays(5.2)).toBe('5,2 дня')
    expect(formatDays(1)).toBe('1 день')
    expect(formatDays(null)).toBe('—')
  })

  it('initials берёт до двух первых букв из имени или email', () => {
    expect(initials('Демо-пользователь', 'demo@otkliki.local')).toBe('ДП')
    expect(initials('Иван Петров', 'ivan@example.com')).toBe('ИП')
    expect(initials('  ', 'anna_hr@example.com')).toBe('AH')
    expect(initials('', '')).toBe('')
  })
})
