import { useState, type DragEvent } from 'react'
import { ChevronLeft, ChevronRight, FileUp, Download, Plus, Bell } from 'lucide-react'
import { phone } from './mobile'
import { useApp, saveDownload } from './app'
import { Add, Head, IconButton, Choose, Tabs, tone, Empty } from './ui'
import { onCalendar, type Item } from '../shared/model'
import { interval, shift, fmt, weekday, day, diff, occurs } from '../shared/dates'
export function Calendar({ limited }: { limited?: Item[] }) {
  const { live, state, edit, today, create, save, notice } = useApp()
  const [view, change] = useState<'月' | '周' | '日' | '列表'>('月')
  const [s, select] = useState(today)
  const [area, filter] = useState('')
  const rows = (limited || live.filter(onCalendar))
    .filter((i) => i.date && (!area || i.area === area))
    .sort((a, b) => a.time.localeCompare(b.time))
  const month = interval(s, '月')
  const days =
    view === '日'
      ? [s]
      : view === '周'
        ? interval(s, '周').days
        : view === '列表'
          ? month.days
          : Array.from({ length: 42 }, (_, n) => day(n, interval(month.start, '周').start))
  const unit = view === '列表' ? '月' : view
  function drop(e: DragEvent, d: string, hour?: number) {
    e.preventDefault()
    const item = rows.find((i) => i.id === e.dataTransfer.getData('text/plain'))
    if (!item || (item.repeat && !confirm('移动所有重复日程的起始时间？'))) return
    const delta = diff(d, item.date)
    const time = hour === undefined ? item.time : String(hour).padStart(2, '0') + ':00'
    let endDate = item.endDate ? day(delta, item.endDate) : ''
    let endTime = item.endTime
    if (hour !== undefined && item.time && endTime) {
      const mins =
        (Number(endTime.slice(0, 2)) - Number(item.time.slice(0, 2)) + hour) * 60 +
        Number(endTime.slice(3)) -
        Number(item.time.slice(3))
      endDate = day(Math.floor(mins / 1440), endDate || d)
      if (endDate === d) endDate = ''
      const m = (mins + 1440) % 1440
      endTime = String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0')
    }
    void save({ items: [{ ...item, date: d, time, endDate, endTime }] }, '日期已调整', true)
  }
  function badge(i: Item) {
    return (
      <button
        className={'event-badge ' + tone(i.area) + (i.completed ? ' done' : '')}
        key={i.id}
        draggable
        onDragStart={(e) => e.dataTransfer.setData('text/plain', i.id)}
        title={i.title}
        onClick={() => edit(i)}
      >
        <span className="ellipsis">
          {phone && i.fields.androidReminder && <Bell className="small" aria-label="已设手机提醒" />}
          {i.kind === 'task' ? '□ ' : ''}
          {i.time} {i.title}
        </span>
      </button>
    )
  }
  const events = (d: string) => rows.filter((i) => occurs(i, d))
  const add = (date: string, time = '') => create(limited ? 'task' : 'event', { date, time, area })
  return (
    <>
      {!limited && (
        <Head title="日历" sub="日程、任务截止日与重要日期">
          <label className="secondary file-btn">
            <FileUp />
            导入 ICS
            <input
              type="file"
              accept=".ics"
              onChange={async (e) => {
                const f = e.target.files?.[0]
                if (!f) return
                e.target.value = ''
                try {
                  if (f.size > 5 * 1024 * 1024) throw Error('日历文件上限为 5 MB')
                  const data = (await import('../shared/ical'))
                    .parseCalendar(await f.text())
                    .filter(
                      (r) =>
                        !live.some(
                          (i) =>
                            i.fields.uid === r.fields.uid || i.id + '@myspace.local' === r.fields.uid,
                        ),
                    )
                  if (!data.length) {
                    notice('未发现新日程')
                    return
                  }
                  if (
                    confirm(
                      '按本机时区导入 ' + data.length + ' 个日程？外地 TZID 请先转换为本地时间或 UTC。',
                    )
                  )
                    void save({ items: data }, '日程已导入', true)
                } catch (e) {
                  notice('导入失败 · ' + String(e), true)
                }
              }}
            />
          </label>
          <button
            className="secondary"
            onClick={async () =>
              saveDownload(
                '自留地.ics',
                (await import('../shared/ical')).calendarText(rows),
                'text/calendar',
              )
            }
          >
            <Download />
            导出 ICS
          </button>
          <Add kind="event" props={{ date: s, area }} />
        </Head>
      )}
      <section className="card calendar">
        <div className="toolbar">
          <h2>{fmt(s, 'yyyy年M月')}</h2>
          <IconButton label="上一期" onClick={() => select(shift(s, unit, -1))}>
            <ChevronLeft />
          </IconButton>
          <button className="subtle" onClick={() => select(today)}>
            今天
          </button>
          <IconButton label="下一期" onClick={() => select(shift(s, unit, 1))}>
            <ChevronRight />
          </IconButton>
          <span className="grow" />
          {!limited && (
            <Choose
              label="领域筛选"
              value={area}
              onChange={filter}
              options={state.prefs.areas}
              empty="全部领域"
            />
          )}
          <Tabs options={['月', '周', '日', '列表'] as const} value={view} onChange={change} />
        </div>
        {view === '月' ? (
          <div className="calendar-grid">
            {[...'一二三四五六日'].map((h) => (
              <small key={h}>{h}</small>
            ))}
            {days.map((d) => {
              const list = events(d)
              return (
                <div
                  key={d}
                  className={(month.includes(d) ? '' : 'other ') + (d === today ? 'now' : '')}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => drop(e, d)}
                  onDoubleClick={() => add(d)}
                >
                  <div className="day-head">
                    <button
                      onClick={() => {
                        select(d)
                        change('日')
                      }}
                    >
                      {Number(d.slice(-2))}
                    </button>
                    <IconButton label={'添加 ' + d} onClick={() => add(d)}>
                      <Plus />
                    </IconButton>
                  </div>
                  {list.slice(0, 3).map(badge)}
                  {list.length > 3 && (
                    <button
                      className="mini"
                      onClick={() => {
                        select(d)
                        change('日')
                      }}
                    >
                      还有 {list.length - 3} 项
                    </button>
                  )}
                </div>
              )
            })}
          </div>
        ) : view === '列表' ? (
          <div>
            {days
              .filter((d) => events(d).length)
              .map((d) => (
                <div
                  className="date-group"
                  key={d}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => drop(e, d)}
                >
                  <h3>
                    {fmt(d)}　{weekday(d)}
                  </h3>
                  {events(d).map(badge)}
                </div>
              ))}
            {!days.some((d) => events(d).length) && <Empty title="本月暂无安排" />}
          </div>
        ) : (
          <div className="timeline">
            {days.map((d) => (
              <div key={d} className="time-col">
                <h3>
                  {fmt(d)} {weekday(d)}
                </h3>
                {[-1, ...Array.from({ length: 24 }, (_, n) => (n + 6) % 24)].map((hour) => (
                  <div
                    key={hour}
                    className="time-slot"
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => drop(e, d, hour < 0 ? undefined : hour)}
                  >
                    <button
                      onClick={() => add(d, hour < 0 ? '' : String(hour).padStart(2, '0') + ':00')}
                    >
                      {hour < 0 ? '全天' : String(hour).padStart(2, '0') + ':00'}
                      <Plus />
                    </button>
                    {events(d)
                      .filter((i) => (!i.time ? -1 : Number(i.time.slice(0, 2))) === hour)
                      .map(badge)}
                  </div>
                ))}
              </div>
            ))}
          </div>
        )}
      </section>
    </>
  )
}
