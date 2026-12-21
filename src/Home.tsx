import { useState, type ReactNode } from 'react'
import {
  Crosshair,
  CalendarDays,
  ChevronRight,
  ChevronLeft,
  Plus,
  FolderKanban,
  Hourglass,
  NotebookPen,
  Activity,
  FileText,
  FlaskConical,
  ListChecks,
  Sun,
  Moon,
  Sunset,
  Check,
  PenLine,
  BookOpen,
  Wallet,
  Flag,
  CalendarCheck2,
  BookOpenCheck,
  Clock3,
  Rows3,
  LayoutGrid,
  Sparkles,
} from 'lucide-react'
import { useApp } from './app'
import { Capture } from './Panels'
import { findDaily } from '../shared/daily'
import { BackupReminder } from './BackupStatus'
import { phone } from './mobile'
import { Add, IconButton, TaskLine, Tabs, DragList, tone, Bar } from './ui'
import { yuan } from '../shared/finance'
import {
  byRank,
  byDate,
  recent,
  duration,
  secondsOf,
  localDate,
  widgets,
  kindNames,
  type Widget,
  type Item,
} from '../shared/model'
import { day, diff, fmt, interval, weekday, occurs, projectProgress } from '../shared/dates'

function Section({
  icon,
  title,
  action,
  children,
}: {
  icon: ReactNode
  title: string
  action?: ReactNode
  children: ReactNode
}) {
  return (
    <section className="card home-card">
      <div className="section-head">
        {icon}
        <h2>{title}</h2>
        <span className="grow" />
        {action}
      </div>
      {children}
    </section>
  )
}
function todayList(tasks: Item[], today: string) {
  return tasks.filter(
    (i) =>
      (i.date === today && (!i.plan || i.plan <= today)) || i.plan === today || i.focusDay === today,
  )
}
function LightGrid() {
  const { live, today } = useApp()
  const [showAll, expand] = useState(false)
  const rows = todayList(
    live.filter((i) => i.kind === 'task'),
    today,
  ).sort(
    (a, b) =>
      Number(b.focusDay === today) - Number(a.focusDay === today) ||
      Number(!!a.completed) - Number(!!b.completed) ||
      b.priority - a.priority ||
      byRank(a, b),
  )
  const visible = showAll ? rows : rows.slice(0, 3)
  return (
    <div className="dashboard light-grid">
      <Focus compact={{ visible, showAll, expand }} />
      <Agenda key={today} light />
      <div className="span">
        <ComingUp visible={visible} />
      </div>
    </div>
  )
}
function Focus({
  compact,
}: { compact?: { visible: Item[]; showAll: boolean; expand: (v: boolean) => void } } = {}) {
  const { live, today, go, create } = useApp()
  const [tab, change] = useState('今天')
  const tasks = live.filter((i) => i.kind === 'task').sort(byRank)
  const due = todayList(tasks, today)
  const done = due.filter((i) => i.completed).length
  const late = tasks.filter((i) => !i.completed && i.date && i.date < today)
  const soon = tasks
    .filter((i) => !i.completed && i.date > today && diff(i.date, today) <= 7)
    .sort(byDate)
  const focus = due.filter((i) => i.focusDay === today)
  const rows =
    tab === '今天'
      ? [...focus, ...due.filter((i) => !focus.includes(i))]
      : tab === '已逾期'
        ? late
        : soon
  return (
    <Section
      icon={<Crosshair />}
      title={widgets.focus}
      action={
        <>
          <span className="counter">
            {done} / {due.length} 已完成
          </span>
          <Add kind="task" small props={{ date: today, focusDay: focus.length < 3 ? today : '' }} />
        </>
      }
    >
      {!compact && (
        <div className="focus-tabs">
          {['今天', '已逾期', '即将到期'].map((s, n) => (
            <button key={s} className={s === tab ? 'on' : ''} onClick={() => change(s)}>
              {s}
              <small className={n === 1 && late.length ? 'urgent' : ''}>
                {[due, late, soon][n].length}
              </small>
            </button>
          ))}
        </div>
      )}
      <div className="focus-list">
        {rows.length > 0 ? (
          compact ? (
            <>
              {compact.visible.map((i) => (
                <TaskLine key={i.id} item={i} />
              ))}
              {due.length > 3 && (
                <button className="link" onClick={() => compact.expand(!compact.showAll)}>
                  {compact.showAll ? '收起' : '查看另外 ' + (due.length - 3) + ' 件今日任务'}
                  <ChevronRight />
                </button>
              )}
            </>
          ) : (
            <DragList items={rows.slice(0, 6)} focusSlots={tab === '今天'}>
              {(i) => <TaskLine item={i} grip brief />}
            </DragList>
          )
        ) : tab === '今天' ? (
          <>
            {[0, 1, 2].map((n) => (
              <button
                key={n}
                className="focus-add"
                onClick={() => create('task', { date: today, focusDay: today, priority: 3 })}
              >
                <span>{n + 1}</span>
                {n === 0 ? '添加今天最重要的事' : '添加今日聚焦'}
                <Plus />
              </button>
            ))}
          </>
        ) : (
          <p className="blank">{tab === '已逾期' ? '没有逾期任务' : '未来七天没有截止事项'}</p>
        )}
      </div>
      <div className="card-foot">
        <button
          className="link"
          onClick={() => create('task', { date: today, focusDay: focus.length < 3 ? today : '' })}
        >
          <Plus />
          添加任务
        </button>
        <button className="muted" onClick={() => go('tasks')}>
          全部任务
          <ChevronRight />
        </button>
      </div>
    </Section>
  )
}
function Agenda({ light = false }: { light?: boolean } = {}) {
  const { live, today, go, edit, create } = useApp()
  const [s, select] = useState(today)
  const week = interval(s, '周')
  const events = live.filter((r) => r.kind === 'event')
  const rows = events.filter((i) => occurs(i, s)).sort((a, b) => a.time.localeCompare(b.time))
  return (
    <Section
      icon={<CalendarDays />}
      title={s === today ? '今日日程' : fmt(s) + '日程'}
      action={
        light ? (
          <small>
            {fmt(today)} · {weekday(today)}
          </small>
        ) : (
          <>
            <IconButton label="上一周" onClick={() => select(day(-7, s))}>
              <ChevronLeft />
            </IconButton>
            <button className="mini" onClick={() => select(today)}>
              今天
            </button>
            <IconButton label="下一周" onClick={() => select(day(7, s))}>
              <ChevronRight />
            </IconButton>
          </>
        )
      }
    >
      {!light && (
        <div className="week">
          {week.days.map((d, n) => (
            <button
              className={(d === s ? 'on ' : '') + (d === today ? 'today' : '')}
              key={d}
              onClick={() => select(d)}
            >
              <span>{'一二三四五六日'[n]}</span>
              <b>{Number(d.slice(-2))}</b>
              <i className={events.some((i) => occurs(i, d)) ? 'has' : ''} />
            </button>
          ))}
        </div>
      )}
      <div className="agenda-list">
        {!rows.length ? (
          <button className="quiet-empty" onClick={() => create('event', { date: s })}>
            <CalendarCheck2 />
            <span>这一天还没有安排</span>
          </button>
        ) : (
          rows.slice(0, 5).map((i) => (
            <button key={i.id} className={'agenda-item ' + tone(i.area)} onClick={() => edit(i)}>
              <time>{i.time || '全天'}</time>
              <i />
              <span className="ellipsis">{i.title}</span>
              {i.endTime && <small>至 {i.endTime}</small>}
            </button>
          ))
        )}
      </div>
      <div className="card-foot">
        <button className="link" onClick={() => create('event', { date: s })}>
          <Plus />
          添加日程
        </button>
        <button className="muted" onClick={() => go('calendar')}>
          查看日历
          <ChevronRight />
        </button>
      </div>
    </Section>
  )
}
function ComingUp({ visible }: { visible: Item[] }) {
  const { live, today, edit } = useApp()
  const [expanded, more] = useState(false)
  const until = day(7, today)
  const except = new Set(visible.map((i) => i.id))
  const list = live
    .flatMap((i) => {
      if (except.has(i.id)) return []
      if (
        i.completed ||
        i.status === '已完成' ||
        (i.kind === 'job' && !['准备报名', '关注中'].includes(i.status))
      )
        return []
      const date = ['job', 'thesis'].includes(i.kind)
        ? i.fields.deadline
        : ['task', 'project', 'countdown'].includes(i.kind)
          ? i.date
          : ''
      if (!date || date > until || (date < today && i.kind !== 'task')) return []
      return [{ i, date }]
    })
    .sort((a, b) => a.date.localeCompare(b.date))
  return (
    <Section icon={<Clock3 />} title="临近截止" action={<small>含逾期任务及未来 7 天</small>}>
      {!list.length && <p className="no-deadlines">未来一周暂无其他截止事项。</p>}
      {list.slice(0, expanded ? undefined : 4).map(({ i, date }) => {
        const n = diff(date, today)
        return (
          <button className="deadline-line" key={i.id} onClick={() => edit(i)}>
            <span className={n < 0 ? 'urgent' : ''}>
              {n < 0 ? '逾期 ' + -n + ' 天' : n === 0 ? '今天' : n === 1 ? '明天' : n + ' 天后'}
            </span>
            <span className="grow ellipsis">{i.title}</span>
            <small>{i.kind === 'job' ? '报名' : kindNames[i.kind]}</small>
            <time>{fmt(date, 'M/d')}</time>
            <ChevronRight />
          </button>
        )
      })}
      {list.length > 4 && (
        <button className="link" onClick={() => more(!expanded)}>
          {expanded ? '收起' : '查看全部 ' + list.length + ' 条'}
        </button>
      )}
    </Section>
  )
}
function Countdowns() {
  const { live, edit, create, today } = useApp()
  const rows = live.filter((i) => i.kind === 'countdown').sort(byDate)
  return (
    <Section icon={<Hourglass />} title={widgets.countdown} action={<Add small kind="countdown" />}>
      {rows.length ? (
        rows.map((i) => (
          <button className="count-line" key={i.id} onClick={() => edit(i)}>
            <span className={'square ' + tone(i.area)}>
              <Flag />
            </span>
            <span className="grow left ellipsis">
              {i.title}
              <small>{i.date ? fmt(i.date, 'yyyy.MM.dd') : '日期待定'}</small>
            </span>
            {i.date ? (
              <span>
                {diff(i.date, today) < 0 ? '已过 ' : ''}
                <b>{Math.abs(diff(i.date, today))}</b> 天
              </span>
            ) : (
              <small>设置日期</small>
            )}
          </button>
        ))
      ) : (
        <div className="quiet-empty">
          <Hourglass />
          <span>为重要的日子设置提醒</span>
          <button className="link" onClick={() => create('countdown')}>
            <Plus />
            添加倒计时
          </button>
        </div>
      )}
    </Section>
  )
}
export function ProjectLine({ item: i }: { item: Item }) {
  const { items, edit } = useApp()
  const { value } = projectProgress(i, items)
  return (
    <button className="project-line" onClick={() => edit(i)}>
      <span className={'square ' + tone(i.area)}>
        <FolderKanban />
      </span>
      <span className="grow">
        <span className="actions between">
          <span className="ellipsis">{i.title}</span>
          <small>{value}%</small>
        </span>
        <Bar value={value} color={tone(i.area)} />
      </span>
    </button>
  )
}
function ProjectsBlock() {
  const { live, go, create } = useApp()
  const records = live
    .filter((i) => i.kind === 'project' && !['暂停', '已完成'].includes(i.status))
    .sort(byRank)
  return (
    <Section
      title={widgets.projects}
      icon={<FolderKanban />}
      action={
        <button className="muted" onClick={() => go('projects')}>
          全部项目
          <ChevronRight />
        </button>
      }
    >
      {records.length ? (
        records.slice(0, 4).map((i) => <ProjectLine key={i.id} item={i} />)
      ) : (
        <div className="quiet-empty">
          <FolderKanban />
          把长期目标拆成可执行的任务
          <button className="link" onClick={() => create('project')}>
            <Plus />
            创建第一个项目
          </button>
        </div>
      )}
    </Section>
  )
}
function Stats() {
  const {
    items,
    today,
    state: { prefs },
  } = useApp()
  const [tab, choose] = useState('本周')
  const range = interval(today, tab === '本周' ? '周' : '月')
  const records = items.filter((i) => !i.deleted)
  const financeVisible = prefs.nav.some((n) => n.id === 'finance' && !n.hidden)
  const timed = records.filter((i) => range.includes(i.date))
  const sum = (type: string) =>
    timed
      .filter(
        (r) => r.kind === 'session' && (type === '学习' ? r.status === '学习' : r.status !== '学习'),
      )
      .reduce((s, r) => s + secondsOf(r), 0)
  const completed = records.filter((r) => r.kind === 'task' && r.completed)
  const count = completed.filter((r) => range.includes(localDate(new Date(r.completed)))).length
  const month = records.filter((i) => i.kind === 'entry' && i.date.startsWith(today.slice(0, 7)))
  const amount = (t: string) =>
    month.filter((i) => i.status === t).reduce((s, i) => s + Number(i.fields.amountCents), 0)
  const arr = Array.from({ length: 7 }, (_, n) => {
    const d = day(n - 6, today)
    return {
      d,
      value: records.filter(
        (i) =>
          (i.completed && localDate(new Date(i.completed)) === d) ||
          (i.date === d && ['session', 'writing', 'checkin'].includes(i.kind)),
      ).length,
    }
  })
  return (
    <Section
      title={widgets.stats}
      icon={<Activity />}
      action={<Tabs options={['本周', '本月']} value={tab} onChange={choose} />}
    >
      <div className="stat-grid">
        {[
          [ListChecks, '完成任务', count + ' 件'],
          [BookOpen, '学习时间', duration(sum('学习'))],
          [Clock3, '专注时间', duration(sum('专注'))],
          financeVisible
            ? [
                Wallet,
                '本月收入 / 支出',
                yuan(amount('收入')) + ' / ' + yuan(amount('支出') - amount('退款')),
              ]
            : [
                NotebookPen,
                '新增笔记',
                records.filter(
                  (i) => i.kind === 'note' && range.includes(localDate(new Date(i.created))),
                ).length + ' 篇',
              ],
        ].map(([Icon, name, val]) => {
          const Pic = Icon as typeof Wallet
          return (
            <div key={String(name)}>
              <small>
                <Pic />
                {String(name)}
              </small>
              <strong>{String(val)}</strong>
            </div>
          )
        })}
      </div>
      <div className="week-activity">
        <small>近七天活动</small>
        {arr.map(({ d, value }) => (
          <div key={d} title={d + ' · ' + value + ' 次'}>
            <i
              style={{
                height: Math.max(3, (value / Math.max(1, ...arr.map((o) => o.value))) * 40) + 'px',
              }}
            />
            <small>{d.slice(-2)}</small>
          </div>
        ))}
      </div>
    </Section>
  )
}
function NotesBlock() {
  const { live, edit, go, create } = useApp()
  const notes = live.filter((i) => i.kind === 'note').sort(recent)
  return (
    <Section
      title={widgets.notes}
      icon={<NotebookPen />}
      action={
        <button className="muted" onClick={() => go('library')}>
          知识库
          <ChevronRight />
        </button>
      }
    >
      {notes.length ? (
        notes.slice(0, 4).map((i) => (
          <button className="note-link" key={i.id} onClick={() => edit(i)}>
            <FileText />
            <span className="ellipsis grow">{i.title}</span>
            <small>{fmt(localDate(new Date(i.updated)), 'M/d')}</small>
          </button>
        ))
      ) : (
        <button className="quiet-empty" onClick={() => create('note')}>
          <PenLine />
          写下第一篇笔记
        </button>
      )}
    </Section>
  )
}
const blocks: Record<Widget, React.ComponentType> = {
  focus: Focus,
  agenda: Agenda,
  countdown: Countdowns,
  projects: ProjectsBlock,
  stats: Stats,
  notes: NotesBlock,
}
export function Home() {
  const {
    state: { prefs },
    items,
    today,
    now,
    space,
    switchSpace,
    go,
    open,
    preferences,
    busy,
  } = useApp()
  const light = prefs.homeMode === 'light'
  const logged = findDaily(items, today)
  const hour = new Date(now).getHours(),
    year = today.slice(0, 4)
  const greeting =
    hour < 5 ? '夜深了' : hour < 11 ? '早上好' : hour < 14 ? '中午好' : hour < 18 ? '下午好' : '晚上好'
  const Weather = hour < 5 || hour >= 18 ? Moon : hour < 11 ? Sun : Sunset
  const pct = Math.floor(
    ((diff(today, year + '-01-01') + 1) / diff(+year + 1 + '-01-01', year + '-01-01')) * 100,
  )
  const layout = prefs.layout.filter((w) => !w.hidden)
  return (
    <div className={'home ' + (light ? 'home-light' : '')}>
      <header className="hero">
        <div className="home-switch" aria-label="首页模式" role="group">
          <button
            aria-pressed={light}
            disabled={busy}
            onClick={() => !light && preferences({ homeMode: 'light' })}
          >
            <Rows3 />
            简洁
          </button>
          <button
            aria-pressed={!light}
            disabled={busy}
            onClick={() => light && preferences({ homeMode: 'full' })}
          >
            <LayoutGrid />
            完整
          </button>
        </div>
        <div className="hero-copy">
          <div className="dateline">
            <Weather />
            {fmt(today, 'yyyy年M月d日')}
            <span /> {weekday(today)}
          </div>
          <h1>
            {greeting}
            {prefs.nick ? '，' + prefs.nick : ''}
          </h1>
          {prefs.motto && <p>{prefs.motto}</p>}
          <div className="year">
            <span>{year} 年进度</span>
            <Bar value={pct} />
            <strong>{pct}%</strong>
          </div>
        </div>
      </header>
      {!items.length && space === 'main' && (
        <div className="welcome">
          <span>
            <Check /> 离线可用，记录保存在本机。
          </span>
          <div className="actions wrap">
            <button onClick={() => go('settings', 'modules')}>
              选择常用模块
              <ChevronRight />
            </button>
            {!phone && (
              <button onClick={switchSpace}>
                <FlaskConical />
                体验演示空间
                <ChevronRight />
              </button>
            )}
          </div>
        </div>
      )}
      <BackupReminder />
      <div className="daily-tools">
        <Capture home />
        {space === 'main' && (
          <button className="secondary review-start ai-start" onClick={() => open('assistant')}>
            <Sparkles />
            AI 助手
          </button>
        )}
        <button className="secondary review-start" onClick={() => open('daily')}>
          {logged ? <Check /> : <BookOpenCheck />}
          {logged ? '查看今日复盘' : '每日复盘'}
        </button>
      </div>
      {light ? (
        <LightGrid key={today} />
      ) : (
        <div className="dashboard">
          {layout.map((w) => {
            const Block = blocks[w.id]
            return (
              <div key={w.id} className={w.wide ? 'span' : 'standard'}>
                <Block />
              </div>
            )
          })}
        </div>
      )}
      {!light && !layout.length && (
        <button onClick={() => open('layout')} className="secondary">
          <Plus />
          添加首页组件
        </button>
      )}
    </div>
  )
}
