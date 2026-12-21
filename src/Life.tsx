import { useState } from 'react'
import { ChevronLeft, ChevronRight, Check, CalendarDays, Plus, Pause, Play, PenLine } from 'lucide-react'
import { DomainHead, Metrics, Records, Trend, Heatmap } from './Records'
import { IconButton, Add, Choose, Bar, SimpleLine, Empty, Head, Tabs } from './ui'
import { useApp } from './app'
import { interval, shift, recurrence, day, fmt, type Period } from '../shared/dates'
import { make, byDate, type Item, localDate } from '../shared/model'
import { balances, cashFlow, yuan } from '../shared/finance'
export function PeriodPicker({
  date,
  setDate,
  period,
  setPeriod,
  periods = ['周', '月', '季度', '年'],
}: {
  date: string
  setDate: (s: string) => void
  period: Period
  setPeriod: (v: Period) => void
  periods?: Period[]
}) {
  const r = interval(date, period)
  return (
    <div className="toolbar period-picker">
      <Tabs options={periods} value={period} onChange={setPeriod} />
      <IconButton label="上一期" onClick={() => setDate(shift(date, period, -1))}>
        <ChevronLeft />
      </IconButton>
      <strong>
        {period === '年'
          ? date.slice(0, 4) + ' 年'
          : period === '月'
            ? fmt(date, 'yyyy 年 M 月')
            : r.start + ' 至 ' + r.end}
      </strong>
      <IconButton label="下一期" onClick={() => setDate(shift(date, period, 1))}>
        <ChevronRight />
      </IconButton>
      <button className="subtle" onClick={() => setDate(localDate())}>
        本期
      </button>
    </div>
  )
}
export function Finance() {
  const { live, items, today, create, edit } = useApp()
  const [tab, change] = useState('账本'),
    [date, setDate] = useState(today)
  const [period, setPeriod] = useState<Period>('月')
  const scope = tab === '预算' ? '月' : period
  const range = interval(date, scope)
  const all = items.filter((i) => !i.deleted)
  const entries = all.filter((i) => i.kind === 'entry')
  const filtered = entries.filter((i) => range.includes(i.date))
  const { income, expense, net, groups } = cashFlow(filtered)
  const assets = balances(all, range.end)
  const budgets = live.filter((i) => i.kind === 'budget' && range.includes(i.date))
  const goals = live.filter((i) => i.kind === 'saving')
  const pending = entries.filter(
    (i) =>
      i.repeat &&
      recurrence(i).nextDay <= today &&
      (!i.fields.until || recurrence(i).nextDay <= i.fields.until) &&
      !entries.some((r) => r.fields.previous === i.id),
  )
  const months = Array.from({ length: 12 }, (_, n) => interval(shift(range.end, '月', n - 11), '月'))
  function budgetUsed(b: Item) {
    return b.fields.category ? groups.get(b.fields.category) || 0 : expense
  }
  return (
    <div className="stack">
      <Head title="财务" sub="金额按分存储，转账不计入收支，退款冲减支出。">
        <Add kind="entry" label="记一笔" />
      </Head>
      <div className="domain-tabs">
        <Tabs options={['账本', '预算', '资产', '储蓄目标', '分析']} value={tab} onChange={change} />
      </div>
      {tab !== '储蓄目标' && (
        <>
          <PeriodPicker
            date={date}
            setDate={setDate}
            period={scope}
            setPeriod={setPeriod}
            periods={tab === '预算' ? ['月'] : ['月', '季度', '年']}
          />
          <Metrics
            values={[
              ['收入', yuan(income)],
              ['净支出', yuan(expense)],
              ['结余', yuan(net)],
              ['储蓄率', income ? ((100 * net) / income).toFixed(1) + '%' : '—'],
            ]}
          />
        </>
      )}
      {tab === '账本' && (
        <>
          {!!pending.length && (
            <div className="card">
              <h3>待确认周期收支</h3>
              {pending.map((i) => (
                <SimpleLine
                  key={i.id}
                  item={i}
                  sub={recurrence(i).nextDay}
                  action={
                    <button
                      className="subtle"
                      onClick={() =>
                        create('entry', {
                          status: i.status,
                          title: i.title,
                          area: i.area,
                          date: recurrence(i).nextDay,
                          repeat: i.repeat,
                          project: i.project,
                          fields: {
                            ...i.fields,
                            previous: i.id,
                            seriesStart: recurrence(i).seriesStart,
                            sequence: String(recurrence(i).sequence),
                          },
                        })
                      }
                    >
                      确认下一笔
                    </button>
                  }
                />
              ))}
            </div>
          )}
          <Records
            kind="entry"
            rows={filtered}
            sub={(i) =>
              [
                i.date,
                i.status,
                yuan(Number(i.fields.amountCents)),
                i.fields.category,
                all.find((a) => a.id === i.fields.account)?.title,
              ]
                .filter(Boolean)
                .join(' · ')
            }
          />
        </>
      )}
      {tab === '预算' && (
        <div className="card stack">
          <div className="section-head">
            <h2>月度预算</h2>
            <span className="grow" />
            <Add kind="budget" props={{ date: range.start }} />
          </div>
          {budgets.map((i) => {
            const amount = Number(i.fields.amountCents),
              used = budgetUsed(i)
            return (
              <button className="tile" key={i.id} onClick={() => edit(i)}>
                <div className="between">
                  <strong>{i.title}</strong>
                  <span className={used > amount ? 'urgent' : ''}>
                    {used > amount ? '超出 ' + yuan(used - amount) : '剩余 ' + yuan(amount - used)}
                  </span>
                </div>
                <Bar value={(100 * used) / amount} color={used > amount ? 'rose' : 'green'} />
                <small>
                  {i.fields.category || '全部分类'} · {yuan(used)} / {yuan(amount)}
                </small>
              </button>
            )
          })}
          {!budgets.length && (
            <Empty title="本月还没有预算" hint="分类留空记为总预算，填写分类则按同名收支统计。" />
          )}
        </div>
      )}
      {tab === '资产' && (
        <>
          <div className="card stack">
            <h2>期末净资产　{yuan(assets.net)}</h2>
            <small>含未指定账户的净额 {yuan(assets.byId.get('') || 0)}。负债以负数计入。</small>
          </div>
          <Trend
            label="近 12 个月净资产（元）"
            points={months.map((m) => ({
              name: m.start.slice(0, 7),
              value: balances(all, m.end).net / 100,
            }))}
          />
          <Records kind="account" sub={(i) => i.status + ' · ' + yuan(assets.byId.get(i.id) || 0)} />
        </>
      )}
      {tab === '储蓄目标' && (
        <section className="card stack">
          <div className="section-head">
            <h2>储蓄目标</h2>
            <span className="grow" />
            <Add kind="saving" />
          </div>
          {goals.map((i) => {
            const target = +i.fields.amountCents,
              saved = +i.fields.savedCents || 0,
              monthly = +i.fields.monthlyCents || 0
            const count = monthly ? Math.ceil(Math.max(0, target - saved) / monthly) : 0
            const when = i.date || (count && count < 90000 ? shift(today, '月', count) : '')
            return (
              <button className="tile" key={i.id} onClick={() => edit(i)}>
                <div className="between">
                  <h3>{i.title}</h3>
                  <span>{Math.round((saved * 100) / target)}%</span>
                </div>
                <Bar value={(saved * 100) / target} />
                <small>
                  {yuan(saved)} / {yuan(target)}　
                  {saved >= target ? '已达成' : when ? '预计 ' + when : '未设日期'}
                </small>
              </button>
            )
          })}
          {!goals.length && <Empty title="还没有储蓄目标" />}
        </section>
      )}
      {tab === '分析' && (
        <>
          <Trend
            label="近 12 个月收支结余（元）"
            points={months.map((m) => ({
              name: m.start.slice(0, 7),
              value: cashFlow(entries.filter((i) => m.includes(i.date))).net / 100,
            }))}
          />
          <div className="card stack">
            <h3>分类净支出</h3>
            {[...groups.entries()]
              .sort((a, b) => b[1] - a[1])
              .map(([k, v]) => (
                <div key={k}>
                  <div className="between">
                    <span>{k}</span>
                    <span>{yuan(v)}</span>
                  </div>
                  <Bar value={expense ? (100 * v) / expense : 0} />
                </div>
              ))}
            {!groups.size && <p>本期没有支出。</p>}
          </div>
        </>
      )}
    </div>
  )
}
export function Life() {
  const { live, today, create, edit } = useApp()
  const [tab, change] = useState('日记'),
    [date, setDate] = useState(today)
  const journals = live.filter((i) => i.kind === 'journal').sort(byDate)
  const history = journals.filter((i) => i.date < today && i.date.slice(5) === today.slice(5))
  const month = interval(date, '月')
  return (
    <div className="stack">
      <DomainHead
        title="生活"
        sub="日常记录与长期愿望"
        tabs={['日记', '习惯', '文化收藏', '人生清单']}
        tab={tab}
        change={change}
      >
        <button
          className="primary"
          onClick={() => create('journal', { title: fmt(today, 'yyyy 年 M 月 d 日') })}
        >
          <PenLine />
          写今日日记
        </button>
      </DomainHead>
      {tab === '日记' ? (
        <>
          <div className="card">
            <div className="section-head">
              <CalendarDays />
              <h3>{fmt(date, 'yyyy 年 M 月')}</h3>
              <span className="grow" />
              <IconButton label="上个月" onClick={() => setDate(shift(date, '月', -1))}>
                <ChevronLeft />
              </IconButton>
              <IconButton label="下个月" onClick={() => setDate(shift(date, '月', 1))}>
                <ChevronRight />
              </IconButton>
            </div>
            <div className="journal-grid">
              {month.days.map((d) => {
                const i = journals.find((r) => r.date === d)
                return (
                  <button
                    className={i ? 'accent' : 'subtle'}
                    title={i?.title || d}
                    key={d}
                    onClick={() =>
                      i ? edit(i) : create('journal', { title: fmt(d, 'yyyy 年 M 月 d 日'), date: d })
                    }
                  >
                    {Number(d.slice(8))}
                  </button>
                )
              })}
            </div>
          </div>
          {history.length > 0 && (
            <div className="card">
              <h3>历史上的今天</h3>
              {history.map((i) => (
                <SimpleLine key={i.id} item={i} />
              ))}
            </div>
          )}
          <Records
            kind="journal"
            sub={(i) => [i.date, i.status, i.fields.weather].filter(Boolean).join(' · ')}
          />
        </>
      ) : tab === '习惯' ? (
        <Habits />
      ) : (
        <Records
          key={tab}
          kind={tab === '文化收藏' ? 'collection' : 'wish'}
          sub={(i) =>
            [
              i.status,
              i.fields.category,
              i.fields.rating ? i.fields.rating + ' 分' : '',
              i.fields.finished,
            ]
              .filter(Boolean)
              .join(' · ')
          }
        />
      )}
    </div>
  )
}
function Habits() {
  const { live, today, edit, save, create } = useApp()
  const habits = live.filter((i) => i.kind === 'habit')
  const [id, choose] = useState(''),
    [date, selectDay] = useState(today)
  const habit = habits.find((i) => i.id === id) || habits[0]
  const counts = (h: Item) => {
    const map = new Map<string, number>()
    for (const r of live.filter((i) => i.kind === 'checkin' && i.parent === h.id))
      map.set(r.date, (map.get(r.date) || 0) + 1)
    return map
  }
  const values = habit ? counts(habit) : new Map<string, number>()
  const checks = live
    .filter((i) => i.kind === 'checkin' && i.parent === habit?.id)
    .sort(byDate)
    .reverse()
  return (
    <>
      <div className="card stack">
        <div className="section-head wrap">
          <h2>习惯打卡</h2>
          <span className="grow" />
          <input
            type="date"
            value={date}
            max={today}
            aria-label="打卡日期"
            className="fit"
            onChange={(e) => selectDay(e.target.value || today)}
          />
          <Add kind="habit" props={{ fields: { frequency: '每日', goal: '1' } }} />
        </div>
        {habits.map((h) => {
          const map = counts(h),
            weekly = h.fields.frequency === '每周',
            goal = Number(h.fields.goal) || 1
          const count = (d: string) =>
            weekly
              ? interval(d, '周').days.reduce((s, key) => s + (map.get(key) || 0), 0)
              : map.get(d) || 0
          let streak = 0
          const step = weekly ? 7 : 1
          const start = count(today) >= goal ? today : day(-step)
          while (streak <= map.size && count(day(-step * streak, start)) >= goal) streak++
          const paused = h.status === '暂停'
          return (
            <div className="simple-line" key={h.id}>
              <button className="grow left" onClick={() => edit(h)}>
                <span className="ellipsis">{h.title}</span>
                <small>
                  {paused
                    ? '暂停中'
                    : (weekly ? '本周' : '当天') +
                      ' ' +
                      count(date) +
                      ' / ' +
                      goal +
                      '　连续 ' +
                      streak +
                      (weekly ? ' 周' : ' 天')}
                </small>
              </button>
              <IconButton
                label={paused ? '恢复习惯' : '暂停习惯'}
                onClick={() =>
                  save(
                    { items: [{ ...h, status: paused ? '进行中' : '暂停' }] },
                    paused ? '已恢复' : '已暂停',
                    true,
                  )
                }
              >
                {paused ? <Play /> : <Pause />}
              </IconButton>
              <button
                disabled={paused || date > today || date < h.date}
                className={count(date) >= goal ? 'subtle' : 'primary'}
                onClick={() => {
                  choose(h.id)
                  void save(
                    { items: [make('checkin', h.title, { date, area: h.area, parent: h.id })] },
                    '打卡成功',
                    true,
                  )
                }}
              >
                <Check />
                {count(date) >= goal ? '再记一次' : '打卡'}
              </button>
            </div>
          )
        })}
        {!habits.length && (
          <div className="actions wrap">
            {['散步', '阅读', '运动', '早睡', '学习', '久坐休息'].map((title) => (
              <button
                className="secondary"
                key={title}
                onClick={() => create('habit', { title, fields: { frequency: '每日', goal: '1' } })}
              >
                <Plus />
                {title}
              </button>
            ))}
          </div>
        )}
      </div>
      {habit && (
        <>
          <Choose
            label="选择习惯"
            value={habit.id}
            options={habits.map((i) => [i.id, i.title])}
            onChange={choose}
          />
          <Heatmap
            end={today}
            label={habit.title + ' · 累计 ' + checks.length + ' 次，' + values.size + ' 天'}
            values={values}
          />
          <div className="card">
            <h3>最近打卡</h3>
            {checks.slice(0, 12).map((i) => (
              <SimpleLine key={i.id} item={i} />
            ))}
          </div>
        </>
      )}
    </>
  )
}
