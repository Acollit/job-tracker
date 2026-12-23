import type { FieldValues, Path, UseFormSetError } from 'react-hook-form'
import { normalizeApiError } from './errors'

/**
 * Раскладывает ошибки полей от сервера (error.fields) по форме RHF.
 * Возвращает true, если хотя бы одна ошибка попала в известное поле формы.
 */
export function applyServerFieldErrors<T extends FieldValues>(
  error: unknown,
  setError: UseFormSetError<T>,
  allowedFields: readonly Path<T>[],
): boolean {
  const { fields } = normalizeApiError(error)
  let applied = false
  for (const field of allowedFields) {
    const message = fields[field as string]
    if (typeof message === 'string' && message !== '') {
      setError(field, { type: 'server', message })
      applied = true
    }
  }
  return applied
}
