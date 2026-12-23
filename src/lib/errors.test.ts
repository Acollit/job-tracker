import { describe, expect, it } from 'vitest'
import { isUnauthorizedError, normalizeApiError } from './errors'

describe('normalizeApiError', () => {
  it('разбирает структурированную ошибку API с полями', () => {
    const error = {
      status: 422,
      data: {
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Проверьте заполнение полей',
          fields: { company: 'Укажите компанию', salaryMax: 'Минимум не может быть больше максимума' },
        },
      },
    }
    expect(normalizeApiError(error)).toEqual({
      status: 422,
      code: 'VALIDATION_ERROR',
      message: 'Проверьте заполнение полей',
      fields: { company: 'Укажите компанию', salaryMax: 'Минимум не может быть больше максимума' },
    })
  })

  it('использует код и сообщение сервера, даже если fields не переданы', () => {
    expect(normalizeApiError({ status: 409, data: { error: { code: 'EMAIL_TAKEN', message: 'Email занят' } } })).toEqual({
      status: 409,
      code: 'EMAIL_TAKEN',
      message: 'Email занят',
      fields: {},
    })
  })

  it('подставляет понятные сообщения для статусов без тела ошибки', () => {
    expect(normalizeApiError({ status: 401 })).toMatchObject({ code: 'UNAUTHORIZED', message: 'Требуется вход в аккаунт' })
    expect(normalizeApiError({ status: 403 })).toMatchObject({ code: 'FORBIDDEN' })
    expect(normalizeApiError({ status: 404 })).toMatchObject({ code: 'NOT_FOUND' })
    expect(normalizeApiError({ status: 429 })).toMatchObject({ code: 'RATE_LIMITED' })
    expect(normalizeApiError({ status: 503 })).toMatchObject({ code: 'SERVER_ERROR' })
    expect(normalizeApiError({ status: 418 })).toMatchObject({ code: 'HTTP_ERROR' })
  })

  it('распознаёт сетевые ошибки RTK Query', () => {
    expect(normalizeApiError({ status: 'FETCH_ERROR', error: 'TypeError' })).toMatchObject({
      status: 0,
      code: 'NETWORK_ERROR',
    })
    expect(normalizeApiError({ status: 'FETCH_ERROR' }).message).toContain('Не удалось связаться с сервером')
    expect(normalizeApiError({ status: 'PARSING_ERROR' })).toMatchObject({ code: 'PARSING_ERROR' })
    expect(normalizeApiError({ status: 'CUSTOM_ERROR' })).toMatchObject({ code: 'UNKNOWN' })
  })

  it('обрабатывает обычные исключения и неизвестные значения', () => {
    expect(normalizeApiError(new Error('Упало'))).toEqual({
      status: 0,
      code: 'UNKNOWN',
      message: 'Упало',
      fields: {},
    })
    expect(normalizeApiError(null).message).toBe('Что-то пошло не так. Попробуйте ещё раз.')
    expect(normalizeApiError('строка').code).toBe('UNKNOWN')
  })
})

describe('isUnauthorizedError', () => {
  it('истинно только для ответа 401', () => {
    expect(isUnauthorizedError({ status: 401 })).toBe(true)
    expect(isUnauthorizedError({ status: 401, data: { error: { code: 'UNAUTHORIZED', message: 'Нет' } } })).toBe(true)
    expect(isUnauthorizedError({ status: 403 })).toBe(false)
    expect(isUnauthorizedError({ status: 'FETCH_ERROR' })).toBe(false)
    expect(isUnauthorizedError(null)).toBe(false)
  })
})
