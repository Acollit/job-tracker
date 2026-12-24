export interface HighlightSegment {
  text: string
  match: boolean
}

const REGEXP_SPECIAL = /[.*+?^${}()|[\]\\]/g

function escapeRegExp(value: string): string {
  return value.replace(REGEXP_SPECIAL, '\\$&')
}

/**
 * Разбивает текст на обычные фрагменты и совпадения с токенами поиска (без учёта регистра).
 * Длинные токены проверяются раньше коротких, чтобы «react» не разбивался на «re» и «act».
 */
export function splitHighlight(text: string, terms: readonly string[]): HighlightSegment[] {
  if (text === '') return []
  const unique = [...new Set(terms.map((term) => term.trim()).filter((term) => term !== ''))].sort(
    (left, right) => right.length - left.length,
  )
  if (unique.length === 0) return [{ text, match: false }]

  const pattern = new RegExp(`(${unique.map(escapeRegExp).join('|')})`, 'giu')
  const parts = text.split(pattern)
  const segments: HighlightSegment[] = []
  for (let index = 0; index < parts.length; index += 1) {
    const part = parts[index]
    if (part === '') continue
    segments.push({ text: part, match: index % 2 === 1 })
  }

  return segments.length > 0 ? segments : [{ text, match: false }]
}
