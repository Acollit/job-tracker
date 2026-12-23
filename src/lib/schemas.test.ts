import { describe, expect, it } from 'vitest'
import {
  APPLICATION_FORM_FIELDS,
  applicationFormSchema,
  applicationToFormValues,
  emptyApplicationFormValues,
  formValuesToPayload,
  loginSchema,
  registerSchema,
  splitStack,
} from './schemas'

const validValues = {
  company: '  Векторсофт ',
  position: 'Frontend-разработчик (React)',
  status: 'applied' as const,
  source: 'hh.ru',
  vacancyUrl: 'https://hh.ru/vacancy/123',
  salaryMin: '150000',
  salaryMax: '220000',
  currency: 'RUB' as const,
  stack: 'React, TypeScript, react',
  location: 'Удалённо',
  contacts: 'Анна, @anna_hr',
  notes: 'Созвон в четверг',
  appliedAt: '2026-12-01',
  nextActionAt: '2026-12-10',
  nextActionNote: 'Уточнить статус',
}

function fieldErrors(values: unknown): Record<string, string | undefined> {
  const result = applicationFormSchema.safeParse(values)
  if (result.success) return {}
  const errors: Record<string, string | undefined> = {}
  for (const issue of result.error.issues) {
    const key = issue.path[0]
    if (typeof key === 'string' && errors[key] === undefined) errors[key] = issue.message
  }
  return errors
}

describe('splitStack', () => {
  it('делит строку по запятой, обрезает пробелы и пропускает пустые части', () => {
    expect(splitStack('React, TypeScript ,  , Redux Toolkit')).toEqual(['React', 'TypeScript', 'Redux Toolkit'])
  })

  it('убирает дубликаты без учёта регистра, сохраняя первое написание', () => {
    expect(splitStack('React, react, REACT, Vue')).toEqual(['React', 'Vue'])
  })

  it('возвращает пустой массив для пустой строки', () => {
    expect(splitStack('   ,  , ')).toEqual([])
  })
})

describe('applicationFormSchema', () => {
  it('принимает полностью заполненную форму', () => {
    const result = applicationFormSchema.safeParse(validValues)
    expect(result.success).toBe(true)
  })

  it('требует компанию и должность и обрезает пробелы по краям', () => {
    const errors = fieldErrors({
      ...emptyApplicationFormValues,
      company: '   ',
      position: '',
    })
    expect(errors.company).toBe('Укажите компанию')
    expect(errors.position).toBe('Укажите должность')
  })

  it('проверяет формат ссылки на вакансию', () => {
    expect(fieldErrors({ ...validValues, vacancyUrl: 'hh.ru/vacancy/1' }).vacancyUrl).toBeDefined()
    expect(fieldErrors({ ...validValues, vacancyUrl: 'javascript:alert(1)' }).vacancyUrl).toBeDefined()
    expect(fieldErrors({ ...validValues, vacancyUrl: '' }).vacancyUrl).toBeUndefined()
    expect(fieldErrors({ ...validValues, vacancyUrl: 'http://example.com/vacancy' }).vacancyUrl).toBeUndefined()
  })

  it('проверяет зарплату: только целые числа и минимум не больше максимума', () => {
    expect(fieldErrors({ ...validValues, salaryMin: '150 000' }).salaryMin).toBe('Введите целое число')
    expect(fieldErrors({ ...validValues, salaryMin: '999999999' }).salaryMin).toBe('Допустимо от 0 до 100 000 000')
    expect(fieldErrors({ ...validValues, salaryMin: '250000', salaryMax: '200000' }).salaryMax).toBe(
      'Минимум не может быть больше максимума',
    )
    expect(fieldErrors({ ...validValues, salaryMin: '200000', salaryMax: '200000' }).salaryMax).toBeUndefined()
    expect(fieldErrors({ ...validValues, salaryMin: '', salaryMax: '' }).salaryMax).toBeUndefined()
  })

  it('проверяет даты: формат ГГГГ-ММ-ДД и существование дня в календаре', () => {
    expect(fieldErrors({ ...validValues, appliedAt: '2026-02-30' }).appliedAt).toBe('Дата в формате ГГГГ-ММ-ДД')
    expect(fieldErrors({ ...validValues, appliedAt: '01.12.2026' }).appliedAt).toBeDefined()
    expect(fieldErrors({ ...validValues, appliedAt: '2028-02-29' }).appliedAt).toBeUndefined()
    expect(fieldErrors({ ...validValues, appliedAt: '' }).appliedAt).toBeUndefined()
  })

  it('ограничивает длину текстовых полей и стек', () => {
    expect(fieldErrors({ ...validValues, company: 'а'.repeat(121) }).company).toBe('Не более 120 символов')
    expect(fieldErrors({ ...validValues, notes: 'а'.repeat(5001) }).notes).toBe('Не более 5000 символов')
    expect(fieldErrors({ ...validValues, stack: Array.from({ length: 31 }, (_, i) => `tech${i}`).join(', ') }).stack).toBe(
      'Не более 30 технологий',
    )
    expect(fieldErrors({ ...validValues, status: 'dream' }).status).toBeDefined()
    expect(fieldErrors({ ...validValues, currency: 'BTC' }).currency).toBeDefined()
  })

  it('перечисляет все поля формы для раскладки серверных ошибок', () => {
    const parsed = applicationFormSchema.parse(validValues)
    expect([...APPLICATION_FORM_FIELDS].sort()).toEqual(Object.keys(parsed).sort())
  })
})

