import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { resolve } from 'node:path'
import { execFileSync, spawn } from 'node:child_process'
import { once } from 'node:events'
import { Workspace } from '../server/store.ts'
import { make } from '../shared/model.ts'
import { version, type Start } from '../shared/sync.ts'
import { ticketFrom } from './test-phone.ts'
process.env.NODE_ENV = 'test'
process.env.MYSPACE_SYNC_TEST = 'loopback'
const tools = process.env.MYSPACE_ANDROID_TOOLS || '.local/mobile-tools'
const { SyncHost } = await import('../server/sync-host.ts')
test('安卓提醒排期与小组件读取本地记录，处理同刻、改期、删除、跨月和重启', () => {
  const bin = resolve(process.env.MYSPACE_JDK || resolve(tools, 'jdk17.0.21_1'), 'bin')
  const root = mkdtempSync('.local/plan-')
  const lib = resolve(tools, 'android-alt.jar')
  execFileSync(
    resolve(bin, 'javac.exe'),
    [
      '--release',
      '8',
      '-encoding',
      'UTF-8',
      '-cp',
      lib,
      '-d',
      root,
      'android/src/PlanReader.java',
      'android/src/DayPlan.java',
      'android/test/PlanProbe.java',
    ],
    { windowsHide: true },
  )
  execFileSync(resolve(bin, 'java.exe'), ['-cp', root + ';' + lib, 'org.myspace.community.PlanProbe'], {
    windowsHide: true,
    timeout: 10000,
  })
})
test('安卓 AI 传输仅向指定 HTTPS 会话接口发送，拦截跳转、取消与超大回复', () => {
  const bin = resolve(process.env.MYSPACE_JDK || resolve(tools, 'jdk17.0.21_1'), 'bin')
  const root = mkdtempSync('.local/ai-android-')
  execFileSync(
    resolve(bin, 'javac.exe'),
    ['-encoding', 'UTF-8', '-d', root, 'android/src/AiTransport.java', 'android/test/AiProbe.java'],
    { windowsHide: true },
  )
  execFileSync(resolve(bin, 'java.exe'), ['-cp', root, 'org.myspace.community.AiProbe'], {
    windowsHide: true,
    timeout: 8000,
  })
})
test('安卓 Java 证书校验器在本机回环拒绝错误证书并完成 TLS 配对请求', { timeout: 25000 }, async () => {
  const bin = resolve(process.env.MYSPACE_JDK || resolve(tools, 'jdk17.0.21_1'), 'bin')
  const root = mkdtempSync('.local/android-')
  execFileSync(
    resolve(bin, 'javac.exe'),
    ['-encoding', 'UTF-8', '-d', root, 'android/src/SyncTransport.java', 'android/test/LanProbe.java'],
    { windowsHide: true },
  )
  const h = new SyncHost(),
    w = new Workspace('main', root, root)
  try {
    const t = ticketFrom(((await h.command(w, { op: 'open', address: '192.168.100.100' })) as Start).qr)
    const j = spawn(
      resolve(bin, 'java.exe'),
      ['-cp', root, 'org.myspace.community.LanProbe', String(t.port), t.pin, t.token],
      { windowsHide: true, stdio: ['pipe', 'inherit', 'inherit'], timeout: 16000 },
    )
    const done = once(j, 'exit')
    j.stdin.end(
      JSON.stringify({
        v: version,
        space: 'main',
        workspace: t.workspace,
        client: 'f'.repeat(64),
        items: [make('note', '安卓握手测试')],
        base: {},
      }),
    )
    assert.equal((await done)[0], 0)
    assert.equal(h.status().code, 'FFFFFF')
    assert.equal(h.status().summary?.toPC, 1)
    assert.equal(w.state().items.length, 0)
  } finally {
    h.cancel()
    w.close()
  }
})
