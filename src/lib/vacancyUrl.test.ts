import { describe, expect, it } from 'vitest'
import { inferVacancySource, isHttpUrl } from './vacancyUrl'

describe('Ссылка на вакансию', () => {
  it('определяет поддерживаемые площадки по домену', () => {
    expect(inferVacancySource('https://hh.ru/vacancy/140591018')).toBe('hh.ru')
    expect(inferVacancySource('https://m.hh.ru/vacancy/140591018?query=frontend')).toBe('hh.ru')
    expect(inferVacancySource('https://spb.hh.ru/vacancy/140591018')).toBe('hh.ru')
    expect(inferVacancySource('https://career.habr.com/vacancies/1000170563')).toBe('Хабр Карьера')
  })

  it('не путает похожие домены и не падает на мусоре', () => {
    expect(inferVacancySource('https://hh.ru.evil.example/vacancy/1')).toBe('')
    expect(inferVacancySource('https://career.habr.com.evil.example/vacancies/1')).toBe('')
    expect(inferVacancySource('https://habr.com/ru/vacancies/1')).toBe('')
    expect(inferVacancySource('https://example.com/vacancy/1')).toBe('')
    expect(inferVacancySource('hh.ru/vacancy/1')).toBe('')
    expect(inferVacancySource('')).toBe('')
  })

  it('проверяет http(s)-адрес с доменом', () => {
    expect(isHttpUrl('https://hh.ru/vacancy/1')).toBe(true)
    expect(isHttpUrl('http://career.habr.com/vacancies/1')).toBe(true)
    expect(isHttpUrl('hh.ru/vacancy/1')).toBe(false)
    expect(isHttpUrl('ftp://hh.ru/vacancy/1')).toBe(false)
    expect(isHttpUrl('https://localhost/vacancy/1')).toBe(false)
    expect(isHttpUrl('javascript:alert(1)')).toBe(false)
    expect(isHttpUrl('')).toBe(false)
  })
})
