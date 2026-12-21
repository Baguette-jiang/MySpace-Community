import { useState } from 'react'
import { Printer, PenLine, CalendarHeart, FolderKanban, ArrowRight } from 'lucide-react'
import { useApp } from './app'
import { PeriodPicker } from './Life'
import { Head, SimpleLine, Empty, Add, TaskLine, Choose, Chip } from './ui'
import { Metrics, Trend } from './Records'
import { duration, localDate, kindNames, byDate, type Kind } from '../shared/model'
import { fmt, type Period } from '../shared/dates'
import { summarize } from '../shared/review'
import { yuan } from '../shared/finance'
import { phone } from './mobile'
import { DayDetails } from './DayReview'
export function Review() {
  const { items, today, edit, create, open } = useApp()
  const [date, setDate] = useState(today),
    [period, setPeriod] = useState<Period>('年')
  const r = summarize(items, date, period)
  const days = r.records
    .filter((i) => i.kind === 'review' && i.fields.period === '日')
    .sort((a, b) => b.date.localeCompare(a.date))
  const [allDays, showAll] = useState(false)
  const label =
    period === '年'
      ? date.slice(0, 4) + ' 年度回顾'
      : period === '季度'
        ? date.slice(0, 4) + ' 年第 ' + Math.ceil(Number(date.slice(5, 7)) / 3) + ' 季度回顾'
        : period === '月'
          ? fmt(date, 'yyyy 年 M 月') + '回顾'
          : '本周回顾'
  const counts = new Map<string, number>()
  for (const i of r.tasks) {
    const d = localDate(new Date(i.completed))
    const name = period === '年' ? d.slice(5, 7) : d.slice(5)
    counts.set(name, (counts.get(name) || 0) + 1)
  }
  const points = [
    ...new Set(r.range.days.map((d) => (period === '年' ? d.slice(5, 7) : d.slice(5)))),
  ].map((name) => ({ name: period === '年' ? Number(name) + '月' : name, value: counts.get(name) || 0 }))
  return (
    <div className="review stack">
      <Head title="年度回顾" sub="统计来自所选时段内的记录，包含已归档的内容。">
        <button className="secondary" onClick={() => open('daily')}>
          <CalendarHeart />
          每日复盘
        </button>
        {!phone && (
          <button className="secondary" onClick={() => window.print()}>
            <Printer />
            打印 / 保存 PDF
          </button>
        )}
        <button
          className="primary"
          onClick={() => create('review', { date: r.range.start, title: label, fields: { period } })}
        >
          <PenLine />
          写总结
        </button>
      </Head>
      <PeriodPicker date={date} setDate={setDate} period={period} setPeriod={setPeriod} />
      <header className="hero">
        <div className="hero-copy">
          <div className="dateline">
            <CalendarHeart />
            {r.range.start} 至 {r.range.end}
          </div>
          <h1>{label}</h1>
          <p>
            完成 {r.tasks.length} 项任务，推进 {r.projects.length} 个项目。
          </p>
        </div>
      </header>
      <Metrics
        values={[
          ['学习时间', duration(r.study)],
          ['写作记录', r.words.toLocaleString() + ' 字'],
          ['专注时间', duration(r.focus)],
          ['打卡', r.records.filter((i) => i.kind === 'checkin').length + ' 次'],
        ]}
      />
      <Trend label="任务完成趋势" points={points} />
      <div className="review-grid">
        <section className="card stack">
          <h2>阅读与成长</h2>
          {(
            [
              ['读完文献', r.papers.length + ' 篇'],
              ['读完书籍', r.books.length + ' 本'],
              ['实现愿望', r.goals.length + ' 个'],
            ] as const
          ).map(([name, val]) => (
            <div className="between" key={name}>
              <span>{name}</span>
              <b>{val}</b>
            </div>
          ))}
        </section>
        <section className="card stack">
          <h2>财务小结</h2>
          {[
            ['收入', r.flow.income],
            ['净支出', r.flow.expense],
            ['结余', r.flow.net],
          ].map(([name, v]) => (
            <div className="between" key={name}>
              <span>{name}</span>
              <b>{yuan(Number(v))}</b>
            </div>
          ))}
          <small>已排除账户之间的转账。</small>
        </section>
      </div>
      <div className="card">
        <div className="section-head">
          <FolderKanban />
          <h2>推进的项目</h2>
        </div>
        {r.projects.map((i) => (
          <SimpleLine
            key={i.id}
            item={i}
            sub={'本期完成 ' + r.tasks.filter((t) => t.project === i.id).length + ' 项任务'}
          />
        ))}
        {!r.projects.length && <p>本期还没有完成项目、关联任务或投入记录。</p>}
      </div>
      <div className="card">
        <div className="section-head">
          <CalendarHeart />
          <h2>值得记住的时刻</h2>
        </div>
        {r.highlights.sort(byDate).map((i) => (
          <SimpleLine
            key={i.id}
            item={i}
            sub={kindNames[i.kind] + ' · ' + (i.date || i.fields.finished || fmt(i.completed))}
          />
        ))}
        {!r.highlights.length && <p>重要日记、纪念日、已实现的人生目标会出现在这里。</p>}
      </div>
      <div className="card">
        <div className="section-head">
          <PenLine />
          <h2>个人总结</h2>
        </div>
        {r.notes.map((i) => (
          <div key={i.id} className="review-note">
            <button onClick={() => edit(i)}>
              <h3>{i.title}</h3>
              <ArrowRight />
            </button>
            <p>{i.body}</p>
          </div>
        ))}
        {!r.notes.length && <p>尚未撰写本期总结。</p>}
      </div>
      <section className="card stack daily-history" id="daily-history">
        <h2>
          往日复盘 <small>{days.length} 篇</small>
        </h2>
        {!days.length && <p>这段时间还没有每日复盘。</p>}
        {days.slice(0, allDays ? undefined : 7).map((i) => (
          <details key={i.id}>
            <summary>{i.title}</summary>
            <p>{i.body}</p>
            <DayDetails record={i} />
            <button className="link" onClick={() => edit(i)}>
              编辑这篇复盘
              <ArrowRight />
            </button>
          </details>
        ))}
        {days.length > 7 && (
          <button className="link" onClick={() => showAll(!allDays)}>
            {allDays ? '收起' : '查看本期全部复盘'}
          </button>
        )}
      </section>
    </div>
  )
}
export function AreaView() {
  const { area, live, state, edit } = useApp()
  const [kind, choose] = useState('')
  const rows = live.filter((i) => i.area === area)
  const entry = state.prefs.custom.find((r) => r.area === area)
  return (
    <>
      <Head title={entry?.label || area} sub={'自定义领域 · ' + rows.length + ' 条记录'}>
        <Add kind="task" />
        <Add kind="event" />
        <Add kind="note" />
        <Add kind="project" />
      </Head>
      <div className="card">
        <div className="toolbar">
          <Chip area={area} />
          <Choose
            value={kind}
            onChange={choose}
            options={[...new Set(rows.map((i) => i.kind))].map((k: Kind) => [k, kindNames[k]])}
            label="记录类型"
            empty="全部记录"
          />
        </div>
        {rows
          .filter((i) => !kind || kind === i.kind)
          .map((i) =>
            i.kind === 'task' ? (
              <TaskLine key={i.id} item={i} />
            ) : (
              <SimpleLine
                key={i.id}
                item={i}
                action={
                  <button className="subtle" onClick={() => edit(i)}>
                    打开
                  </button>
                }
              />
            ),
          )}
        {!rows.length && <Empty title="该领域还没有记录" />}
      </div>
    </>
  )
}
