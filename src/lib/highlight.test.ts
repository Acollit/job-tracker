import { describe, expect, it } from 'vitest'
import { splitHighlight } from './highlight'

describe('splitHighlight', () => {
  it('возвращает исходный текст без токенов', () => {
    expect(splitHighlight('Альфа Код', [])).toEqual([{ text: 'Альфа Код', match: false }])
    expect(splitHighlight('', ['react'])).toEqual([])
  })

  it('подсвечивает русские слова без учёта регистра', () => {
    const segments = splitHighlight('Альфа Код — альфа-версия', ['альфа'])
    expect(segments.filter((segment) => segment.match).map((segment) => segment.text)).toEqual(['Альфа', 'альфа'])
    expect(segments.map((segment) => segment.text).join('')).toBe('Альфа Код — альфа-версия')
  })

  it('подсвечивает несколько токенов и их начало', () => {
    const segments = splitHighlight('React-разработчик, TypeScript и реактивность', ['react', 'typescript', 'реакт'])
    expect(segments.filter((segment) => segment.match).map((segment) => segment.text)).toEqual([
      'React',
      'TypeScript',
      'реакт',
    ])
  })

  it('предпочитает длинный токен короткому и экранирует спецсимволы', () => {
    const longest = splitHighlight('react reactive', ['re', 'react'])
    expect(longest.filter((segment) => segment.match).map((segment) => segment.text)).toEqual(['react', 'react'])
    const special = splitHighlight('Цена 100$ (пример)', ['100$', '('])
    expect(special.filter((segment) => segment.match).map((segment) => segment.text)).toEqual(['100$', '('])
  })
})
