/**
 * Ссылка на вакансию: проверка http(s)-адреса и определение площадки для подсказки источника.
 * Сервер поддерживает автозаполнение только для hh.ru и Хабр Карьеры; для остальных сайтов
 * ссылка всё равно сохраняется в форму, а поля заполняются вручную.
 */
export function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value)
    return (url.protocol === 'http:' || url.protocol === 'https:') && url.hostname.includes('.')
  } catch {
    return false
  }
}

export function inferVacancySource(raw: string): string {
  try {
    const host = new URL(raw).hostname.toLowerCase()
    if (host === 'hh.ru' || host.endsWith('.hh.ru')) return 'hh.ru'
    if (host === 'career.habr.com') return 'Хабр Карьера'
  } catch {
    // Некорректная ссылка — источник не определить.
  }
  return ''
}
