import {
  addDays,
  addWeeks,
  addMonths,
  addYears,
  parseISO,
  differenceInCalendarDays,
  format,
  startOfWeek,
  endOfWeek,
  startOfMonth,
  endOfMonth,
  startOfQuarter,
  endOfQuarter,
  startOfYear,
  endOfYear,
  eachDayOfInterval,
} from 'date-fns'
import { localDate, make, nowISO, type Item } from './model.ts'
export const day = (offset = 0, from = localDate()) => localDate(addDays(parseISO(from), offset))
export const diff = (a: string, b = localDate()) => differenceInCalendarDays(parseISO(a), parseISO(b))
export const fmt = (s: string, f = 'M月d日') => (s ? format(parseISO(s), f) : '日期待定')
export const weekday = (s: string) => '星期' + '日一二三四五六'[parseISO(s).getDay()]
export const periodTypes = ['周', '月', '季度', '年'] as const
export type Period = (typeof periodTypes)[number]
export function interval(s: string, period: Period) {
  const d = parseISO(s)
  const [a, b] =
    period === '周'
      ? [startOfWeek(d, { weekStartsOn: 1 }), endOfWeek(d, { weekStartsOn: 1 })]
      : period === '月'
        ? [startOfMonth(d), endOfMonth(d)]
        : period === '季度'
          ? [startOfQuarter(d), endOfQuarter(d)]
          : [startOfYear(d), endOfYear(d)]
  const start = localDate(a),
    end = localDate(b)
  return {
    start,
    end,
    days: eachDayOfInterval({ start: a, end: b }).map(localDate),
    includes: (v: string) => v >= start && v <= end,
  }
}
export function shift(s: string, unit: Period | '日', n: number) {
  return localDate(
    {
      日: addDays,
      周: addWeeks,
      月: addMonths,
      季度: (d: Date, n: number) => addMonths(d, n * 3),
      年: addYears,
    }[unit](parseISO(s), n),
  )
}
export function next(s: string, frequency: Item['repeat']) {
  return frequency && s
    ? shift(s, ({ daily: '日', weekly: '周', monthly: '月', yearly: '年' } as const)[frequency], 1)
    : s
}
export function occurs(i: Item, s: string) {
  if (!i.date || i.date > s) return false
  if (i.date === s || (i.endDate && s <= i.endDate)) return true
  if (!i.repeat || i.kind === 'task' || (i.fields.until && s > i.fields.until)) return false
  const span = i.endDate ? diff(i.endDate, i.date) : 0
  if (i.repeat === 'daily') return true
  if (i.repeat === 'weekly') return diff(s, i.date) % 7 <= span
  const n =
    (+s.slice(0, 4) - +i.date.slice(0, 4)) * (i.repeat === 'yearly' ? 1 : 12) +
    (i.repeat === 'yearly' ? 0 : +s.slice(5, 7) - +i.date.slice(5, 7))
  const unit = i.repeat === 'yearly' ? '年' : '月'
  const start = shift(i.date, unit, n)
  return diff(s, start <= s ? start : shift(i.date, unit, n - 1)) <= span
}
// Anchor monthly and yearly recurrences to the original day even after a short month.
export function recurrence(i: Item) {
  const date = i.date || localDate()
  const frequency = i.repeat
  if (!frequency) return { nextDay: date, seriesStart: date, sequence: 0 }
  const unit = ({ daily: '日', weekly: '周', monthly: '月', yearly: '年' } as const)[frequency]
  const order = Number(i.fields.sequence)
  const anchor = i.fields.seriesStart
  const valid =
    Number.isSafeInteger(order) &&
    order > 0 &&
    order < 100000 &&
    !!anchor &&
    /^\d{4}-\d\d-\d\d$/.test(anchor) &&
    shift(anchor, unit, order) === date
  const sequence = valid ? order + 1 : 1
  const seriesStart = valid ? anchor : date
  return { nextDay: shift(seriesStart, unit, sequence), seriesStart, sequence }
}
export function toggleTask(i: Item, items: Item[]) {
  const done = !i.completed
  const out = [{ ...i, completed: done ? nowISO() : '', status: done ? '已完成' : '待办' }]
  if (done && i.repeat && !items.some((r) => r.fields.previous === i.id && !r.deleted)) {
    const { nextDay, seriesStart, sequence } = recurrence(i)
    if (!i.fields.until || nextDay <= i.fields.until) {
      const { id, created, ...rest } = i
      out.push(
        make('task', i.title, {
          ...rest,
          date: nextDay,
          plan: i.plan ? day(diff(nextDay, i.date || localDate()), i.plan) : '',
          focusDay: '',
          fields: { ...i.fields, seriesStart, sequence: String(sequence), previous: id },
          rank: Date.now(),
          status: '待办',
        }),
      )
    }
  }
  return out
}
export function projectProgress(i: Item, items: Item[]) {
  const tasks = items.filter((r) => r.kind === 'task' && !r.deleted && r.project === i.id)
  const count = tasks.filter((r) => r.completed).length
  return {
    tasks,
    count,
    value: i.fields.progress
      ? Math.max(0, Math.min(100, +i.fields.progress))
      : tasks.length
        ? Math.round((100 * count) / tasks.length)
        : i.status === '已完成'
          ? 100
          : 0,
  }
}
