import { useState } from 'react'
import { Check, ListChecks, Sun, ArrowRight, Plus, X, BookOpenText, CheckCircle2 } from 'lucide-react'
import { useApp } from './app'
import { Modal, IconButton } from './ui'
import { make, type Item } from '../shared/model'
import { fmt } from '../shared/dates'
import { closeDay, dayTasks, findDaily } from '../shared/daily'

function toggle(values: string[], id: string) {
  return values.includes(id) ? values.filter((s) => s !== id) : [...values, id]
}
export function DayReview() {
  const { open, save, live, busy, today, go } = useApp()
  const [date] = useState(today)
  const prev = findDaily(live, date)
  const { done, moves, focus, tomorrow, candidates } = dayTasks(live, date)
  const [picks, set] = useState<Item[]>(focus)
  const [note, write] = useState(prev?.body || '')
  const [carry, move] = useState<string[]>([])
  const [extend, shift] = useState<string[]>([])
  const [q, search] = useState('')
  const [error, fail] = useState('')
  const changed = !!(
    q.trim() ||
    carry.length ||
    note !== (prev?.body || '') ||
    picks.map((i) => i.id).join() !== focus.map((i) => i.id).join()
  )
  function close() {
    if (!busy && (!changed || confirm('放弃这次尚未保存的复盘和任务安排？'))) open(null)
  }
  function pick(t: Item) {
    if (picks.length >= 3 || picks.some((i) => i.id === t.id)) return
    set([...picks, t])
    search('')
    fail('')
  }
  const query = q.trim()
  const options = candidates.filter(
    (t) => !picks.some((i) => i.id === t.id) && t.title.toLowerCase().includes(query.toLowerCase()),
  )
  const exact = options.find((i) => i.title === query)
  const add = () => {
    if (!query) return
    if (picks.some((t) => t.title === query)) {
      fail('明日聚焦里已有同名任务。')
      return
    }
    pick(exact || make('task', query, { status: '待办', plan: tomorrow }))
  }
  async function submit() {
    if (query) {
      fail('请先添加输入的任务，或清空输入框。')
      return
    }
    try {
      const changes = closeDay(live, { date, note, carry, extend, picks })
      if (await save({ items: changes }, '已保存每日复盘和明日安排', true)) open(null)
    } catch (e) {
      fail(e instanceof Error ? e.message : '请检查复盘内容')
    }
  }
  return (
    <Modal title={'每日复盘 · ' + fmt(date)} onClose={close}>
      <div className="dialog-scroll stack day-review">
        <div className="day-summary">
          <ListChecks />
          <div className="grow">
            <b>{done.length ? '今天完成了 ' + done.length + ' 件事' : '今天有哪些收获？'}</b>
            {done.length ? (
              <ul>
                {done.map((i) => (
                  <li key={i.id}>
                    <CheckCircle2 />
                    {i.title}
                  </li>
                ))}
              </ul>
            ) : (
              <p>今天还没有勾选完成的任务。也可以只写几句感受。</p>
            )}
          </div>
        </div>
        {prev?.fields.moved && (
          <details className="carry-log">
            <summary>已安排到明天的任务</summary>
            <p>{prev.fields.moved}</p>
          </details>
        )}
        <label className="review-jot">
          今天有什么值得记住？
          <textarea
            aria-label="复盘笔记"
            maxLength={100000}
            rows={3}
            placeholder="一件小事、一点进展，或明天想换个做法的地方…"
            value={note}
            onChange={(e) => write(e.target.value)}
          />
        </label>
        {!!moves.length && (
          <section>
            <h3>
              <ArrowRight />
              哪些留到明天做？
              <small>
                已选 {carry.length} / {moves.length}
              </small>
            </h3>
            <p>勾选后将计划日移到明天。截止日单独选择，重复任务保留原周期。</p>
            <div className="move-list">
              {moves.map((t) => (
                <div key={t.id}>
                  <label className="pick-row">
                    <input
                      type="checkbox"
                      checked={carry.includes(t.id)}
                      onChange={() => {
                        move(toggle(carry, t.id))
                        shift(extend.filter((id) => id !== t.id))
                      }}
                    />
                    <span className="grow">{t.title}</span>
                    {!!t.date && (
                      <small className={t.date < date ? 'urgent' : ''}>{fmt(t.date, 'M/d')} 截止</small>
                    )}
                  </label>
                  {carry.includes(t.id) && t.date && t.date <= date && !t.repeat && (
                    <label className="pick-row shift-date">
                      <input
                        type="checkbox"
                        checked={extend.includes(t.id)}
                        onChange={() => shift(toggle(extend, t.id))}
                      />
                      截止日也改为 {fmt(tomorrow)}
                    </label>
                  )}
                </div>
              ))}
            </div>
          </section>
        )}
        <section>
          <h3>
            <Sun />
            明日聚焦
            <small>
              {fmt(tomorrow)} · {picks.length} / 3
            </small>
          </h3>
          <p>选已有任务或写下新任务。已有任务的截止日期不变。</p>
          {picks.map((t, n) => (
            <div key={t.id} className="pick-row chosen">
              <b>{n + 1}</b>
              <span className="grow">{t.title}</span>
              <IconButton
                label={'移出聚焦 ' + t.title}
                onClick={() => set(picks.filter((i) => i.id !== t.id))}
              >
                <X />
              </IconButton>
            </div>
          ))}
          {picks.length < 3 && (
            <>
              <form
                className="add-priority"
                onSubmit={(e) => {
                  e.preventDefault()
                  add()
                }}
              >
                <input
                  type="text"
                  maxLength={256}
                  aria-label="查找或新建明日任务"
                  placeholder="查找任务，或输入一个新任务"
                  value={q}
                  onChange={(e) => {
                    search(e.target.value)
                    fail('')
                  }}
                />
                <button className="secondary" disabled={!query}>
                  <Plus />
                  {exact ? '选入' : '新建'}
                </button>
              </form>
              <div className="pick-options">
                {options.slice(0, query ? 8 : 4).map((t) => (
                  <button key={t.id} onClick={() => pick(t)}>
                    <Plus />
                    <span className="ellipsis">{t.title}</span>
                  </button>
                ))}
              </div>
            </>
          )}
        </section>
        {prev && <small>已找到今天的复盘。再次保存会更新这篇总结。</small>}
        {error && (
          <p role="alert" className="urgent">
            {error}
          </p>
        )}
      </div>
      <footer className="dialog-foot">
        <button
          className="link"
          onClick={() => {
            if (!changed || confirm('放弃未保存的内容并查看历史复盘？')) {
              go('review')
              setTimeout(
                () => document.getElementById('daily-history')?.scrollIntoView({ block: 'start' }),
                120,
              )
            }
          }}
        >
          <BookOpenText />
          往日复盘
        </button>
        <span className="grow" />
        <button className="primary" disabled={busy || picks.length > 3} onClick={submit}>
          <Check />
          {prev ? '更新复盘' : '保存复盘'}
        </button>
      </footer>
    </Modal>
  )
}

export function DayDetails({ record }: { record: Item }) {
  const { doneList, moved, priorities } = record.fields
  return (
    <div className="day-details">
      {[
        ['当天完成', doneList],
        ['安排到次日', moved],
        ['次日聚焦', priorities],
      ].map(([title, values]) =>
        values ? (
          <div key={title}>
            <b>{title}</b>
            <p>{values}</p>
          </div>
        ) : null,
      )}
    </div>
  )
}
