import { cx } from '../../lib/cx'
import { HighlightedText } from '../ui/HighlightedText'

interface NotesSnippetProps {
  text: string
  terms: readonly string[]
  className?: string
}

/** Фрагмент заметок вокруг совпадения из FTS5: показывает, почему отклик попал в поиск. */
export function NotesSnippet({ text, terms, className }: NotesSnippetProps) {
  return (
    <p className={cx('text-xs leading-relaxed text-slate-600', className)} title={text}>
      <span className="font-medium text-slate-500">Заметки: </span>
      <HighlightedText text={text} terms={terms} />
    </p>
  )
}
