import type { Dashboard, DashboardSource, FunnelStage, WeeklyPoint } from '../types'
import { formatWeekLabel } from './format'

export interface FunnelBar extends FunnelStage {
  width: number
}

/** Ширина полосы воронки в процентах от первого (самого широкого) этапа. */
export function funnelToBars(funnel: FunnelStage[]): FunnelBar[] {
  const max = funnel.reduce((acc, stage) => Math.max(acc, stage.count), 0)
  return funnel.map((stage) => ({
    ...stage,
    width: max > 0 ? Math.round((stage.count / max) * 100) : 0,
  }))
}

export interface WeeklyBar extends WeeklyPoint {
  label: string
}

export function weeklyToBars(weekly: WeeklyPoint[]): WeeklyBar[] {
  return weekly.map((point) => ({ ...point, label: formatWeekLabel(point.weekStart) }))
}

export function conversionToStage(funnel: FunnelStage[], stage: FunnelStage['stage']): number {
  return funnel.find((item) => item.stage === stage)?.count ?? 0
}

export function sourceResponseShare(source: DashboardSource): number {
  if (source.total === 0) return 0
  return Math.round((source.responded / source.total) * 100)
}

export function hasDashboardData(dashboard: Dashboard): boolean {
  return dashboard.totals.total > 0
}
