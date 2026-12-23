import type { Status } from '../types'
import { STATUSES } from '../types'

export interface StatusMeta {
  label: string
  shortLabel: string
  badge: string
  dot: string
  bar: string
  hint: string
}

export const STATUS_META: Record<Status, StatusMeta> = {
  found: {
    label: 'Найдено',
    shortLabel: 'Найдено',
    badge: 'bg-slate-100 text-slate-700 ring-slate-200',
    dot: 'bg-slate-400',
    bar: 'bg-slate-400',
    hint: 'Вакансия найдена, отклик ещё не отправлен',
  },
  applied: {
    label: 'Отклик отправлен',
    shortLabel: 'Отклик',
    badge: 'bg-sky-50 text-sky-700 ring-sky-200',
    dot: 'bg-sky-500',
    bar: 'bg-sky-500',
    hint: 'Резюме отправлено работодателю',
  },
  test: {
    label: 'Тестовое задание',
    shortLabel: 'Тестовое',
    badge: 'bg-violet-50 text-violet-700 ring-violet-200',
    dot: 'bg-violet-500',
    bar: 'bg-violet-500',
    hint: 'Получено или выполняется тестовое задание',
  },
  screening: {
    label: 'Скрининг',
    shortLabel: 'Скрининг',
    badge: 'bg-amber-50 text-amber-800 ring-amber-200',
    dot: 'bg-amber-500',
    bar: 'bg-amber-500',
    hint: 'Первичный созвон или переписка с рекрутером',
  },
  interview: {
    label: 'Интервью',
    shortLabel: 'Интервью',
    badge: 'bg-indigo-50 text-indigo-700 ring-indigo-200',
    dot: 'bg-indigo-500',
    bar: 'bg-indigo-500',
    hint: 'Техническое или финальное интервью',
  },
  offer: {
    label: 'Оффер',
    shortLabel: 'Оффер',
    badge: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
    dot: 'bg-emerald-500',
    bar: 'bg-emerald-500',
    hint: 'Предложение о работе получено',
  },
  rejected: {
    label: 'Отказ',
    shortLabel: 'Отказ',
    badge: 'bg-rose-50 text-rose-700 ring-rose-200',
    dot: 'bg-rose-500',
    bar: 'bg-rose-400',
    hint: 'Работодатель отказал',
  },
  withdrawn: {
    label: 'Отозван',
    shortLabel: 'Отозван',
    badge: 'bg-stone-100 text-stone-600 ring-stone-200',
    dot: 'bg-stone-400',
    bar: 'bg-stone-400',
    hint: 'Вы сами сняли кандидатуру или отказались от оффера',
  },
}

export const ACTIVE_STATUSES: Status[] = ['found', 'applied', 'test', 'screening', 'interview']
export const APPLIED_PLUS_STATUSES: Status[] = ['applied', 'test', 'screening', 'interview', 'offer']
export const PIPELINE_STAGES: Array<FunnelStageKey> = ['found', 'applied', 'test', 'screening', 'interview', 'offer']
export type FunnelStageKey = 'found' | 'applied' | 'test' | 'screening' | 'interview' | 'offer'

export function isStatus(value: string): value is Status {
  return (STATUSES as readonly string[]).includes(value)
}

/**
 * Те же правила перехода, что и на сервере (ApplicationRepository::canTransition).
 * Сервер остаётся авторитетным: клиент использует функцию для подсказок и доступных кнопок.
 */
export function canTransition(from: Status, to: Status): boolean {
  if (from === to) return false
  if (from === 'offer') return to === 'withdrawn'
  if (from === 'rejected' || from === 'withdrawn') return ACTIVE_STATUSES.includes(to)
  if (to === 'offer') return from === 'screening' || from === 'interview'
  return true
}

export function nextStatuses(from: Status): Status[] {
  return STATUSES.filter((status) => canTransition(from, status))
}

export function transitionHint(from: Status, to: Status): string {
  if (from === to) return 'Этот статус уже установлен'
  // Подсказка нужна только для недоступных переходов; допустимые сервер выполнит сам.
  if (canTransition(from, to)) return ''
  if (from === 'offer') return 'Из оффера можно только отказаться (статус «Отозван»)'
  if (from === 'rejected' || from === 'withdrawn') return 'Закрытый отклик можно только возобновить'
  if (to === 'offer') return 'Оффер доступен только из статусов «Скрининг» или «Интервью»'
  return ''
}