describe('преобразования формы', () => {
  it('formValuesToPayload обрезает строки, превращает пустые числа и даты в null и парсит стек', () => {
    const payload = formValuesToPayload({
      company: '  Векторсофт ',
      position: ' Frontend-разработчик ',
      status: 'found',
      source: ' hh.ru ',
      vacancyUrl: ' https://hh.ru/vacancy/1 ',
      salaryMin: '150000',
      salaryMax: '',
      currency: 'USD',
      stack: 'React, TypeScript, react',
      location: ' Москва ',
      contacts: ' Анна ',
      notes: ' Заметка ',
      appliedAt: '2026-12-01',
      nextActionAt: '',
      nextActionNote: ' Позвонить ',
    })
    expect(payload).toEqual({
      company: 'Векторсофт',
      position: 'Frontend-разработчик',
      source: 'hh.ru',
      vacancyUrl: 'https://hh.ru/vacancy/1',
      salaryMin: 150000,
      salaryMax: null,
      currency: 'USD',
      stack: ['React', 'TypeScript'],
      location: 'Москва',
      contacts: 'Анна',
      notes: 'Заметка',
      appliedAt: '2026-12-01',
      nextActionAt: null,
      nextActionNote: 'Позвонить',
    })
    expect(payload).not.toHaveProperty('status')
  })

  it('applicationToFormValues и formValuesToPayload — взаимно обратные для полного отклика', () => {
    const application = {
      company: 'Векторсофт',
      position: 'Frontend-разработчик',
      status: 'interview' as const,
      source: 'hh.ru',
      vacancyUrl: 'https://hh.ru/vacancy/1',
      salaryMin: 150000,
      salaryMax: 220000,
      currency: 'EUR',
      stack: ['React', 'TypeScript'],
      location: 'Удалённо',
      contacts: 'Анна',
      notes: 'Заметка',
      appliedAt: '2026-12-01',
      nextActionAt: '2026-12-10',
      nextActionNote: 'Созвон',
    }
    const values = applicationToFormValues(application)
    expect(values.salaryMin).toBe('150000')
    expect(values.stack).toBe('React, TypeScript')
    expect(values.appliedAt).toBe('2026-12-01')

    const payload = formValuesToPayload(values)
    expect(payload).toEqual({ ...application, status: undefined })
    expect(payload).not.toHaveProperty('status')
  })

  it('applicationToFormValues подставляет RUB для неизвестной валюты и пустые строки для null', () => {
    const values = applicationToFormValues({
      ...emptyApplicationFormValues,
      currency: 'XXX',
      salaryMin: null,
      salaryMax: 0,
      appliedAt: null,
      nextActionAt: null,
      stack: [],
    })
    expect(values.currency).toBe('RUB')
    expect(values.salaryMin).toBe('')
    expect(values.salaryMax).toBe('0')
    expect(values.appliedAt).toBe('')
    expect(values.nextActionAt).toBe('')
    expect(values.stack).toBe('')
  })
})

describe('loginSchema', () => {
  it('требует email и пароль и проверяет формат email', () => {
    expect(loginSchema.safeParse({ email: '', password: '' }).success).toBe(false)
    const invalid = loginSchema.safeParse({ email: 'not-an-email', password: 'secret' })
    expect(invalid.success).toBe(false)
    expect(loginSchema.safeParse({ email: ' user@example.com ', password: 'secret' }).success).toBe(true)
  })
})

describe('registerSchema', () => {
  const base = { name: 'Иван', email: 'ivan@example.com', password: 'password123', confirmPassword: 'password123' }

  it('требует пароль от 8 до 72 символов', () => {
    expect(registerSchema.safeParse({ ...base, password: 'short', confirmPassword: 'short' }).success).toBe(false)
    expect(
      registerSchema.safeParse({ ...base, password: 'a'.repeat(73), confirmPassword: 'a'.repeat(73) }).success,
    ).toBe(false)
    expect(registerSchema.safeParse(base).success).toBe(true)
  })

  it('сообщает о несовпадении паролей в поле confirmPassword', () => {
    const result = registerSchema.safeParse({ ...base, confirmPassword: 'different123' })
    expect(result.success).toBe(false)
    if (!result.success) {
      const issue = result.error.issues.find((candidate) => candidate.message === 'Пароли не совпадают')
      expect(issue?.path).toEqual(['confirmPassword'])
    }
  })
})
