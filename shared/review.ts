import { localDate, secondsOf, type Item } from './model.ts'
import { cashFlow } from './finance.ts'
import { interval, type Period } from './dates.ts'
export function summarize(items: Item[], date: string, period: Period) {
  const range = interval(date, period)
  const all = items.filter((i) => !i.deleted)
  const records = all.filter((i) => range.includes(i.date))
  const completed = all.filter((i) => i.completed && range.includes(localDate(new Date(i.completed))))
  const tasks = completed.filter((i) => i.kind === 'task')
  const study = records.filter((i) => i.kind === 'session' && i.status === '学习')
  const focus = records.filter((i) => i.kind === 'session' && i.status !== '学习')
  const writing = records.filter((i) => i.kind === 'writing')
  const words = writing.reduce((v, i) => v + (Number(i.fields.words) || 0), 0)
  const seconds = (list: Item[]) => list.reduce((sum, i) => sum + secondsOf(i), 0)
  const projects = all.filter(
    (i) =>
      i.kind === 'project' &&
      (completed.includes(i) ||
        [...tasks, ...records.filter((i) => ['session', 'writing'].includes(i.kind))].some(
          (t) => t.project === i.id,
        )),
  )
  const journals = records.filter(
    (i) => i.kind === 'journal' && (i.fields.important === '是' || i.favorite),
  )
  const goals = completed.filter((i) => i.kind === 'wish')
  const books = completed.filter((i) => i.kind === 'collection' && i.fields.category === '书籍')
  const papers = completed.filter((i) => i.kind === 'paper')
  const notes = all.filter(
    (i) => i.kind === 'review' && range.includes(i.date) && i.fields.period === period,
  )
  const highlights = [
    ...journals,
    ...goals,
    ...records.filter((i) => i.kind === 'event' && ['纪念日', '生日'].includes(i.status)),
  ]
  const flow = cashFlow(records)
  return {
    range,
    records,
    completed,
    tasks,
    projects,
    words,
    focus: seconds(focus),
    study: seconds(study),
    books,
    papers,
    highlights,
    goals,
    flow,
    notes,
  }
}
