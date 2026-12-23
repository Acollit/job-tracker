import { describe, expect, it } from 'vitest'
import { STATUSES, type Status } from '../types'
import { ACTIVE_STATUSES, canTransition, isStatus, nextStatuses, transitionHint } from './statuses'

const expectAllowed = (from: Status, allowed: Status[]) => {
  for (const to of STATUSES) {
    expect(canTransition(from, to), `${from} → ${to}`).toBe(allowed.includes(to))
  }
}

describe('canTransition — те же правила, что на сервере', () => {
  it('из активного found можно двигаться по воронке или закрыть отклик, но оффер недоступен', () => {
    expectAllowed('found', ['applied', 'test', 'screening', 'interview', 'rejected', 'withdrawn'])
  })

  it('из активных статусов можно двигаться дальше, но оффер — только из screening или interview', () => {
    expectAllowed('applied', ['found', 'test', 'screening', 'interview', 'rejected', 'withdrawn'])
    expectAllowed('test', ['found', 'applied', 'screening', 'interview', 'rejected', 'withdrawn'])
    expectAllowed('screening', ['found', 'applied', 'test', 'interview', 'offer', 'rejected', 'withdrawn'])
    expectAllowed('interview', ['found', 'applied', 'test', 'screening', 'offer', 'rejected', 'withdrawn'])
  })

  it('из оффера можно только отказаться', () => {
    expectAllowed('offer', ['withdrawn'])
  })

  it('закрытый отклик можно возобновить только в активном статусе', () => {
    for (const from of ['rejected', 'withdrawn'] as const) {
      expectAllowed(from, ACTIVE_STATUSES)
    }
  })
})

describe('nextStatuses', () => {
  it('возвращает доступные статусы в порядке списка статусов', () => {
    expect(nextStatuses('found')).toEqual(['applied', 'test', 'screening', 'interview', 'rejected', 'withdrawn'])
    expect(nextStatuses('offer')).toEqual(['withdrawn'])
    expect(nextStatuses('rejected')).toEqual(['found', 'applied', 'test', 'screening', 'interview'])
  })

  it('для каждого статуса совпадает с canTransition', () => {
    for (const from of STATUSES) {
      expect(nextStatuses(from)).toEqual(STATUSES.filter((to) => canTransition(from, to)))
    }
  })
})

describe('transitionHint', () => {
  it('объясняет недоступные переходы', () => {
    expect(transitionHint('applied', 'applied')).toBe('Этот статус уже установлен')
    expect(transitionHint('offer', 'interview')).toContain('Из оффера можно только отказаться')
    expect(transitionHint('applied', 'offer')).toContain('только из статусов «Скрининг» или «Интервью»')
    expect(transitionHint('withdrawn', 'offer')).toBe('Закрытый отклик можно только возобновить')
    expect(transitionHint('rejected', 'offer')).toBe('Закрытый отклик можно только возобновить')
  })

  it('возвращает пустую строку для допустимых переходов', () => {
    expect(transitionHint('found', 'applied')).toBe('')
    expect(transitionHint('interview', 'offer')).toBe('')
    expect(transitionHint('offer', 'withdrawn')).toBe('')
    expect(transitionHint('rejected', 'interview')).toBe('')
    expect(transitionHint('withdrawn', 'found')).toBe('')
  })
})

describe('isStatus', () => {
  it('отличает известные статусы от произвольных строк', () => {
    expect(isStatus('screening')).toBe(true)
    expect(isStatus('Screening')).toBe(false)
    expect(isStatus('')).toBe(false)
  })
})
