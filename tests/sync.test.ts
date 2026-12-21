import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mkdirSync, mkdtempSync } from 'node:fs'
import { setTimeout as delay } from 'node:timers/promises'
import { Workspace } from '../server/store.ts'
import { planSync, fingerprint, baseline } from '../server/merge.ts'
import { make, nowISO } from '../shared/model.ts'
import {
  version,
  ticketSchema,
  resultSchema,
  lanIPv4,
  sameLan,
  validBody,
  type Start,
} from '../shared/sync.ts'
import { post, ticketFrom } from './test-phone.ts'

process.env.NODE_ENV = 'test'
process.env.MYSPACE_SYNC_TEST = 'loopback'
const { SyncHost } = await import('../server/sync-host.ts')
mkdirSync('.local', { recursive: true })
function fixture() {
  const dir = mkdtempSync('.local/sync-')
  return new Workspace('main', dir, dir)
}
const address = '192.168.100.100'
const client = 'a1b2c3' + '0'.repeat(58)
test('离线新增、编辑、软删除及重复同步，不用设备时间裁定', () => {
  const a = make('note', '甲'),
    b = make('note', '乙'),
    c = make('task', '丙')
  const old = baseline([a, b, c]),
    left = make('note', '电脑'),
    right = make('note', '手机')
  const edited = { ...a, title: '手机编辑', updated: '2000-01-01T00:00:00.000Z' }
  const deleted = { ...c, deleted: nowISO() }
  const pc = [a, { ...b, title: '电脑编辑' }, c, left]
  const merged = planSync(pc, [edited, b, deleted, right], old)
  assert.equal(merged.summary.toPhone, 2)
  assert.equal(merged.summary.toPC, 3)
  assert.equal(merged.summary.trashPC, 1)
  assert.equal(merged.summary.trashPhone, 0)
  assert.deepEqual(merged.decide({}), [edited, deleted, right])
  assert.equal(fingerprint(a), fingerprint({ ...a, updated: '2099-12-01T00:00:00.000Z' }))
  const full = [edited, pc[1], deleted, left, right]
  assert.deepEqual(planSync(full, full, old).decide({}), [])
  assert.equal(planSync(full, full, baseline(full)).summary.toPhone, 0)
})
test('同一记录双改、编辑与删除、备份缺失，均须显式选择', () => {
  const a = make('note', '初稿')
  const pc = { ...a, title: '甲' },
    phone = { ...a, title: '乙' }
  for (const row of [phone, { ...a, deleted: nowISO() }]) {
    const m = planSync([pc], [row], baseline([a]))
    assert.equal(m.summary.conflicts.length, 1)
    assert.throws(() => m.decide({}))
    assert.deepEqual(m.decide({ [a.id]: 'desktop' }), [])
    assert.deepEqual(m.decide({ [a.id]: 'phone' }), [row])
  }
  const missing = planSync([], [a], baseline([a]))
  assert.throws(() => missing.decide({ [a.id]: 'desktop' }))
  assert.deepEqual(missing.decide({ [a.id]: 'phone' }), [a])
})
test('双方完成同一重复任务，只折叠未被引用且相同的自动下一期', () => {
  const a = make('task', '下一期', { fields: { previous: crypto.randomUUID() } })
  const b = { ...a, id: crypto.randomUUID() }
  assert.deepEqual(planSync([a], [b], {}).decide({}), [])
  const note = make('note', '关联', { links: [b.id] })
  assert.deepEqual(planSync([a], [b, note], {}).decide({}), [b, note])
})
test('共享地址和家庭网络只允许同网段的另一台设备', () => {
  assert.ok(lanIPv4('100.64.0.1') && lanIPv4('100.127.255.254'))
  assert.ok(sameLan('100.72.0.20', '100.73.2.10', '255.254.0.0'))
  assert.ok(!sameLan('100.72.0.20', '100.74.2.10', '255.254.0.0'))
  assert.ok(!sameLan('100.72.0.20', '100.72.0.20', '255.254.0.0'))
  assert.ok(sameLan('192.168.43.20', '192.168.43.1', '255.255.255.0'))
  assert.ok(!sameLan('192.168.43.20', '192.168.42.11', '255.255.255.0'))
  assert.ok(!sameLan('192.168.43.20', '192.168.42.11', '0.0.0.0'))
})
test('只接受本机局域网网卡，拒绝外网或演示空间，空间标识随备份往返', async () => {
  for (const ip of [
    '0.0.0.0',
    '127.0.0.1',
    '8.8.8.8',
    '100.63.255.254',
    '100.128.0.1',
    '172.32.1.1',
    '192.168.999.1',
    '10.001.0.1',
    'localhost',
  ])
    assert.equal(lanIPv4(ip), false)
  assert.ok(lanIPv4('172.31.2.3') && lanIPv4('10.0.0.1'))
  assert.throws(() => validBody('测试', 5))
  const w = fixture(),
    copy = fixture()
  const demo = new Workspace('demo', w.dir, w.dir)
  const h = new SyncHost()
  try {
    await assert.rejects(h.command(w, { op: 'open', address: '192.168.9.9' }))
    await assert.rejects(h.command(demo, { op: 'open', address }))
    const old = w.snapshot(w.backup())
    const id = w.syncIdentity()
    w.restore(old, w.state().rev)
    assert.equal(w.syncIdentity(), id)
    copy.restore(w.snapshot(w.backup()), 0)
    assert.equal(copy.syncIdentity(), id)
  } finally {
    h.cancel()
    w.close()
    copy.close()
    demo.close()
  }
})
test('真实二维码与 TLS 回环验证身份、预览、快照、确认、回执及关闭', async () => {
  const w = fixture(),
    h = new SyncHost()
  try {
    const a = make('note', '电脑'),
      b = make('note', '手机')
    const timer = {
      kind: '专注',
      title: '计时',
      related: '',
      project: '',
      running: true,
      start: Date.now(),
      elapsed: 0,
      target: 1500,
    }
    const before = w.change({
      rev: 0,
      items: [a],
      files: [
        { id: crypto.randomUUID(), name: 'test.txt', type: 'text/plain', bytes: 'YQ==', owner: a.id },
      ],
      timer,
    })
    const opened = (await h.command(w, { op: 'open', address })) as Start
    const t = ticketFrom(opened.qr)
    assert.equal(t.workspace, w.syncIdentity())
    assert.equal(h.status().stage, 'waiting')
    const p = { v: version, space: 'main', workspace: t.workspace, client, items: [b], base: {} }
    const offer = (values = {}) => post(t, client, 'offer', JSON.stringify({ ...p, ...values }))
    await assert.rejects(post({ ...t, pin: '0'.repeat(64) }, client, 'result'), /Pin/)
    assert.equal((await post({ ...t, token: '0'.repeat(64) }, client, 'result')).status, 403)
    assert.equal((await offer({ items: [b, b] })).status, 400)
    assert.equal((await offer({ space: 'demo' })).status, 400)
    assert.equal((await offer({ workspace: crypto.randomUUID() })).status, 409)
    assert.equal((await offer()).status, 202)
    assert.equal((await offer()).status, 409)
    assert.equal(h.status().code, 'A1B2C3')
    assert.equal(h.status().summary?.toPC, 1)
    assert.equal((await post(t, client, 'result')).status, 202)
    assert.deepEqual(w.state(), before)
    await h.command(w, { op: 'approve', id: opened.id, rev: before.rev, decisions: {} })
    assert.ok(w.info().snapshots.some((s) => s.name.startsWith('before-')))
    assert.deepEqual(w.state().files, before.files)
    assert.deepEqual(w.state().timer, before.timer)
    assert.equal((await post(t, '2'.repeat(64), 'result')).status, 403)
    const result = await post(t, client, 'result')
    assert.equal(result.status, 200)
    const body = resultSchema.parse(JSON.parse(result.body))
    assert.equal(body.items.length, 2)
    assert.deepEqual(body.base, baseline(body.items))
    assert.ok(!result.body.includes('test.txt'))
    assert.equal((await post(t, client, 'ack')).status, 200)
    assert.equal(h.status().stage, 'complete')
    await assert.rejects(post(t, client, 'result'))
  } finally {
    h.cancel()
    w.close()
  }
})
test('过期、取消、过时的电脑版本和断线重试不会静默覆盖或重复写入', async () => {
  const w = fixture(),
    h = new SyncHost(),
    fast = new SyncHost(40)
  try {
    await fast.command(w, { op: 'open', address })
    await delay(100)
    assert.equal(fast.status().stage, 'expired')
    const item = make('inbox', '手机离线收件')
    const open = async () => {
      const s = (await h.command(w, { op: 'open', address })) as Start
      const t = ticketFrom(s.qr)
      const p = { v: version, space: 'main', workspace: t.workspace, client, items: [item], base: {} }
      assert.equal((await post(t, client, 'offer', JSON.stringify(p))).status, 202)
      return {
        t,
        approve: () => h.command(w, { op: 'approve', id: s.id, rev: w.state().rev, decisions: {} }),
      }
    }
    let session = await open()
    await post(session.t, client, 'cancel')
    assert.equal(h.status().stage, 'cancelled')
    session = await open()
    w.change({ rev: 0, items: [make('note', '其他标签页')] })
    await assert.rejects(session.approve(), /变化/)
    assert.equal(w.state().items.length, 1)
    session = await open()
    await session.approve()
    h.cancel()
    assert.match(h.status().message!, /尚未确认/)
    const rev = w.state().rev
    session = await open()
    await session.approve()
    assert.equal(w.state().rev, rev)
    assert.equal(w.state().items.length, 2)
  } finally {
    h.cancel()
    fast.cancel()
    w.close()
  }
})

test('跨版本同步二维码在发起网络连接前被拒绝', () => {
  const qr = {
    v: version,
    host: '192.168.1.16',
    port: 55200,
    pin: 'f'.repeat(64),
    token: 'a'.repeat(64),
    workspace: crypto.randomUUID(),
    expires: Date.now() + 30000,
  }
  assert.equal(ticketSchema.safeParse(qr).success, true)
  assert.equal(ticketSchema.safeParse({ ...qr, v: 'myspace-sync/1' }).success, false)
})
