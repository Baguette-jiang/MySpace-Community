import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, copyFileSync, utimesSync, writeFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { make, defaults, localDate, recordSchema, prefSchema, type Item } from '../shared/model.ts'
import { day } from '../shared/dates.ts'
import { interpret } from '../shared/quick.ts'
import { nextReminder, readReminder } from '../shared/reminders.ts'
import { dayTasks, closeDay, findDaily } from '../shared/daily.ts'
import { cleanupChoices, reminder } from '../shared/backups.ts'
import { Workspace } from '../server/store.ts'
mkdirSync('.local', { recursive: true })
function testDB() {
  const dir = mkdtempSync('.local/daily-')
  return new Workspace('main', dir, dir)
}
const today = '2026-12-31'
const tomorrow = '2027-01-01'
test('安卓日程提醒按本地日历处理跨年、全天、月末、闰日和截止日', () => {
  const start = make('event', '开会', {
    date: tomorrow,
    time: '00:05',
    fields: { androidReminder: 'both:10' },
  })
  assert.equal(
    nextReminder(start, new Date(2026, 11, 31, 23))?.getTime(),
    new Date(2026, 11, 31, 23, 55).getTime(),
  )
  assert.equal(nextReminder(start, new Date(2027, 0, 1)), undefined)
  const yearly = make('event', '生日', {
    date: '2024-02-29',
    repeat: 'yearly',
    fields: { androidReminder: 'banner:1440', until: '2027-02-28' },
  })
  assert.equal(nextReminder(yearly, new Date(2026, 2, 1))?.getTime(), new Date(2027, 1, 27, 9).getTime())
  assert.equal(nextReminder(yearly, new Date(2027, 1, 27, 10)), undefined)
  const monthly = make('event', '月末会议', {
    date: '2025-01-31',
    repeat: 'monthly',
    fields: { androidReminder: 'sound:0' },
  })
  assert.equal(
    nextReminder(monthly, new Date(2026, 1, 1))?.getTime(),
    new Date(2026, 1, 28, 9).getTime(),
  )
  assert.equal(
    nextReminder(monthly, new Date(2026, 1, 28, 12))?.getTime(),
    new Date(2026, 2, 31, 9).getTime(),
  )
  assert.deepEqual(readReminder('both:10'), { mode: 'both', minutes: 10 })
  for (const androidReminder of [
    'vibrate:10',
    'sound:-1',
    'sound:1',
    'both:15:x',
    'banner:05',
    '__proto__:0',
  ]) {
    assert.equal(recordSchema.safeParse({ ...start, fields: { androidReminder } }).success, false)
  }
  assert.equal(recordSchema.safeParse({ ...start, kind: 'note' }).success, false)
  assert.equal(nextReminder({ ...start, fields: {} }, new Date(2026, 0, 1)), undefined)
})
test('旧日程默认关闭，日程提醒和稳定 ID 可经快照恢复', () => {
  const w = testDB()
  try {
    const legacy = make('event', '旧日程', { date: tomorrow })
    const reminder = make('event', '晚餐', {
      date: tomorrow,
      time: '18:00',
      fields: { androidReminder: 'sound:30' },
    })
    const s = w.change({ rev: 0, items: [legacy, reminder] })
    const copy = w.snapshot(w.backup())
    const changed = w.change({ rev: s.rev, items: [{ ...reminder, fields: {} }] })
    const back = w.restore(copy, changed.rev)
    assert.equal(back.items.find((i) => i.id === reminder.id)?.fields.androidReminder, 'sound:30')
    assert.equal(back.items.find((i) => i.id === legacy.id)?.fields.androidReminder, undefined)
  } finally {
    w.close()
  }
})
test('一句话日期用本地日历，跨年、星期、上午下午及半点', () => {
  const meeting = interpret('明天下午三点开会', today)
  assert.equal(meeting.kind, 'event')
  assert.deepEqual(meeting.props, { title: '开会', date: tomorrow, time: '15:00', status: '会议' })
  assert.equal(interpret('明早八点半去图书馆', today).props.time, '08:30')
  assert.equal(interpret('下周一下午2:30例会', today).props.date, '2027-01-04')
  assert.equal(interpret('任务：后天提交论文', today).kind, 'task')
  assert.equal(interpret('晚上七点一刻开组会', today).props.time, '19:15')
  assert.equal(interpret('2027年2月2日 09:30 面试', today).props.date, '2027-02-02')
})
test('一句话里的晚上12点是当晚结束时的午夜，记为次日 00:00，中午和凌晨不变', () => {
  assert.deepEqual(interpret('今晚12点上线', today).props, {
    title: '上线',
    date: tomorrow,
    time: '00:00',
    status: '日程',
  })
  assert.deepEqual(interpret('明天晚上十二点半交论文', today).props, {
    title: '交论文',
    date: '2027-01-02',
    time: '00:30',
  })
  assert.equal(interpret('晚上0点抢票', today).props.date, tomorrow)
  assert.deepEqual(interpret('晚上11点睡觉', today).props, {
    title: '睡觉',
    date: today,
    time: '23:00',
    status: '日程',
  })
  assert.deepEqual(interpret('中午12点吃饭', today).props, {
    title: '吃饭',
    date: today,
    time: '12:00',
    status: '日程',
  })
  assert.equal(interpret('凌晨12点上线', today).props.date, today)
  assert.equal(interpret('凌晨12点上线', today).props.time, '00:00')
})
test('收支按分保存，歧义和无效信息留在收件箱', () => {
  const bill = interpret('午饭花了18元', today)
  assert.deepEqual(bill.props, {
    title: '午饭',
    status: '支出',
    date: today,
    fields: { category: '餐饮', amountCents: '1800' },
  })
  assert.equal(interpret('地铁花了3.50元', today).props.fields?.amountCents, '350')
  assert.equal(interpret('收到奖学金500元', today).props.status, '收入')
  assert.equal(interpret('昨天晚饭十八元', today).props.date, '2026-12-30')
  assert.equal(interpret('明天归还图书', today).kind, 'task')
  assert.equal(interpret('明天归还图书', today).props.title, '归还图书')
  assert.equal(interpret('一点想法', today).kind, 'inbox')
  for (const s of [
    'https://example.test',
    '随手记一个想法',
    '今天午饭12.345元',
    '昨天午饭12元晚饭40元',
    '2026年2月30日开会',
    '明天25点开会',
    '今天到明天',
    '明天14:00到16:00开会',
    '支出0元',
    '转账30元',
  ]) {
    const parsed = interpret(s, today)
    assert.equal(parsed.kind, 'inbox', s)
    assert.equal(parsed.props.title, s)
  }
})
test('复盘对已完成、过期和计划任务分组，明日优先级与截止日分开', () => {
  const done = make('task', '写完提纲', { completed: new Date(today + 'T21:00:00').toISOString() })
  const a = make('task', '准备论文', { date: today, focusDay: today })
  const b = make('task', '归还图书', { date: day(-3, today) })
  const untouched = make('task', '下周开题', { plan: day(4, today) })
  const c = make('task', '明天慢跑', { plan: tomorrow })
  const hidden = make('task', '归档', { date: today, archived: true })
  const rows = [a, b, c, done, hidden, untouched]
  const tasks = dayTasks(rows, today)
  assert.deepEqual(tasks.done, [done])
  assert.deepEqual(tasks.moves, [b, a])
  const changes = closeDay(rows, {
    date: today,
    note: '明天继续',
    carry: [a.id, b.id],
    extend: [b.id],
    picks: [a, c],
  })
  const first = changes.find((i) => i.id === a.id)!
  assert.equal(first.date, today)
  assert.equal(first.plan, tomorrow)
  assert.equal(first.focusDay, tomorrow)
  assert.equal(changes.find((i) => i.id === b.id)!.date, tomorrow)
  assert.ok(!changes.some((i) => i.id === untouched.id))
  const log = findDaily(changes, today)!
  assert.equal(log.body, '明天继续')
  assert.equal(log.fields.doneList, done.title)
  assert.equal(log.fields.priorities, a.title + '\n' + c.title)
  assert.equal(new Set(changes.map((i) => i.id)).size, changes.length)
  changes.forEach((i) => recordSchema.parse(i))
  const again = closeDay(changes, { date: today, note: '更新', carry: [], extend: [], picks: [c] })
  assert.equal(findDaily(again, today)!.id, log.id)
  assert.equal(again.find((i) => i.id === a.id)!.focusDay, '')
})
test('重复任务保持截止日，限制聚焦数量，并防止同一项重复选择', () => {
  const item = make('task', '每日练习', { date: today, repeat: 'daily' })
  const plan = { date: today, note: '', carry: [item.id], extend: [], picks: [] as Item[] }
  assert.throws(() => closeDay([item], { ...plan, extend: [item.id] }))
  assert.equal(closeDay([item], plan)[0].date, today)
  assert.throws(() => closeDay([item], { ...plan, picks: [item, item] }))
  assert.throws(() =>
    closeDay([item], { ...plan, picks: ['a', 'b', 'c', 'd'].map((t) => make('task', t)) }),
  )
})
test('旧偏好保留原布局，简洁模式、每日复盘与任务事务及整库快照可往返', () => {
  const w = testDB()
  try {
    const legacy = {
      ...defaults,
      homeMode: undefined,
      layout: [{ id: 'focus', hidden: false, wide: true }],
    }
    const prefs = prefSchema.parse(legacy)
    assert.equal(prefs.homeMode, 'full')
    const task = make('task', '整理', { date: today })
    const s = w.change({ rev: 0, prefs: { ...prefs, homeMode: 'light' }, items: [task] })
    const rows = closeDay(s.items, {
      date: today,
      note: '收尾',
      picks: [task],
      carry: [task.id],
      extend: [],
    })
    assert.throws(() => w.change({ rev: 0, items: rows }))
    assert.equal(w.state().items.length, 1)
    const state = w.change({ rev: s.rev, items: rows })
    const file = w.snapshot(w.backup())
    w.change({ rev: state.rev, prefs: defaults })
    const back = w.restore(file, state.rev + 1)
    assert.equal(back.prefs.homeMode, 'light')
    assert.deepEqual(back.prefs.layout, legacy.layout)
    assert.equal(findDaily(back.items, today)!.body, '收尾')
    assert.equal(back.items.find((t) => t.id === task.id)?.focusDay, tomorrow)
    const health = w.health()
    assert.ok(health.backup.ok && health.database.ok)
    assert.equal(w.state().rev, back.rev)
  } finally {
    w.close()
  }
})
test('打开七天后提醒手动备份，旧自动备份必须逐项确认并保留最近七份', () => {
  const w = testDB()
  try {
    const base = w.info().snapshots[0]
    assert.match(reminder({ ...w.info(), available: null }, day(8)), /没有新备份/)
    assert.match(
      reminder({
        ...w.info(),
        available: null,
        snapshots: [base, { ...base, created: new Date(day(-8) + 'T12:00:00').toISOString() }],
      }),
      /手动备份/,
    )
    const manual = w.backup()
    assert.equal(reminder({ ...w.info(), available: null }), '')
    const before = w.backup('before')
    for (let i = 31; i <= 40; i++) {
      const d = day(-i)
      const path = join(w.dir, 'auto-' + d + '-' + Date.now() + '-aabbccdd.sqlite')
      copyFileSync(w.snapshot(base.name), path)
      const stamp = new Date(d + 'T12:00:00')
      utimesSync(path, stamp, stamp)
    }
    const choices = cleanupChoices(w.info().snapshots)
    assert.equal(choices.length, 4)
    assert.ok(choices.every((s) => s.name.includes(day(-37)) || s.name.slice(5, 15) < day(-37)))
    const name = choices[0].name
    for (const s of [base.name, manual, before, '../main.sqlite', name]) {
      assert.throws(() => w.clean({ names: [name, s] }))
      assert.ok(existsSync(join(w.dir, name)))
    }
    const after = w.clean({ names: [name] })
    assert.equal(after.snapshots.length, 12)
    assert.ok(!existsSync(join(w.dir, name)))
    assert.ok(existsSync(w.snapshot(manual)) && existsSync(w.snapshot(before)))
  } finally {
    w.close()
  }
})
test('最近自动备份损坏时提示且不清理原文件，当前库可继续检查', () => {
  const w = testDB()
  try {
    const latest = w.info().snapshots[0]
    const file = w.snapshot(latest.name)
    let old = ''
    for (let i = 50; i <= 57; i++) {
      const d = day(-i, localDate())
      old = 'auto-' + d + '-' + Date.now() + '-00000000.sqlite'
      copyFileSync(file, join(w.dir, old))
      const stamp = new Date(d + 'T11:00:00')
      utimesSync(join(w.dir, old), stamp, stamp)
    }
    writeFileSync(file, Buffer.from('not a test database'))
    const h = w.health()
    assert.ok(h.database.ok)
    assert.equal(h.backup.ok, false)
    assert.throws(() => w.clean({ names: [old] }), /未通过/)
    assert.ok(existsSync(w.snapshot(old)))
  } finally {
    w.close()
  }
})
