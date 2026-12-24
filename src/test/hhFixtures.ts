import type { HhVacancy } from '../types'

/**
 * Фикстуры ответа hh.ru для MSW. Повторяют нормализованный контракт PHP-прокси
 * (api/tests/fixtures/hh-vacancies.json) и добавляют вакансию под фильтр TypeScript.
 */
export const HH_TEST_VACANCIES: HhVacancy[] = [
  {
    id: '130001',
    name: 'Frontend-разработчик (React)',
    company: 'Вектор Технологии',
    url: 'https://hh.ru/vacancy/130001',
    area: 'Москва',
    salaryFrom: 150000,
    salaryTo: 220000,
    currency: 'RUB',
    gross: true,
    experience: 'От 1 до 3 лет',
    employment: 'Полная занятость',
    workFormat: 'Удалённо',
    publishedAt: '2026-12-23T10:00:00+0300',
    snippetRequirement: 'React, TypeScript и опыт с REST API',
    snippetResponsibility: 'Разработка интерфейсов личного кабинета',
    trackedApplicationId: null,
  },
  {
    id: '130002',
    name: 'Senior Frontend Engineer (React)',
    company: 'Северный Ветер',
    url: 'https://hh.ru/vacancy/130002',
    area: 'Санкт-Петербург',
    salaryFrom: 250000,
    salaryTo: 320000,
    currency: 'RUB',
    gross: true,
    experience: 'Более 6 лет',
    employment: 'Полная занятость',
    workFormat: 'Гибрид',
    publishedAt: '2026-12-22T09:00:00+0300',
    snippetRequirement: 'React, TypeScript, архитектура SPA',
    snippetResponsibility: 'Развитие дизайн-системы',
    trackedApplicationId: null,
  },
  {
    id: '130003',
    name: 'Junior Frontend-разработчик',
    company: 'Студия Пиксель',
    url: 'https://hh.ru/vacancy/130003',
    area: 'Москва',
    salaryFrom: null,
    salaryTo: null,
    currency: null,
    gross: null,
    experience: 'Нет опыта',
    employment: 'Стажировка',
    workFormat: 'Офис',
    publishedAt: '2026-12-21T12:00:00+0300',
    snippetRequirement: 'HTML, CSS, базовый JavaScript',
    snippetResponsibility: 'Вёрстка лендингов',
    trackedApplicationId: null,
  },
  {
    id: '130004',
    name: 'Fullstack-разработчик (TypeScript, React)',
    company: 'Вектор Технологии',
    url: 'https://hh.ru/vacancy/130004',
    area: 'Москва',
    salaryFrom: 180000,
    salaryTo: 240000,
    currency: 'RUB',
    gross: false,
    experience: 'От 1 до 3 лет',
    employment: 'Полная занятость',
    workFormat: 'Удалённо',
    publishedAt: '2026-12-20T11:30:00+0300',
    snippetRequirement: 'TypeScript, Node.js и React',
    snippetResponsibility: 'Поддержка внутренних сервисов',
    trackedApplicationId: null,
  },
]

/** id региона hh.ru для фильтра area в MSW (в ответе API остаётся только название). */
export const HH_TEST_AREA_IDS: Record<string, string> = {
  '130001': '1',
  '130002': '2',
  '130003': '1',
  '130004': '1',
}

/** Коды опыта hh.ru для фильтра experience в MSW (в ответе API остаётся название). */
export const HH_TEST_EXPERIENCE_CODES: Record<string, string> = {
  'Нет опыта': 'noExperience',
  'От 1 до 3 лет': 'between1And3',
  'От 3 до 6 лет': 'between3And6',
  'Более 6 лет': 'moreThan6',
}
