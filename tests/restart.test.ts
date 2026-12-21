import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn, type ChildProcess } from 'node:child_process'
import { mkdtempSync, mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { once } from 'node:events'
import { createServer } from 'node:net'
import { setTimeout as delay } from 'node:timers/promises'
import { make } from '../shared/model.ts'

test('服务进程重启、同源检查、SQLite WAL 与运行中计时器持久化', { timeout: 30000 }, async () => {
  mkdirSync('.local', { recursive: true })
  const tmp = resolve(mkdtempSync('.local/restart-'))
  const portCheck = createServer()
  portCheck.listen(0, '127.0.0.1')
  await once(portCheck, 'listening')
  const address = portCheck.address()
  assert.ok(address && typeof address !== 'string')
  const port = String(address.port)
  await new Promise<void>((res) => portCheck.close(() => res()))
  const url = 'http://127.0.0.1:' + port + '/api/'
  let child: ChildProcess | undefined
  async function start() {
    child = spawn(process.execPath, ['server/main.ts'], {
      env: {
        ...process.env,
        MYSPACE_COMMUNITY_PORT: port,
        MYSPACE_COMMUNITY_DATA: tmp,
        MYSPACE_COMMUNITY_BACKUPS: resolve(tmp, 'snapshots'),
      },
      windowsHide: true,
      stdio: 'ignore',
    })
    for (let retry = 0; retry < 80; retry++) {
      if (child.exitCode !== null) throw Error('测试服务启动失败')
      try {
        if ((await fetch(url + 'health')).ok) return
      } catch {}
      await delay(100)
    }
    throw Error('测试服务未在预期时间内就绪')
  }
  async function close() {
    if (child && child.exitCode === null && !child.signalCode) {
      const ended = once(child, 'exit')
      child.kill()
      await ended
    }
  }
  try {
    await start()
    const r = await fetch(url + 'main/state', { headers: { origin: 'https://invalid.invalid' } })
    assert.equal(r.status, 403)
    const unsafe = await fetch(url + 'main/change', { method: 'POST', body: '{}' })
    assert.equal(unsafe.status, 403)
    const timer = {
      title: '本地重启',
      kind: '学习',
      start: Date.now(),
      elapsed: 0,
      running: true,
      target: 1500,
      related: '',
      project: '',
    }
    const item = make('task', '重启前的记录')
    const req = await fetch(url + 'main/change', {
      method: 'POST',
      headers: { 'X-MySpace': '1', 'Content-Type': 'application/json' },
      body: JSON.stringify({ rev: 0, timer, items: [item] }),
    })
    assert.equal(req.status, 200)
    await req.text()
    await close()
    await start()
    const after = await (await fetch(url + 'main/state')).json()
    assert.equal(after.items[0].id, item.id)
    assert.deepEqual(after.timer, timer)
  } finally {
    await close()
  }
})
