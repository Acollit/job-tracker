const CURRENCY_SYMBOLS: Record<string, string> = {
  RUB: '₽',
  USD: '$',
  EUR: '€',
  KZT: '₸',
  BYN: 'Br',
}

const numberFormatter = new Intl.NumberFormat('ru-RU')

export function formatNumber(value: number): string {
  return numberFormatter.format(value).replace(/\u00A0/g, ' ')
}

export function formatSalary(min: number | null, max: number | null, currency = 'RUB'): string {
  const symbol = CURRENCY_SYMBOLS[currency] ?? currency
  if (min === null && max === null) return '—'
  if (min !== null && max !== null) {
    if (min === max) return `${formatNumber(min)} ${symbol}`
    return `${formatNumber(min)} – ${formatNumber(max)} ${symbol}`
  }
  if (min !== null) return `от ${formatNumber(min)} ${symbol}`
  return `до ${formatNumber(max as number)} ${symbol}`
}

export function pluralize(count: number, forms: [string, string, string]): string {
  // Дробные числа в русском всегда требуют формы родительного падежа: «5,2 дня».
  if (!Number.isInteger(count)) return forms[1]
  const abs = Math.abs(count) % 100
  const last = abs % 10
  if (abs > 10 && abs < 20) return forms[2]
  if (last > 1 && last < 5) return forms[1]
  if (last === 1) return forms[0]
  return forms[2]
}

export function formatCount(count: number, forms: [string, string, string]): string {
  return `${formatNumber(count)} ${pluralize(count, forms)}`
}

function parseDateOnly(value: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (!match) return null
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
  return Number.isNaN(date.getTime()) ? null : date
}

function parseDateTime(value: string): Date | null {
  const dateOnly = parseDateOnly(value)
  if (dateOnly) return dateOnly
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? null : date
}

const dateFormatter = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short', year: 'numeric' })
const shortDateFormatter = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short' })
const dateTimeFormatter = new Intl.DateTimeFormat('ru-RU', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
})

export function formatDate(value: string | null | undefined): string {
  if (!value) return '—'
  const date = parseDateTime(value)
  if (!date) return value
  return dateFormatter.format(date).replace(/\s?г\.$/, '')
}

export function formatShortDate(value: string): string {
  const date = parseDateTime(value)
  if (!date) return value
  return shortDateFormatter.format(date).replace(/\.$/, '')
}

export function formatDateTime(value: string | null | undefined): string {
  if (!value) return '—'
  const date = parseDateTime(value)
  if (!date) return value
  return dateTimeFormatter.format(date)
}

export function formatWeekLabel(weekStart: string): string {
  return formatShortDate(weekStart)
}

export function daysUntilLabel(daysUntil: number): string {
  if (daysUntil < 0) {
    const days = Math.abs(daysUntil)
    return `Просрочено на ${days} ${pluralize(days, ['день', 'дня', 'дней'])}`
  }
  if (daysUntil === 0) return 'Сегодня'
  if (daysUntil === 1) return 'Завтра'
  return `Через ${daysUntil} ${pluralize(daysUntil, ['день', 'дня', 'дней'])}`
}

export function formatPercent(value: number): string {
  return `${new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 1 }).format(value)}%`
}

export function formatDays(value: number | null): string {
  if (value === null) return '—'
  return `${new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 1 }).format(value)} ${pluralize(value, ['день', 'дня', 'дней'])}`
}

export function localTodayIso(now = new Date()): string {
  const year = now.getFullYear()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function initials(name: string, email: string): string {
  const source = name.trim() || email
  const parts = source.split(/[\s@._-]+/).filter(Boolean)
  return parts
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('')
}
