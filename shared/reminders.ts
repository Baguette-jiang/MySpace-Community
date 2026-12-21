import { addDays, addMonths, addWeeks, addYears, differenceInCalendarDays, parseISO } from 'date-fns'
import type { Item } from './model.ts'

export const reminderModes = { both: '铃声和横幅', sound: '铃声', banner: '静音横幅' }
export type ReminderMode = keyof typeof reminderModes
export const leads = [0, 5, 10, 15, 30, 60, 120, 1440] as const
export function reminderKind(kind: string) {
  return kind === 'event'
}

export function readReminder(value?: string) {
  if (!value) return
  const [mode, lead, ...rest] = value.split(':')
  if (!Object.hasOwn(reminderModes, mode) || rest.length || !leads.some((n) => String(n) === lead))
    return
  return { mode: mode as ReminderMode, minutes: Number(lead) }
}

// Calculate from the first local calendar date, so Jan 31 -> Feb 28 -> Mar 31.
export type ReminderInput = Pick<Item, 'kind' | 'date' | 'time' | 'repeat' | 'fields'>
export function nextReminder(i: ReminderInput, now = new Date()) {
  const setting = readReminder(i.fields.androidReminder)
  if (!setting || !i.date || !reminderKind(i.kind)) return
  const first = parseISO(i.date)
  const [hour, minute] = (i.time || '09:00').split(':').map(Number)
  const until = i.repeat && i.fields.until ? parseISO(i.fields.until) : undefined
  const days = differenceInCalendarDays(now, first)
  const years = now.getFullYear() - first.getFullYear()
  const difference =
    i.repeat === 'yearly'
      ? years
      : i.repeat === 'monthly'
        ? 12 * years + now.getMonth() - first.getMonth()
        : i.repeat === 'weekly'
          ? Math.floor(days / 7)
          : days
  const delta = i.repeat ? Math.max(0, difference) : 0
  const shift =
    i.repeat && { daily: addDays, weekly: addWeeks, monthly: addMonths, yearly: addYears }[i.repeat]
  for (let step = delta; step <= delta + 3; step++) {
    const occurrence = shift ? shift(first, step) : first
    if (until && occurrence > until) return
    occurrence.setHours(hour, minute, 0, 0)
    const at = new Date(occurrence.getTime() - setting.minutes * 60000)
    if (at > now) return at
    if (!shift) return
  }
}
