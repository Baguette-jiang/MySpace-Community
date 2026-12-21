import ICAL from 'ical.js'
import { make, localDate, type Item } from './model.ts'
import { day } from './dates.ts'
const stamp = (d: string, t: string) => ICAL.Time.fromString(d + (t ? 'T' + t + ':00' : ''), undefined)
export function calendarText(rows: Item[]) {
  const root = new ICAL.Component('vcalendar')
  root.addPropertyWithValue('version', '2.0')
  root.addPropertyWithValue('prodid', '-//MySpace Community//Calendar//ZH')
  for (const i of rows.filter((i) => i.date)) {
    const event = new ICAL.Event()
    event.uid = i.fields.uid || i.id + '@myspace.local'
    event.summary = i.title
    event.description = i.body
    event.startDate = stamp(i.date, i.time)
    if (i.time && i.endTime) event.endDate = stamp(i.endDate || i.date, i.endTime)
    if (!i.time) event.endDate = stamp(day(1, i.endDate || i.date), '')
    event.component.addPropertyWithValue('dtstamp', ICAL.Time.fromJSDate(new Date(), true))
    if (i.repeat && i.kind !== 'task')
      event.component.addPropertyWithValue(
        'rrule',
        ICAL.Recur.fromString(
          'FREQ=' +
            i.repeat.toUpperCase() +
            (i.fields.until
              ? ';UNTIL=' + i.fields.until.replaceAll('-', '') + (i.time ? 'T235959' : '')
              : ''),
        ),
      )
    root.addSubcomponent(event.component)
  }
  return root.toString() + '\r\n'
}
export function parseCalendar(input: string) {
  const root = new ICAL.Component(ICAL.parse(input))
  const events = root.getAllSubcomponents('vevent')
  if (root.name !== 'vcalendar' || !events.length || events.length > 2000)
    throw Error('请选择包含 1 至 2000 条日程的 ICS 文件')
  return events.map((c) => {
    const e = new ICAL.Event(c)
    if (!e.startDate || !e.summary) throw Error('日程缺少日期或标题')
    const start = e.startDate.toJSDate()
    const end = e.endDate.toJSDate()
    const date = localDate(start),
      all = e.startDate.isDate
    const endDate = all ? day(-1, localDate(end)) : localDate(end)
    const rule = c.getFirstPropertyValue('rrule')?.toString() || ''
    if (
      (rule && !/^FREQ=(DAILY|WEEKLY|MONTHLY|YEARLY)(;UNTIL=\d{8}(T\d{6}Z?)?)?$/.test(rule)) ||
      c.hasProperty('exdate') ||
      c.hasProperty('recurrence-id') ||
      c.hasProperty('rdate')
    )
      throw Error('含复杂重复规则，未导入。请先展开为单次事件。')
    const until = rule.match(/UNTIL=(\d{4})(\d{2})(\d{2})/)
    return make('event', e.summary, {
      body: e.description || '',
      date,
      time: all ? '' : start.toTimeString().slice(0, 5),
      endDate: endDate > date ? endDate : '',
      endTime: all || start.getTime() === end.getTime() ? '' : end.toTimeString().slice(0, 5),
      repeat: (rule.split(';')[0].slice(5).toLowerCase() || '') as Item['repeat'],
      fields: { uid: e.uid || crypto.randomUUID(), until: until ? until.slice(1).join('-') : '' },
    })
  })
}
