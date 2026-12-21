import { day } from './dates.ts'
import { make, localDate, byRank, byDate, type Item } from './model.ts'

export function findDaily(items: Item[], date: string) {
  return items.find(
    (i) =>
      i.kind === 'review' && i.fields.period === '日' && i.date === date && !i.deleted && !i.archived,
  )
}
export function dayTasks(live: Item[], date: string) {
  const tasks = live.filter((i) => i.kind === 'task' && !i.deleted && !i.archived)
  const tomorrow = day(1, date)
  const pending = tasks.filter((i) => !i.completed)
  const done = tasks.filter((i) => i.completed && localDate(new Date(i.completed)) === date)
  const moves = pending
    .filter(
      (i) =>
        ((i.date && i.date <= date) || (i.plan && i.plan <= date) || i.focusDay === date) &&
        (!i.plan || i.plan <= date),
    )
    .sort(byDate)
  const focus = pending.filter((i) => i.focusDay === tomorrow).sort(byRank)
  const candidates = pending
    .filter((i) => !i.focusDay || i.focusDay <= tomorrow)
    .sort(
      (a, b) =>
        Number(b.plan === tomorrow || b.date === tomorrow) -
          Number(a.plan === tomorrow || a.date === tomorrow) || byDate(a, b),
    )
  return { done, moves, focus, candidates, tomorrow }
}
export type Plan = { date: string; note: string; carry: string[]; extend: string[]; picks: Item[] }
export function closeDay(live: Item[], plan: Plan) {
  const { date, note, carry, extend, picks } = plan
  const { done, moves, focus, candidates, tomorrow } = dayTasks(live, date)
  const prev = findDaily(live, date)
  const ids = new Set(picks.map((t) => t.id))
  if (ids.size !== picks.length || ids.size > 3) throw Error('明日聚焦最多选三件不同的事')
  const changes = new Map<string, Item>()
  const moved = new Set((prev?.fields.moved || '').split('\n').filter(Boolean))
  for (const id of carry) {
    const item = moves.find((t) => t.id === id)
    if (!item) throw Error('待调整任务已经变化，请重新打开复盘')
    const shift = extend.includes(id)
    if (shift && (item.repeat || !item.date || item.date > date)) throw Error('这项任务不适合调整截止日')
    changes.set(id, {
      ...item,
      plan: tomorrow,
      date: shift ? tomorrow : item.date,
      focusDay: item.focusDay === date ? '' : item.focusDay,
    })
    moved.add(item.title)
  }
  for (const t of focus) if (!ids.has(t.id)) changes.set(t.id, { ...t, focusDay: '' })
  for (const t of picks) {
    const current = candidates.find((x) => x.id === t.id)
    if (!current && live.some((x) => x.id === t.id)) throw Error('所选任务已发生变化，请重新打开复盘')
    if (!current && (t.kind !== 'task' || t.completed || t.archived || t.deleted || !t.title.trim()))
      throw Error('新任务无效')
    const before = changes.get(t.id) || current || t
    if (before.focusDay !== tomorrow) changes.set(t.id, { ...before, focusDay: tomorrow })
  }
  const original = prev || make('review', date + ' · 每日复盘', { date })
  const fields = {
    ...original.fields,
    period: '日',
    doneList: done.map((t) => t.title).join('\n'),
    moved: [...moved].join('\n'),
    priorities: picks.map((t) => t.title).join('\n'),
  }
  const review = { ...original, body: note, fields }
  return [...changes.values(), review]
}
