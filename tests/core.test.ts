import test from 'node:test'
import { summarize } from '../shared/review.ts'
test('跨模块回顾仅使用所选周期的记录，归档保留、删除排除', () => {
  const project = make('project', '归档项目', { archived: true })
  const complete = '2026-04-10T07:10:00.000Z'
  const rows = [
    project,
    make('task', '任务', { project: project.id, completed: complete }),
    make('writing', '初稿', { date: '2026-04-10', fields: { words: '600' } }),
    make('session', '练习', { date: '2026-06-20', fields: { seconds: '910' } }),
    make('session', '之后', { date: '2026-07-01', fields: { seconds: '780' } }),
    make('session', '删除', { date: '2026-05-01', fields: { seconds: '80' }, deleted: complete }),
  ]
  const r = summarize(rows, '2026-04-02', '季度')
  assert.equal(r.focus, 910)
  assert.equal(r.projects[0].id, project.id)
  assert.equal(r.tasks.length, 1)
  assert.equal(r.words, 600)
  assert.equal(summarize(rows, '2026-07-01', '月').focus, 780)
})
import { balances, cashFlow, parseMoney } from '../shared/finance.ts'
test('数据库保存整数分，转账不重复记账，退款抵支出，净资产和负债', () => {
  const root = mkdtempSync('.local/money-')
  const w = new Workspace('main', root, root)
  const bank = make('account', '储蓄', {
    status: '银行存款',
    date: '2026-01-01',
    fields: { initialCents: '10000' },
  })
  const cash = make('account', '现金', { status: '现金', date: '2026-01-01' })
  const loan = make('account', '债务', {
    status: '负债',
    date: '2026-01-01',
    fields: { initialCents: '2500' },
  })
  const entry = (status: string, val: string) =>
    make('entry', status, {
      status,
      date: '2026-01-02',
      fields: { category: '饮食', account: bank.id, to: cash.id, amountCents: parseMoney(val) },
    })
  const rows = w.change({
    rev: 0,
    items: [
      bank,
      cash,
      loan,
      entry('支出', '11.01'),
      entry('收入', '80.00'),
      entry('转账', '15.55'),
      entry('退款', '1.01'),
    ],
  }).items
  const stored = w.db
    .prepare("SELECT json_type(doc,'$.fields.amountCents') as type FROM records WHERE kind='entry'")
    .get()
  assert.equal(stored?.type, 'integer')
  const flow = cashFlow(rows)
  assert.equal(flow.expense, 1000)
  assert.equal(flow.income, 8000)
  assert.equal(flow.net, 7000)
  const result = balances(rows, '2026-01-02')
  assert.equal(result.byId.get(bank.id), 15445)
  assert.equal(result.byId.get(cash.id), 1555)
  assert.equal(result.net, 14500)
  assert.throws(() => parseMoney('12.435'))
  assert.equal(parseMoney('0.01'), '1')
  assert.throws(() => w.change({ rev: 1, items: [entry('支出', '-1')] }))
  w.close()
})
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { mkdtempSync, writeFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { Workspace } from '../server/store.ts'
import { make, recordSchema, elapsed } from '../shared/model.ts'
import { toggleTask, occurs, projectProgress } from '../shared/dates.ts'
import { parseCalendar, calendarText } from '../shared/ical.ts'
import { csvString } from '../shared/export.ts'
mkdirSync('.local', { recursive: true })
test('版本迁移与旧备份可恢复，单条历史版本随快照保存', () => {
  const root = mkdtempSync('.local/versions-')
  let w = new Workspace('main', root, root)
  const first = make('note', '笔记', { body: '第 1 版' })
  w.change({ rev: 0, items: [first] })
  w.close()
  const old = new DatabaseSync(join(root, 'main.sqlite'))
  old.exec('DROP TABLE revisions; PRAGMA user_version=1;')
  old.close()
  w = new Workspace('main', root, root)
  const v1 = w.info().snapshots.find((s) => s.name.startsWith('before'))!
  assert.ok(v1)
  w.change({ rev: 1, items: [{ ...first, body: '新版本' }] })
  const history = w.history(first.id)
  assert.ok(Array.isArray(history))
  const id = String(history[0].id)
  const oldDoc = w.history(first.id, id)
  assert.ok(!Array.isArray(oldDoc))
  assert.equal(oldDoc.body, '第 1 版')
  const v2 = w.backup()
  assert.equal(w.restore(w.snapshot(v1.name), 2).items[0].body, '第 1 版')
  assert.deepEqual(w.history(first.id), [])
  assert.equal(w.restore(w.snapshot(v2), 3).items[0].body, '新版本')
  assert.deepEqual(w.history(first.id), history)
  w.close()
})
test('事务、重启、附件、版本冲突、自动备份、完整恢复、跨库隔离', () => {
  const root = mkdtempSync('.local/test-')
  const init = () => new Workspace('main', root, root)
  let w = init()
  const demo = new Workspace('demo', root, root)
  assert.equal(w.state().items.length, 0)
  assert.ok(demo.state().items.length > 0)
  assert.equal(w.info().snapshots.length, 1)
  const note = make('note', '你好', { body: '清晨' })
  const file = {
    id: crypto.randomUUID(),
    owner: note.id,
    name: '笔记.txt',
    type: 'text/plain',
    bytes: Buffer.from('你好').toString('base64'),
  }
  const c = { rev: 0, items: [note], files: [file] }
  assert.equal(w.change(c).rev, 1)
  assert.throws(() => w.change(c), /其他页面/)
  assert.throws(
    () =>
      w.change({
        ...c,
        rev: 1,
        items: [make('note', '应回滚')],
        files: [{ ...file, owner: crypto.randomUUID() }],
      }),
    /缺少关联/,
  )
  assert.equal(w.state().items.length, 1)
  assert.throws(() => w.change({ ...c, rev: 1, files: [{ ...file, name: '../app' }] }))
  const snap = w.backup()
  w.close()
  w = init()
  assert.equal(w.state().items[0].title, '你好')
  const s = w.change({ rev: 1, items: [{ ...note, title: '调整后' }] })
  assert.throws(() => w.restore(demo.snapshot(demo.backup()), s.rev), /跨空间/)
  const bad = join(root, 'invalid.sqlite')
  writeFileSync(bad, 'not a database')
  assert.throws(() => w.restore(bad, s.rev))
  assert.equal(w.state().items[0].title, '调整后')
  const back = w.restore(w.snapshot(snap), s.rev)
  assert.equal(back.items[0].title, '你好')
  assert.equal(Buffer.from(w.fileById(file.id)!.bytes as Uint8Array).toString(), '你好')
  assert.ok(w.info().snapshots.some((s) => s.name.startsWith('before')))
  assert.throws(() => w.snapshot('../main.sqlite'))
  w.close()
  demo.close()
})
test('任务完成、重复实例、防重复、进度关联、跨月日期与计时', () => {
  const p = make('project', '项目')
  const task = make('task', '初稿', { date: '2024-01-31', repeat: 'monthly', project: p.id })
  const updated = toggleTask(task, [task])
  assert.equal(updated[1].date, '2024-02-29')
  assert.equal(toggleTask(updated[1], updated)[1].date, '2024-03-31')
  assert.equal(toggleTask(task, updated).length, 1)
  assert.equal(projectProgress(p, updated).value, 50)
  assert.equal(
    occurs(make('event', '周年', { date: '2024-02-29', repeat: 'yearly' }), '2025-02-28'),
    true,
  )
  assert.equal(
    occurs(make('event', '出行', { date: '2026-01-31', endDate: '2026-02-04' }), '2026-02-01'),
    true,
  )
  assert.equal(
    elapsed(
      {
        kind: '专注',
        title: '读书',
        start: 1000,
        elapsed: 60,
        running: true,
        related: '',
        project: '',
        target: 0,
      },
      31000,
    ),
    90,
  )
  assert.equal(recordSchema.safeParse({ ...task, date: '2026-02-29' }).success, false)
})
test('日历全天、多日、重复、中文与特殊字符往返', () => {
  const rows = [
    make('event', '旅行,周末', { date: '2027-01-01', endDate: '2027-01-03', repeat: 'yearly' }),
    make('event', '例会', { date: '2026-09-21', time: '12:30', endTime: '13:00', repeat: 'weekly' }),
  ]
  const back = parseCalendar(calendarText(rows))
  for (const [n, i] of rows.entries())
    for (const key of ['date', 'endDate', 'time', 'endTime', 'title', 'repeat'] as const)
      assert.equal(back[n][key], i[key])
  assert.match(csvString([make('note', '=1+1')]), /'=1\+1/)
})

test('通用版只启用基础导航，选配后可恢复，拒绝外部版本的快照', () => {
  const root = mkdtempSync('.local/community-')
  const db = new Workspace('main', root, root)
  try {
    const { prefs } = db.state()
    assert.equal(prefs.edition, 'community')
    assert.deepEqual(
      prefs.nav.filter((n) => !n.hidden).map((n) => n.id),
      ['home', 'inbox', 'calendar', 'tasks', 'projects', 'library', 'review'],
    )
    const chosen = {
      ...prefs,
      nav: prefs.nav.map((n) => (n.id === 'life' ? { ...n, hidden: false } : n)),
    }
    db.change({ rev: 0, prefs: chosen })
    const backup = db.snapshot(db.backup())
    db.change({ rev: 1, prefs })
    const restored = db.restore(backup, 2)
    assert.deepEqual(restored.prefs, chosen)
    const foreign = new DatabaseSync(backup)
    foreign.exec("UPDATE meta SET doc=json_remove(doc,'$.prefs.edition')")
    foreign.close()
    assert.throws(() => db.restore(backup, restored.rev), /通用版备份/)
    assert.deepEqual(db.state(), restored)
  } finally {
    db.close()
  }
})
