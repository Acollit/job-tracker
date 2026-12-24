import { splitHighlight } from '../../lib/highlight'

interface HighlightedTextProps {
  text: string
  terms: readonly string[]
}

/**
 * Подсвечивает совпадения с поисковым запросом. Текст остаётся текстовыми узлами,
 * поэтому копирование и скринридеры не меняются, а <mark> даёт семантику выделения.
 */
export function HighlightedText({ text, terms }: HighlightedTextProps) {
  return (
    <>
      {splitHighlight(text, terms).map((segment, index) =>
        segment.match ? (
          <mark key={index} className="rounded-xs bg-amber-200/80 px-0.5 text-inherit">
            {segment.text}
          </mark>
        ) : (
          segment.text
        ),
      )}
    </>
  )
}
