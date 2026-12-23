import type { ApiErrorBody } from '../types'

export interface NormalizedApiError {
  status: number
  code: string
  message: string
  fields: Record<string, string>
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isApiErrorBody(value: unknown): value is ApiErrorBody {
  if (!isRecord(value)) return false
  const error = value.error
  return isRecord(error) && typeof error.code === 'string' && typeof error.message === 'string'
}

const FALLBACK_MESSAGE = 'Что-то пошло не так. Попробуйте ещё раз.'

/**
 * Приводит ошибку RTK Query / fetch / исключение к единому виду для форм и тостов.
 */
export function normalizeApiError(error: unknown): NormalizedApiError {
  if (!isRecord(error)) {
    return { status: 0, code: 'UNKNOWN', message: FALLBACK_MESSAGE, fields: {} }
  }

  if ('status' in error) {
    const status = error.status

    if (typeof status === 'number') {
      const data = 'data' in error ? error.data : undefined
      if (isApiErrorBody(data)) {
        return {
          status,
          code: data.error.code,
          message: data.error.message,
          fields: data.error.fields ?? {},
        }
      }
      if (status === 401) {
        return { status, code: 'UNAUTHORIZED', message: 'Требуется вход в аккаунт', fields: {} }
      }
      if (status === 403) {
        return { status, code: 'FORBIDDEN', message: 'Недостаточно прав для этого действия', fields: {} }
      }
      if (status === 404) {
        return { status, code: 'NOT_FOUND', message: 'Данные не найдены', fields: {} }
      }
      if (status === 429) {
        return { status, code: 'RATE_LIMITED', message: 'Слишком много попыток. Попробуйте позже.', fields: {} }
      }
      if (status >= 500) {
        return { status, code: 'SERVER_ERROR', message: 'Ошибка на сервере. Попробуйте ещё раз.', fields: {} }
      }
      return { status, code: 'HTTP_ERROR', message: FALLBACK_MESSAGE, fields: {} }
    }

    if (status === 'FETCH_ERROR') {
      return {
        status: 0,
        code: 'NETWORK_ERROR',
        message: 'Не удалось связаться с сервером. Проверьте подключение и попробуйте ещё раз.',
        fields: {},
      }
    }
    if (status === 'PARSING_ERROR') {
      return { status: 0, code: 'PARSING_ERROR', message: 'Сервер вернул неожиданный ответ', fields: {} }
    }
    return { status: 0, code: 'UNKNOWN', message: FALLBACK_MESSAGE, fields: {} }
  }

  if (typeof error.message === 'string' && error.message !== '') {
    return { status: 0, code: 'UNKNOWN', message: error.message, fields: {} }
  }

  return { status: 0, code: 'UNKNOWN', message: FALLBACK_MESSAGE, fields: {} }
}

export function isUnauthorizedError(error: unknown): boolean {
  return normalizeApiError(error).status === 401
}
